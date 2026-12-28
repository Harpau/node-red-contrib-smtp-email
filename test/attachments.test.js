"use strict";

const assert = require("node:assert/strict");
const { Readable } = require("node:stream");
const test = require("node:test");
const vm = require("node:vm");

const { normalizeAttachments } = require("../lib/attachments");

const FILE_ONLY = Object.freeze({ allowFileAccess: true, allowUrlAccess: false });
const URL_ONLY = Object.freeze({ allowFileAccess: false, allowUrlAccess: true });
const FILE_PATH = "/placeholder/reports/report.pdf";
const FILE_URL = "https://files.example.invalid/report.pdf";
const DATA_URI = "data:text/plain;base64,aGVsbG8=";

function failure(message) {
  return { name: "Error", message };
}

const FILE_REFUSED = failure("Attachment 1: file paths are not enabled for this node");
const URL_REFUSED = failure("Attachment 1: URLs are not enabled for this node");

test("normalizeAttachments passes the supported keys on as new objects", () => {
  const content = Buffer.from("hello");
  const entry = {
    filename: "note.txt",
    content,
    contentType: "text/plain",
    contentDisposition: "inline",
    contentTransferEncoding: "base64",
    cid: "note@example.invalid",
    encoding: "base64",
    headers: { "X-Note": "one", "X-List": ["first", "second"] },
  };

  const [attachment] = normalizeAttachments([entry]);

  assert.deepEqual(attachment, entry);
  assert.notEqual(attachment, entry);
  assert.equal(attachment.content, content);
  assert.notEqual(attachment.headers, entry.headers);
  assert.notEqual(attachment.headers["X-List"], entry.headers["X-List"]);
});

test("normalizeAttachments drops the parser metadata of a received attachment", () => {
  const content = Buffer.from("attachment-body");
  const entry = {
    type: "attachment",
    content,
    contentType: "text/plain",
    partId: "2",
    release: null,
    contentDisposition: "attachment",
    filename: "note.txt",
    contentId: "<part1@example.invalid>",
    cid: "part1@example.invalid",
    related: true,
    headers: new Map([["content-type", { value: "text/plain", params: { name: "note.txt" } }]]),
    checksum: "0123456789abcdef0123456789abcdef",
    size: 15,
  };
  const original = { ...entry };

  assert.deepEqual(normalizeAttachments([entry]), [{
    filename: "note.txt",
    contentType: "text/plain",
    contentDisposition: "attachment",
    cid: "part1@example.invalid",
    content,
  }]);
  assert.deepEqual(entry, original);
});

test("normalizeAttachments drops keys it does not know", () => {
  const entry = {
    filename: "note.txt",
    content: "hello",
    disableFileAccess: false,
    disableUrlAccess: false,
    allowFileAccess: true,
    unknown: { path: FILE_PATH },
  };

  assert.deepEqual(normalizeAttachments([entry]), [{ filename: "note.txt", content: "hello" }]);
});

test("normalizeAttachments accepts strings, binary data and streams as content and raw", () => {
  const buffer = Buffer.from("buffer");
  const bytes = new Uint8Array([104, 105]);
  const stream = Readable.from(["stream"]);
  const attachments = normalizeAttachments([
    { content: "text" },
    { content: buffer },
    { content: bytes },
    { content: stream },
    { raw: "Content-Type: text/plain\r\n\r\nraw" },
    { raw: buffer },
    { raw: stream },
  ]);

  assert.deepEqual(attachments.map((attachment) => Object.keys(attachment)), [
    ["content"], ["content"], ["content"], ["content"], ["raw"], ["raw"], ["raw"],
  ]);
  assert.equal(attachments[1].content, buffer);
  assert.equal(attachments[2].content, bytes);
  assert.equal(attachments[3].content, stream);
  assert.equal(attachments[5].raw, buffer);
  assert.equal(attachments[6].raw, stream);
  stream.destroy();
});

test("normalizeAttachments accepts entries created in another realm", () => {
  // Function nodes run in a vm context, so their objects have foreign prototypes.
  const attachments = vm.runInNewContext(
    '[{ filename: "from-function.txt", content: "hello", headers: { "X-Note": ["one"] } }]',
  );

  assert.deepEqual(normalizeAttachments(attachments), [
    { filename: "from-function.txt", content: "hello", headers: { "X-Note": ["one"] } },
  ]);
});

test("normalizeAttachments treats empty optional values as not set", () => {
  const entry = {
    filename: "",
    content: "hello",
    raw: false,
    contentType: undefined,
    contentDisposition: "",
    cid: false,
    encoding: null,
    path: false,
    href: null,
    headers: null,
    httpHeaders: undefined,
  };

  assert.deepEqual(normalizeAttachments([entry]), [{ content: "hello" }]);
  assert.deepEqual(normalizeAttachments([{ filename: false, content: "" }]), [{ filename: false }]);
});

