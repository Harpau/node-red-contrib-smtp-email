"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const {
  buildTransportOptions,
  createSmtpTransport,
  sanitizeErrorMessage,
} = require("../lib/smtp-transport");

test("buildTransportOptions maps SMTP account settings to nodemailer options", () => {
  const options = buildTransportOptions({
    host: "smtp.example.invalid",
    port: "465",
    secure: "true",
    rejectUnauthorized: "false",
    credentials: {
      username: "test-user",
      password: "test-password",
    },
  });

  assert.deepEqual(options, {
    host: "smtp.example.invalid",
    port: 465,
    secure: true,
    requireTLS: false,
    forceAuth: true,
    tls: {
      rejectUnauthorized: false,
    },
    auth: {
      user: "test-user",
      pass: "test-password",
    },
  });
});

test("buildTransportOptions omits auth when account credentials are absent", () => {
  const options = buildTransportOptions({
    host: "smtp.example.invalid",
    port: 587,
  });

  assert.equal(options.auth, undefined);
  assert.equal(options.forceAuth, false);
  assert.equal(options.requireTLS, false);
  assert.equal(options.secure, false);
  assert.equal(options.tls.rejectUnauthorized, true);
});

test("send transports require encryption and authentication for stored credentials", () => {
  const credentials = { username: "test-user", password: "test-password" };
  for (const secure of [false, "false", undefined, true, "true"]) {
    const account = { host: "smtp.example.invalid", port: 587, credentials, secure };
    const options = createSmtpTransport({ account, transportFactory: (value) => value });
    const implicitTLS = secure === true || secure === "true";
    assert.equal(options.secure, implicitTLS);
    assert.equal(options.requireTLS, !implicitTLS);
    assert.equal(options.forceAuth, true);
    assert.deepEqual(options.auth, { user: credentials.username, pass: credentials.password });
  }
});

test("anonymous relays can require STARTTLS and malformed TLS settings fail before connecting", () => {
  const account = { host: "smtp.example.invalid", port: 587, credentials: { username: "", password: "" } };
  for (const [value, expected] of [[true, true], ["true", true], [false, false], ["false", false], [undefined, false]]) {
    const options = buildTransportOptions({ ...account, requireTLS: value });
    assert.equal(options.requireTLS, expected);
    assert.equal(options.forceAuth, false);
    assert.equal(options.auth, undefined);
  }
  for (const key of ["secure", "requireTLS", "rejectUnauthorized"]) {
    assert.throws(() => buildTransportOptions({ ...account, [key]: "invalid" }), /TLS settings must be boolean/);
  }
});

test("send transports reject incomplete and invalid credentials before creating a transport", () => {
  for (const credentials of [{ username: "test-user" }, { password: "test-password" },
    { username: "test-user", password: "" }, { username: 1, password: "test-password" }]) {
    assert.throws(() => createSmtpTransport({
      account: { host: "smtp.example.invalid", port: 587, credentials },
      transportFactory() { assert.fail("unexpected transport"); },
    }), /requires both a username and a password/);
  }
});

test("buildTransportOptions rejects missing or invalid account settings", () => {
  assert.throws(
    () => buildTransportOptions(null),
    /account must be an object/,
  );
  assert.throws(
    () => buildTransportOptions({ port: 587 }),
    /SMTP account host is required/,
  );
  assert.throws(
    () => buildTransportOptions({ host: "smtp.example.invalid", port: "invalid" }),
    /SMTP account port must be a number between 1 and 65535/,
  );
});

