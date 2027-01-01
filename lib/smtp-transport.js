"use strict";

const nodemailer = require("nodemailer");

const activeVerifications = new WeakMap();
// Covers everything up to the login: DNS, connecting, greeting and TLS.
const SEND_CONNECTION_TIMEOUT_MS = 30000;
// The longest silence of the server during a send. It is this long on purpose:
// a server may scan the message before it confirms it. Giving up earlier would
// report emails as failed that are delivered, and a retry would send them twice.
const SEND_SOCKET_TIMEOUT_MS = 300000;
const VERIFY_TIMEOUT_MS = 15000;
const VERIFY_NETWORK_TIMEOUT_MS = 10000;

function hasValue(value) {
  return value !== undefined && value !== null && value !== "";
}

function assertObject(value, name) {
  if (value === null || typeof value !== "object") {
    throw new Error(`${name} must be an object`);
  }
}

function normalizePort(port) {
  const numericPort = Number(port);

  if (!Number.isInteger(numericPort) || numericPort < 1 || numericPort > 65535) {
    throw new Error("SMTP account port must be a number between 1 and 65535");
  }

  return numericPort;
}

function normalizeBoolean(value, defaultValue) {
  if (!hasValue(value)) {
    return defaultValue;
  }

  if (value === true || value === "true" || value === 1) {
    return true;
  }

  if (value === false || value === "false" || value === 0) {
    return false;
  }

  throw new Error("SMTP account TLS settings must be boolean");
}

function buildTransportOptions(account) {
  assertObject(account, "account");

  if (!hasValue(account.host)) {
    throw new Error("SMTP account host is required");
  }

  const credentials = account.credentials ?? {};
  if (typeof credentials !== "object" || Array.isArray(credentials)) {
    throw new Error("Invalid SMTP account credentials");
  }
  const { username, password } = credentials;
  const authenticate = hasValue(username) || hasValue(password);
  if (authenticate && (typeof username !== "string" || !username || typeof password !== "string" || !password)) {
    throw new Error("SMTP account requires both a username and a password");
  }

  const secure = normalizeBoolean(account.secure, false);
  const requireTLS = normalizeBoolean(account.requireTLS, false);
  const options = {
    host: account.host,
    port: normalizePort(account.port),
    secure,
    requireTLS: !secure && (authenticate || requireTLS),
    forceAuth: authenticate,
    tls: {
      rejectUnauthorized: normalizeBoolean(account.rejectUnauthorized, true),
    },
  };

  if (authenticate) {
    options.auth = { user: username, pass: password };
  }

  return options;
}

function createSmtpTransport({
  account,
  attachmentAccess,
  transportFactory = nodemailer.createTransport,
} = {}) {
  if (typeof transportFactory !== "function") {
    throw new Error("SMTP transport factory must be a function");
  }

  return transportFactory({
    ...buildTransportOptions(account),
    connectionTimeout: SEND_CONNECTION_TIMEOUT_MS,
    socketTimeout: SEND_SOCKET_TIMEOUT_MS,
    // Nodemailer then refuses to read files or URLs for message content, in
    // whatever form a message asks for them. Transport options override
    // message options, so message data cannot switch this off.
    disableFileAccess: attachmentAccess?.allowFileAccess !== true,
    disableUrlAccess: attachmentAccess?.allowUrlAccess !== true,
  });
}

