"use strict";

const { types } = require("node:util");

// Attachment entries can come from data the flow author does not control, for
// example a parsed request body. Only the keys handled below reach Nodemailer,
// each with a checked type, in a new object. Other keys are dropped, such as the
// parser metadata of a received email.
const TEXT_KEYS = Object.freeze(["contentType", "contentDisposition", "cid", "encoding", "path", "href"]);
const BODY_KEYS = Object.freeze(["content", "raw"]);
const UNSAFE_HEADER_NAMES = new Set(["__proto__", "constructor", "prototype"]);
// RFC 5322 field name: printable US-ASCII without the colon.
const HEADER_NAME_PATTERN = /^[!-9;-~]+$/;
const DATA_URI_PATTERN = /^data:/i;
// Nodemailer sends an empty file for a longer data URI and for one without a comma.
const MAX_DATA_URI_LENGTH = 50 * 1024 * 1024;
const HTTP_URL_PATTERN = /^https?:\/\//i;

function isAbsent(value) {
  return value === undefined || value === null || value === false || value === "";
}

function isRecord(value) {
  // No prototype comparison: function nodes create their objects in another realm.
  return Object.prototype.toString.call(value) === "[object Object]";
}

function isStream(value) {
  return value !== null && typeof value === "object" &&
    typeof value.pipe === "function" && typeof value.on === "function";
}

function isBody(value) {
  // A Buffer is a Uint8Array. Objects that describe a file or URL are not a body.
  return typeof value === "string" || types.isUint8Array(value) || isStream(value);
}

function fail(position, problem) {
  return new Error(`Attachment ${position}: ${problem}`);
}

function readHeaders(value, key, position, { allowLists }) {
  if (!isRecord(value)) {
    throw fail(position, `${key} must be an object with string values`);
  }

  const headers = {};

  for (const name of Object.keys(value)) {
    const headerValue = value[name];
    const isList = allowLists && Array.isArray(headerValue) &&
      headerValue.every((item) => typeof item === "string");

    if (!HEADER_NAME_PATTERN.test(name) || UNSAFE_HEADER_NAMES.has(name)) {
      throw fail(position, `${key} contains an invalid header name`);
    }

    if (typeof headerValue !== "string" && !isList) {
      throw fail(position, `${key} must be an object with string values`);
    }

    headers[name] = isList ? [...headerValue] : headerValue;
  }

  return headers;
}

function assertDataUri(value, position) {
  if (!DATA_URI_PATTERN.test(value)) {
    return;
  }

  if (value.length > MAX_DATA_URI_LENGTH) {
    throw fail(position, "data URI is too long, pass the data as a Buffer in content");
  }

  if (!value.includes(",")) {
    throw fail(position, "data URI contains no data");
  }
}

function assertSourceAllowed(attachment, position, access) {
  const { path, href } = attachment;
  const pathIsUrl = path !== undefined && HTTP_URL_PATTERN.test(path);
  const usesFile = path !== undefined && !pathIsUrl && !DATA_URI_PATTERN.test(path);
  const usesUrl = pathIsUrl || (href !== undefined && !DATA_URI_PATTERN.test(href));

  if (usesFile && access.allowFileAccess !== true) {
    throw fail(position, "file paths are not enabled for this node");
  }

  if (usesUrl && access.allowUrlAccess !== true) {
    throw fail(position, "URLs are not enabled for this node");
  }
}

function normalizeAttachment(entry, position, access) {
  if (!isRecord(entry)) {
    throw new Error(`Attachment ${position} must be an object`);
  }

  const attachment = {};
  const { filename, headers, httpHeaders } = entry;

  // Nodemailer reads `false` as "send this attachment without a filename".
  if (filename === false || (typeof filename === "string" && filename !== "")) {
    attachment.filename = filename;
  } else if (!isAbsent(filename)) {
    throw fail(position, "filename must be a string");
  }

  for (const key of TEXT_KEYS) {
    const value = entry[key];

    if (typeof value === "string" && value !== "") {
      attachment[key] = value;
    } else if (!isAbsent(value)) {
      throw fail(position, `${key} must be a string`);
    }
  }

  // Node.js throws synchronously for such a path, inside Nodemailer and outside
  // of any error handler, which would end the Node-RED process.
  if (attachment.path !== undefined && attachment.path.includes("\0")) {
    throw fail(position, "path must not contain null bytes");
  }

  // An empty string or Buffer is a file without content, which can be intended.
  // A value that is not there means that the flow lost it.
  let hasSource = attachment.path !== undefined || attachment.href !== undefined;

  for (const key of BODY_KEYS) {
    const value = entry[key];

    hasSource ||= isBody(value);

    if (isBody(value) && value !== "") {
      attachment[key] = value;
    } else if (!isAbsent(value)) {
      throw fail(position, `${key} must be a string, a Buffer or a readable stream`);
    }
  }

  // Nodemailer encodes as base64 when this key is missing and chooses an
  // encoding itself when the key is present without a value. Keep that choice.
  if ("contentTransferEncoding" in entry) {
    const value = entry.contentTransferEncoding;

    if (typeof value === "string" && value !== "") {
      attachment.contentTransferEncoding = value;
    } else if (isAbsent(value)) {
      attachment.contentTransferEncoding = false;
    } else {
      throw fail(position, "contentTransferEncoding must be a string or false");
    }
  }

  // Parsed emails carry their original part headers as a Map. Nodemailer never
  // used those, so they are left out instead of being rejected.
  if (!isAbsent(headers) && !types.isMap(headers)) {
    attachment.headers = readHeaders(headers, "headers", position, { allowLists: true });
  }

  if (!isAbsent(httpHeaders)) {
    attachment.httpHeaders = readHeaders(httpHeaders, "httpHeaders", position, { allowLists: false });
  }

  // Nodemailer would apply these to a URL request, where message data could
  // switch certificate validation off. Dropping them silently would hide that.
  if (!isAbsent(entry.tls)) {
    throw fail(position, "tls is not supported");
  }

  if (!hasSource) {
    throw fail(position, "content is missing");
  }

  for (const key of ["path", "href"]) {
    assertDataUri(attachment[key], position);
  }

  assertSourceAllowed(attachment, position, access);

  return attachment;
}

function normalizeAttachments(value, access) {
  if (!Array.isArray(value)) {
    throw new Error("Attachments field must resolve to an array");
  }

  const policy = isRecord(access) ? access : {};

  // Array.from also visits the holes of a sparse array.
  return Array.from(value, (entry, index) => normalizeAttachment(entry, index + 1, policy));
}

module.exports = {
  normalizeAttachments,
};