test("normalizeAttachments rejects an entry without content", () => {
  const entries = [
    {},
    { filename: "report.pdf" },
    { filename: "report.pdf", content: undefined },
    { filename: "report.pdf", content: null, raw: false, path: "", href: null },
    { filename: "report.pdf", data: "in a key that is not read" },
  ];

  for (const entry of entries) {
    assert.throws(() => normalizeAttachments([entry]), failure("Attachment 1: content is missing"));
    assert.throws(
      () => normalizeAttachments([{ content: "ok" }, entry]),
      failure("Attachment 2: content is missing"),
    );
  }
});

test("normalizeAttachments accepts a file that is empty on purpose", () => {
  const content = Buffer.alloc(0);

  assert.deepEqual(normalizeAttachments([{ filename: "empty.txt", content }]), [{ filename: "empty.txt", content }]);
  assert.deepEqual(normalizeAttachments([{ filename: "empty.txt", content: "" }]), [{ filename: "empty.txt" }]);
  assert.deepEqual(normalizeAttachments([{ path: "data:text/plain," }]), [{ path: "data:text/plain," }]);
});

test("normalizeAttachments keeps the transfer encoding choices Nodemailer offers", () => {
  const encodings = (entries) => normalizeAttachments(entries).map((attachment) => (
    Object.prototype.hasOwnProperty.call(attachment, "contentTransferEncoding")
      ? attachment.contentTransferEncoding
      : "default"
  ));

  assert.deepEqual(encodings([
    { content: "a" },
    { content: "a", contentTransferEncoding: "quoted-printable" },
    { content: "a", contentTransferEncoding: false },
    { content: "a", contentTransferEncoding: null },
    { content: "a", contentTransferEncoding: undefined },
    { content: "a", contentTransferEncoding: "" },
  ]), ["default", "quoted-printable", false, false, false, false]);
});

test("normalizeAttachments requires an array of objects", () => {
  for (const value of ["report.pdf", { 0: { content: "a" }, length: 1 }, 5, true]) {
    assert.throws(() => normalizeAttachments(value), failure("Attachments field must resolve to an array"));
  }

  const notObjects = [
    null,
    undefined,
    "report.pdf",
    42,
    true,
    [{ content: "nested" }],
    Buffer.from("buffer"),
    new Map([["content", "map"]]),
    new Date(0),
  ];

  for (const entry of notObjects) {
    assert.throws(() => normalizeAttachments([entry]), failure("Attachment 1 must be an object"));
  }

  // A hole in a sparse array counts as an entry.
  assert.throws(() => normalizeAttachments([, { content: "a" }]), failure("Attachment 1 must be an object"));
  assert.throws(
    () => normalizeAttachments([{ content: "a" }, { content: "b" }, null]),
    failure("Attachment 3 must be an object"),
  );
});