function verificationErrorStatus(error) {
  // Expose fixed categories only. Server replies can contain secrets.
  const codes = [error?.code, error?.errno, error?.cause?.code];

  if (codes.some((code) => code === "ETIMEDOUT" || code === "ETIMEOUT")) {
    return "timeout";
  }
  if (codes.some((code) => code === "EAUTH" || code === "ENOAUTH")) {
    return "auth failed";
  }
  if (codes.some((code) => ["EDNS", "ENOTFOUND", "EAI_AGAIN"].includes(code))) {
    return "host not found";
  }
  if (codes.some((code) => typeof code === "string" && (
    code === "ETLS" || code.startsWith("ERR_TLS_") || code.startsWith("ERR_SSL_") ||
    code.startsWith("CERT_") || code.startsWith("DEPTH_ZERO_") ||
    code.startsWith("SELF_SIGNED_") || code.startsWith("UNABLE_TO_")
  ))) {
    return "TLS error";
  }
  // Nodemailer replaces some native certificate/OpenSSL codes with ESOCKET.
  // Recognize their descriptions without returning any of that text to users.
  if (error?.code === "ESOCKET" && /certificate|self[- ]signed|\b(?:TLS|SSL)\b/i.test(error.message || "")) {
    return "TLS error";
  }
  return "connection failed";
}

function verifySmtpAccount({
  account,
  transportFactory = nodemailer.createTransport,
  timeoutMs = VERIFY_TIMEOUT_MS,
} = {}) {
  let options;
  try {
    options = buildTransportOptions(account);
  } catch {
    return Promise.resolve("invalid account");
  }

  const pending = activeVerifications.get(account);
  if (pending) {
    return pending.result;
  }

  // Use a separate transport: these limits apply only to the start-up probe.
  Object.assign(options, {
    connectionTimeout: VERIFY_NETWORK_TIMEOUT_MS,
    greetingTimeout: VERIFY_NETWORK_TIMEOUT_MS,
    socketTimeout: VERIFY_NETWORK_TIMEOUT_MS,
    dnsTimeout: VERIFY_NETWORK_TIMEOUT_MS,
    logger: false,
    debug: false,
  });

  let settle;
  const result = new Promise((resolve) => { settle = resolve; });
  const entry = { result };
  activeVerifications.set(account, entry);
  const waitMs = Number.isFinite(timeoutMs) && timeoutMs >= 0 ? timeoutMs : VERIFY_TIMEOUT_MS;
  const timer = setTimeout(() => settle("timeout"), waitMs);
  let transport;

  Promise.resolve().then(() => {
    transport = transportFactory(options);
    return transport.verify();
  }).then(
    (success) => settle(success === true ? "connected" : "connection failed"),
    (error) => settle(verificationErrorStatus(error)),
  ).finally(() => {
    clearTimeout(timer);
    // close() does not abort a pending verify(). Keep sharing even a timed-out
    // result until the real operation finishes, to avoid duplicate probes.
    activeVerifications.delete(account);
    try {
      if (typeof transport?.close === "function") {
        transport.close();
      }
    } catch {
      // Cleanup must not replace the result of the connection test.
    }
  });

  return result;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Node.js reports a host with several addresses, such as localhost, with an
// empty message and one error per address. Their messages name the addresses,
// so only the code is passed on.
function describeWithoutMessage(error) {
  const code = [...(error?.errors ?? []), error]
    .map((entry) => entry?.code)
    .find((value) => typeof value === "string" && /^E[A-Z_]+$/.test(value));

  return code ? `SMTP email send failed (${code})` : "SMTP email send failed";
}

function sanitizeErrorMessage(error, secrets = []) {
  const message = error && error.message ? String(error.message) : describeWithoutMessage(error);
  // Nodemailer quotes refused addresses as JSON, which escapes a backslash, for
  // example in the username DOMAIN\user.
  const forms = secrets
    .filter((secret) => typeof secret === "string" && secret.length > 0)
    .flatMap((secret) => [secret, JSON.stringify(secret).slice(1, -1)]);

  if (forms.length === 0) {
    return message;
  }

  // One pass with the longest form first: replacing one secret after the other
  // would leave the rest of a password that contains the username.
  forms.sort((a, b) => b.length - a.length);

  return message.replace(new RegExp(forms.map(escapeRegExp).join("|"), "g"), "[redacted]");
}

module.exports = {
  buildTransportOptions,
  createSmtpTransport,
  verifySmtpAccount,
  sanitizeErrorMessage,
};
