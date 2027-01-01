"use strict";

const { normalizeAttachments } = require("./attachments");

const MAIL_FIELDS = ["to", "cc", "bcc", "from", "replyTo", "subject", "text", "html", "attachments"];
const ADDRESS_FIELDS = new Set(["to", "cc", "bcc", "from", "replyTo"]);
const DANGEROUS_PATH_SEGMENTS = new Set(["__proto__", "constructor", "prototype"]);
const DEFAULT_FIELD_CONFIG = Object.freeze({
  to: Object.freeze({ source: "str", value: "" }),
  cc: Object.freeze({ source: "str", value: "" }),
  bcc: Object.freeze({ source: "str", value: "" }),
  from: Object.freeze({ source: "str", value: "" }),
  replyTo: Object.freeze({ source: "msg", value: "email.header.reply-to" }),
  subject: Object.freeze({ source: "msg", value: "email.topic" }),
  text: Object.freeze({ source: "msg", value: "email.text" }),
  html: Object.freeze({ source: "msg", value: "email.html" }),
  attachments: Object.freeze({ source: "msg", value: "email.attachments" }),
});
// Where imap email in puts the sender of the received email.
const ORIGINAL_SENDER_PATH = "email.from";

function isObject(value) {
  return value !== null && typeof value === "object";
}

function assertObject(value, name) {
  if (!isObject(value) || Array.isArray(value)) {
    throw new Error(`${name} must be an object`);
  }
}

function hasValue(value) {
  return value !== undefined && value !== null && value !== "";
}

function getFieldConfig(fieldConfig = {}, field) {
  const defaults = DEFAULT_FIELD_CONFIG[field];
  const source = fieldConfig[`${field}Source`] || defaults.source;
  const configuredValue = fieldConfig[`${field}Value`];
  const hasConfiguredValue =
    Object.prototype.hasOwnProperty.call(fieldConfig, `${field}Value`) &&
    configuredValue !== undefined;
  const value = hasConfiguredValue ? configuredValue : defaults.value;

  return { source, value };
}

function parsePath(path) {
  // Without a bracket every character but the dot belongs to a name, as in
  // email.header.reply-to.
  if (!path.includes("[")) {
    return path.split(".");
  }

  const segments = [];
  const pattern = /(?:^|\.)([^.[\]]+)|\[(?:(\d+)|"([^"]+)"|'([^']+)')\]/y;

  while (pattern.lastIndex < path.length) {
    const match = pattern.exec(path);

    if (!match) {
      throw new Error(`Invalid msg path for email field: ${path}`);
    }

    segments.push(match.slice(1).find((segment) => segment !== undefined));
  }

  return segments;
}