test("normalizeAttachments rejects values of the wrong type with a clear message", () => {
  const object = '{"toString":1}';
  const cases = [
    ['{"filename":123}', "filename must be a string"],
    ['{"filename":true}', "filename must be a string"],
    [`{"filename":${object}}`, "filename must be a string"],
    ['{"content":12345}', "content must be a string, a Buffer or a readable stream"],
    ['{"content":true}', "content must be a string, a Buffer or a readable stream"],
    ['{"content":["a"]}', "content must be a string, a Buffer or a readable stream"],
    ['{"content":{"type":"Buffer","data":[104,105]}}', "content must be a string, a Buffer or a readable stream"],
    ['{"content":{"path":"/placeholder/secret"}}', "content must be a string, a Buffer or a readable stream"],
    ['{"content":{"href":"https://internal.example.invalid/"}}', "content must be a string, a Buffer or a readable stream"],
    ['{"raw":{"path":"/placeholder/secret"}}', "raw must be a string, a Buffer or a readable stream"],
    ['{"raw":7}', "raw must be a string, a Buffer or a readable stream"],
    [`{"path":${object}}`, "path must be a string"],
    ['{"path":["/placeholder/secret"]}', "path must be a string"],
    ['{"path":1}', "path must be a string"],
    [`{"href":${object}}`, "href must be a string"],
    ['{"href":true}', "href must be a string"],
    [`{"contentType":${object}}`, "contentType must be a string"],
    ['{"contentType":5}', "contentType must be a string"],
    [`{"contentDisposition":{"value":${object}}}`, "contentDisposition must be a string"],
    ['{"cid":5}', "cid must be a string"],
    [`{"cid":${object}}`, "cid must be a string"],
    [`{"encoding":${object}}`, "encoding must be a string"],
    [`{"contentTransferEncoding":${object}}`, "contentTransferEncoding must be a string or false"],
    ['{"contentTransferEncoding":true}', "contentTransferEncoding must be a string or false"],
    ['{"contentTransferEncoding":7}', "contentTransferEncoding must be a string or false"],
    ['{"headers":"X-Note: one"}', "headers must be an object with string values"],
    ['{"headers":[{"key":"X-Note","value":"one"}]}', "headers must be an object with string values"],
    ['{"headers":5}', "headers must be an object with string values"],
    ['{"headers":{"X-Note":5}}', "headers must be an object with string values"],
    ['{"headers":{"X-Note":null}}', "headers must be an object with string values"],
    ['{"headers":{"X-Note":["one",2]}}', "headers must be an object with string values"],
    [`{"headers":{"X-Note":{"value":${object}}}}`, "headers must be an object with string values"],
    ['{"headers":{"X-Note":{"prepared":true,"value":"one\\r\\nX-Injected: yes"}}}', "headers must be an object with string values"],
    ['{"headers":{"X-Note\\r\\nX-Injected":"yes"}}', "headers contains an invalid header name"],
    ['{"headers":{"X-Note: one":"two"}}', "headers contains an invalid header name"],
    ['{"headers":{"X Note":"one"}}', "headers contains an invalid header name"],
    ['{"headers":{"":"one"}}', "headers contains an invalid header name"],
    ['{"headers":{"__proto__":"one"}}', "headers contains an invalid header name"],
    ['{"headers":{"constructor":"one"}}', "headers contains an invalid header name"],
    ['{"httpHeaders":"authorization: placeholder"}', "httpHeaders must be an object with string values"],
    ['{"httpHeaders":{"x-probe":["one"]}}', "httpHeaders must be an object with string values"],
    ['{"httpHeaders":{"x-probe":{"value":"one"}}}', "httpHeaders must be an object with string values"],
    ['{"httpHeaders":{"x probe":"one"}}', "httpHeaders contains an invalid header name"],
  ];

  for (const [json, problem] of cases) {
    assert.throws(
      // JSON.parse yields what a request body would: objects without usable methods.
      () => normalizeAttachments([{ content: "first" }, JSON.parse(json)], { allowFileAccess: true, allowUrlAccess: true }),
      failure(`Attachment 2: ${problem}`),
      json,
    );
  }

  assert.throws(
    () => normalizeAttachments([{ httpHeaders: new Map([["x-probe", "one"]]) }]),
    failure("Attachment 1: httpHeaders must be an object with string values"),
  );
});

test("normalizeAttachments rejects TLS options for URL requests", () => {
  const open = { allowFileAccess: true, allowUrlAccess: true };

  for (const tls of [{ rejectUnauthorized: false }, { ca: "placeholder" }, {}, "none", 1, true]) {
    for (const entry of [{ href: FILE_URL, tls }, { content: "inline", tls }]) {
      assert.throws(() => normalizeAttachments([entry], open), failure("Attachment 1: tls is not supported"));
    }
  }

  assert.deepEqual(normalizeAttachments([{ href: FILE_URL, tls: null }, { href: FILE_URL, tls: false }], open), [
    { href: FILE_URL },
    { href: FILE_URL },
  ]);
});

test("normalizeAttachments rejects a file path with a null byte even when files are allowed", () => {
  for (const path of [`${FILE_PATH}\0.txt`, "data:text/plain,hello\0", `${FILE_URL}\0`]) {
    assert.throws(
      () => normalizeAttachments([{ path }], { allowFileAccess: true, allowUrlAccess: true }),
      failure("Attachment 1: path must not contain null bytes"),
    );
  }
});