test("createSmtpTransport uses the injected transport factory", () => {
  const expectedTransport = { sendMail() {} };
  let capturedOptions;

  const transport = createSmtpTransport({
    account: {
      host: "smtp.example.invalid",
      port: 587,
    },
    transportFactory(options) {
      capturedOptions = options;
      return expectedTransport;
    },
  });

  assert.equal(transport, expectedTransport);
  assert.deepEqual(capturedOptions, {
    host: "smtp.example.invalid",
    port: 587,
    secure: false,
    requireTLS: false,
    forceAuth: false,
    tls: {
      rejectUnauthorized: true,
    },
    // Half a minute to connect. Five minutes of silence, because a server may
    // scan a message before it confirms it.
    connectionTimeout: 30000,
    socketTimeout: 300000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
});

test("createSmtpTransport lets Nodemailer read files or URLs only for an explicit true", () => {
  const account = { host: "smtp.example.invalid", port: 587 };
  const accessFlags = (attachmentAccess) => {
    let options;

    createSmtpTransport({
      account,
      attachmentAccess,
      transportFactory(value) {
        options = value;
        return {};
      },
    });

    return [options.disableFileAccess, options.disableUrlAccess];
  };

  for (const closed of [undefined, null, {}, { allowFileAccess: false, allowUrlAccess: false },
    { allowFileAccess: "true", allowUrlAccess: 1 }]) {
    assert.deepEqual(accessFlags(closed), [true, true]);
  }

  assert.deepEqual(accessFlags({ allowFileAccess: true }), [false, true]);
  assert.deepEqual(accessFlags({ allowUrlAccess: true }), [true, false]);
  assert.deepEqual(accessFlags({ allowFileAccess: true, allowUrlAccess: true }), [false, false]);
});

test("account settings cannot change the file and URL access of a transport", () => {
  let options;

  createSmtpTransport({
    account: {
      host: "smtp.example.invalid",
      port: 587,
      disableFileAccess: false,
      disableUrlAccess: false,
      allowFileAccess: true,
      allowUrlAccess: true,
    },
    transportFactory(value) {
      options = value;
      return {};
    },
  });

  assert.equal(options.disableFileAccess, true);
  assert.equal(options.disableUrlAccess, true);
});

test("sanitizeErrorMessage redacts configured secrets", () => {
  const message = sanitizeErrorMessage(
    new Error("Authentication failed for test-user with test-password at smtp.example.invalid"),
    ["test-user", "test-password", "smtp.example.invalid"],
  );

  assert.equal(message, "Authentication failed for [redacted] with [redacted] at [redacted]");
});

test("sanitizeErrorMessage redacts secrets that Nodemailer quotes as JSON", () => {
  const username = "EXAMPLE\\test-user";
  const message = sanitizeErrorMessage(new Error(`Invalid sender ${JSON.stringify(username)}, ${username}`), [username]);

  assert.equal(message, 'Invalid sender "[redacted]", [redacted]');
});

// Redacting one secret must not leave the rest of another one that contains it,
// in whatever order they are given.
for (const [name, secrets] of [
  ["a password that contains the username", ["smtp.example.invalid", "test-user", "test-user2026!"]],
  ["a username that contains the password", ["smtp.example.invalid", "test-user2026", "user2026"]],
  ["a username that contains the host", ["example.invalid", "test-user@example.invalid", "placeholder"]],
  ["a password that contains the host", ["example.invalid", "test-user", "at-example.invalid-2026"]],
  ["a password that contains a username with a backslash", ["smtp.example.invalid", "EXAMPLE\\test-user", "EXAMPLE\\test-user\\2026"]],
  ["a password that is a part of the replacement text", ["smtp.example.invalid", "test-user", "redacted"]],
]) {
  test(`sanitizeErrorMessage redacts ${name}`, () => {
    for (const order of [secrets, secrets.toReversed()]) {
      for (const secret of secrets) {
        const message = sanitizeErrorMessage(new Error(`Refused ${secret}, quoted ${JSON.stringify(secret)}.`), order);

        assert.equal(message, 'Refused [redacted], quoted "[redacted]".');
      }
    }
  });
}

test("sanitizeErrorMessage keeps messages without a secret and its fallback text", () => {
  assert.equal(sanitizeErrorMessage(new Error("Connection closed"), [undefined, "", null, "test-user"]), "Connection closed");
  assert.equal(sanitizeErrorMessage(new Error("Connection closed"), [undefined, ""]), "Connection closed");
  assert.equal(sanitizeErrorMessage(new Error("Connection closed")), "Connection closed");
  assert.equal(sanitizeErrorMessage(new Error(""), ["test-user"]), "SMTP email send failed");
  assert.equal(sanitizeErrorMessage(undefined, ["test-user"]), "SMTP email send failed");
});

test("sanitizeErrorMessage names the code of an error without a message", () => {
  const refused = Object.assign(new Error("connect ECONNREFUSED 192.0.2.1:25"), { code: "ECONNREFUSED" });
  const all = Object.assign(new AggregateError([refused]), { code: "ESOCKET" });

  // Node.js builds this for a host with several addresses. They stay private.
  assert.equal(sanitizeErrorMessage(all, ["localhost"]), "SMTP email send failed (ECONNREFUSED)");
  assert.equal(
    sanitizeErrorMessage(Object.assign(new Error(""), { code: "ETIMEDOUT" })),
    "SMTP email send failed (ETIMEDOUT)",
  );
  assert.equal(
    sanitizeErrorMessage(Object.assign(new Error(""), { code: "test-password" })),
    "SMTP email send failed",
  );
});