function normalizePath(path) {
  return String(path || "").replace(/^msg(?:\.|(?=\[))/, "");
}

function readMsgPath(msg, path) {
  const normalizedPath = normalizePath(path);

  if (!normalizedPath) {
    return undefined;
  }

  const segments = parsePath(normalizedPath);

  if (segments.some((segment) => !segment || DANGEROUS_PATH_SEGMENTS.has(segment))) {
    throw new Error(`Unsafe msg path for email field: ${normalizedPath}`);
  }

  return segments.reduce((current, segment) => {
    if (!isObject(current) && typeof current !== "function") {
      return undefined;
    }

    return current[segment];
  }, msg);
}

// Returns undefined for an empty value and null for a value that cannot hold an
// address. Whether an address is valid is left to Nodemailer, which lists the
// others as rejected.
function normalizeAddress(value) {
  if (!hasValue(value) || value === false) {
    return undefined;
  }

  if (typeof value === "string") {
    return value;
  }

  if (Buffer.isBuffer(value)) {
    return value.toString();
  }

  // A parsed address header carries all of its addresses as text.
  if (typeof value.text === "string" && value.text !== "") {
    return value.text;
  }

  if (typeof value.address === "string") {
    const name = typeof value.name === "string" ? value.name : "";

    // Nodemailer reads this address as a whole and quotes the name, so neither
    // of them can add a recipient or a header.
    return value.address || name ? { name, address: value.address } : undefined;
  }

  return value.text === "" ? undefined : null;
}

function normalizeAddressField(field, value) {
  const isList = Array.isArray(value);
  const addresses = [];

  (isList ? value : [value]).forEach((entry, index) => {
    for (const item of [entry].flat(Infinity)) {
      const address = normalizeAddress(item);

      // An unusable reply address is left out, like one that is not valid.
      if (address === null && field !== "replyTo") {
        const position = isList ? `: entry ${index + 1}` : "";
        throw new Error(`Field ${field}${position} must be an address string or an object with an address`);
      }

      if (hasValue(address)) {
        addresses.push(address);
      }
    }
  });

  if (!isList) {
    return addresses[0];
  }

  // A list stays a list. In one joined string, an unclosed quote in one entry
  // would take in the entries behind it.
  return addresses.length > 0 ? addresses : undefined;
}

function normalizeStringLikeValue(value) {
  if (!hasValue(value)) {
    return undefined;
  }

  if (typeof value === "string" || Buffer.isBuffer(value)) {
    return value;
  }

  // A reading such as msg.payload = 21.5. Booleans stay out: imap email in sets
  // html to false if an email has no HTML part.
  if (Number.isFinite(value) || typeof value === "bigint") {
    return String(value);
  }

  return undefined;
}

function readConfiguredValue({ field, msg, fieldConfig }) {
  const config = getFieldConfig(fieldConfig, field);

  if (config.source === "str") {
    if (field === "attachments" && hasValue(config.value)) {
      throw new Error("Attachments cannot be configured as a fixed string");
    }

    return config.value;
  }

  if (config.source === "msg") {
    return readMsgPath(msg, config.value);
  }

  throw new Error(`Unsupported source for email field ${field}: ${config.source}`);
}

function normalizeMailField(field, value, attachmentAccess) {
  if (ADDRESS_FIELDS.has(field)) {
    return normalizeAddressField(field, value);
  }

  if (["subject", "text", "html"].includes(field)) {
    return normalizeStringLikeValue(value);
  }

  if (field === "attachments") {
    return hasValue(value) ? normalizeAttachments(value, attachmentAccess) : undefined;
  }

  return value;
}

// Only the default mapping stands for "reply to whoever wrote this email". Any
// other path, a fixed string or an empty field is taken as configured.
function hasDefaultReplyTo(fieldConfig) {
  const { source, value } = getFieldConfig(fieldConfig, "replyTo");

  return source === "msg" && normalizePath(value) === DEFAULT_FIELD_CONFIG.replyTo.value;
}

function buildMailOptions({ msg, account, fieldConfig, attachmentAccess } = {}) {
  assertObject(msg, "msg");
  assertObject(account, "account");

  const mailOptions = {};

  for (const field of MAIL_FIELDS) {
    const value = normalizeMailField(
      field,
      readConfiguredValue({ field, msg, fieldConfig }),
      attachmentAccess,
    );

    if (hasValue(value)) {
      mailOptions[field] = value;
    }
  }

  if (!hasValue(mailOptions.from) && hasValue(account.from)) {
    mailOptions.from = account.from;
  }

  // Most emails carry no Reply-To header. Without this, nothing in the forwarded
  // message would name the original sender and replies would go to the account.
  if (!hasValue(mailOptions.replyTo) && hasDefaultReplyTo(fieldConfig)) {
    const sender = normalizeAddressField("replyTo", readMsgPath(msg, ORIGINAL_SENDER_PATH));

    if (hasValue(sender)) {
      mailOptions.replyTo = sender;
    }
  }

  if (!hasValue(mailOptions.to)) {
    throw new Error("Missing configured email recipient");
  }

  if (!hasValue(mailOptions.text) && !hasValue(mailOptions.html)) {
    if (!hasValue(mailOptions.attachments) || mailOptions.attachments.length === 0) {
      throw new Error("No email content to send");
    }

    // Without a body Nodemailer makes a single attachment the message itself.
    // Its headers could then add recipients and its raw content could replace
    // the message. An empty text part keeps every attachment below the root;
    // Nodemailer ignores an empty string but not an empty Buffer.
    mailOptions.text = Buffer.alloc(0);
  }

  // Nodemailer would send without a From header and with an empty return path.
  if (!hasValue(mailOptions.from)) {
    throw new Error("Missing sender address: set From in the SMTP account or the send node");
  }

  return mailOptions;
}

module.exports = {
  DEFAULT_FIELD_CONFIG,
  MAIL_FIELDS,
  buildMailOptions,
};