test("normalizeAttachments refuses file paths and URLs unless access is enabled", () => {
  const closed = [undefined, null, {}, "open", { allowFileAccess: false, allowUrlAccess: false },
    // Only the boolean true opens access. The send node converts its settings.
    { allowFileAccess: "true", allowUrlAccess: "true" }, { allowFileAccess: 1, allowUrlAccess: 1 }];

  for (const access of closed) {
    assert.throws(() => normalizeAttachments([{ path: FILE_PATH }], access), FILE_REFUSED);
    assert.throws(() => normalizeAttachments([{ path: "report.pdf" }], access), FILE_REFUSED);
    assert.throws(() => normalizeAttachments([{ path: "C:\\reports\\report.pdf" }], access), FILE_REFUSED);
    assert.throws(() => normalizeAttachments([{ path: "file:///placeholder/report.pdf" }], access), FILE_REFUSED);
    assert.throws(() => normalizeAttachments([{ path: "ftp://files.example.invalid/a" }], access), FILE_REFUSED);
    assert.throws(() => normalizeAttachments([{ href: FILE_URL }], access), URL_REFUSED);
    assert.throws(() => normalizeAttachments([{ path: FILE_URL }], access), URL_REFUSED);
    assert.throws(() => normalizeAttachments([{ path: "HTTP://files.example.invalid/a" }], access), URL_REFUSED);
    assert.throws(() => normalizeAttachments([{ href: "file:///placeholder/report.pdf" }], access), URL_REFUSED);
    assert.throws(() => normalizeAttachments([{ href: "files.example.invalid/a" }], access), URL_REFUSED);
  }

  // A source is refused even when the entry also carries content of its own.
  assert.throws(() => normalizeAttachments([{ content: "inline", path: FILE_PATH }]), FILE_REFUSED);
  assert.throws(() => normalizeAttachments([{ raw: "inline", href: FILE_URL }]), URL_REFUSED);
  assert.throws(() => normalizeAttachments([{ path: DATA_URI, href: FILE_URL }]), URL_REFUSED);
  assert.throws(
    () => normalizeAttachments([{ content: "first" }, { path: FILE_PATH }]),
    failure("Attachment 2: file paths are not enabled for this node"),
  );
});

test("normalizeAttachments opens file paths and URLs separately", () => {
  assert.deepEqual(normalizeAttachments([{ path: FILE_PATH }], FILE_ONLY), [{ path: FILE_PATH }]);
  assert.throws(() => normalizeAttachments([{ href: FILE_URL }], FILE_ONLY), URL_REFUSED);
  assert.throws(() => normalizeAttachments([{ path: FILE_URL }], FILE_ONLY), URL_REFUSED);

  const viaHref = { href: FILE_URL, httpHeaders: { authorization: "placeholder" } };
  assert.deepEqual(normalizeAttachments([viaHref, { path: FILE_URL }], URL_ONLY), [viaHref, { path: FILE_URL }]);
  assert.notEqual(normalizeAttachments([viaHref], URL_ONLY)[0].httpHeaders, viaHref.httpHeaders);
  assert.throws(() => normalizeAttachments([{ path: FILE_PATH }], URL_ONLY), FILE_REFUSED);
});

test("normalizeAttachments accepts data URIs without any access", () => {
  const entries = [{ path: DATA_URI }, { href: DATA_URI }, { path: "DATA:text/plain,hello" }];

  assert.deepEqual(normalizeAttachments(entries), entries);
});

// Nodemailer replaces these with an empty file and reports success.
test("normalizeAttachments rejects data URIs that Nodemailer cannot read", () => {
  const limit = 50 * 1024 * 1024;
  const ofLength = (length) => DATA_URI.padEnd(length, "A");

  for (const key of ["path", "href"]) {
    for (const uri of ["data:", "data:text/plain;base64", "DATA:aGVsbG8="]) {
      assert.throws(
        () => normalizeAttachments([{ [key]: uri }]),
        failure("Attachment 1: data URI contains no data"),
      );
    }

    assert.equal(normalizeAttachments([{ [key]: ofLength(limit) }])[0][key].length, limit);
    assert.throws(
      () => normalizeAttachments([{ [key]: ofLength(limit + 1) }]),
      failure("Attachment 1: data URI is too long, pass the data as a Buffer in content"),
    );
  }
});

test("normalizeAttachments does not repeat attachment values in its messages", () => {
  const marker = "PRIVATE-MARKER";
  const entries = [
    { path: `/placeholder/${marker}` },
    { href: `https://internal.example.invalid/${marker}` },
    { path: `/placeholder/${marker}\0` },
    { path: `data:${marker}` },
    { filename: marker },
    { filename: { [marker]: marker } },
    { content: { path: `/placeholder/${marker}` } },
    { headers: { [`X ${marker}`]: marker } },
    { headers: { "X-Note": { value: marker } } },
    { httpHeaders: { authorization: [marker] } },
    marker,
  ];

  for (const entry of entries) {
    assert.throws(() => normalizeAttachments([entry]), (error) => {
      assert.doesNotMatch(error.message, new RegExp(marker));
      return true;
    });
  }
});

test("normalizeAttachments leaves the entries it reads unchanged", () => {
  const entries = [
    Object.freeze({ filename: "a.txt", content: "a", headers: Object.freeze({ "X-Note": Object.freeze(["one"]) }) }),
    Object.freeze({ path: DATA_URI, contentTransferEncoding: null, unknown: 1 }),
  ];
  const original = structuredClone(entries);

  const attachments = normalizeAttachments(Object.freeze(entries));
  attachments[0].filename = "changed.txt";
  attachments[0].headers["X-Note"].push("two");
  attachments[1].path = false;

  assert.deepEqual(entries, original);
});
