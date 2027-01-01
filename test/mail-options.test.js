"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const { DEFAULT_FIELD_CONFIG, buildMailOptions } = require("../lib/mail-options");

function createImapMessage({ ackToken = { id: "ack-token" }, attachments } = {}) {
  const msg = {
    topic: "Legacy topic",
    to: "legacy-recipient@example.invalid",
    payload: "Legacy payload",
    email: {
      topic: "IMAP subject",
      from: "Original Sender <original-sender@example.invalid>",
      to: "Original Recipient <original-recipient@example.invalid>",
      cc: "Original Copy <original-copy@example.invalid>",
      bcc: "Original Blind <original-blind@example.invalid>",
      text: "IMAP text",
      html: "<p>IMAP HTML</p>",
      header: {
        "reply-to": "Reply Person <reply@example.invalid>",
      },
    },
    imap: { ackToken },
  };

  if (attachments) {
    msg.email.attachments = attachments;
  }

  return msg;
}

test("default field config matches safe IMAP-oriented defaults", () => {
  assert.deepEqual(DEFAULT_FIELD_CONFIG.to, { source: "str", value: "" });
  assert.deepEqual(DEFAULT_FIELD_CONFIG.cc, { source: "str", value: "" });
  assert.deepEqual(DEFAULT_FIELD_CONFIG.bcc, { source: "str", value: "" });
  assert.deepEqual(DEFAULT_FIELD_CONFIG.from, { source: "str", value: "" });
  assert.deepEqual(DEFAULT_FIELD_CONFIG.replyTo, { source: "msg", value: "email.header.reply-to" });
  assert.deepEqual(DEFAULT_FIELD_CONFIG.subject, { source: "msg", value: "email.topic" });
  assert.deepEqual(DEFAULT_FIELD_CONFIG.text, { source: "msg", value: "email.text" });
  assert.deepEqual(DEFAULT_FIELD_CONFIG.html, { source: "msg", value: "email.html" });
  assert.deepEqual(DEFAULT_FIELD_CONFIG.attachments, { source: "msg", value: "email.attachments" });
});

test("buildMailOptions maps configured msg paths and fixed strings", () => {
  const attachment = { filename: "note.txt", content: "hello" };
  const msg = createImapMessage({ attachments: [attachment] });

  const mailOptions = buildMailOptions({
    msg,
    account: { from: "forwarder@example.invalid" },
    fieldConfig: {
      toSource: "str",
      toValue: "new-recipient@example.invalid",
      ccSource: "msg",
      ccValue: "email.cc",
      bccSource: "msg",
      bccValue: "email.bcc",
    },
  });

  assert.deepEqual(mailOptions, {
    to: "new-recipient@example.invalid",
    cc: "Original Copy <original-copy@example.invalid>",
    bcc: "Original Blind <original-blind@example.invalid>",
    from: "forwarder@example.invalid",
    replyTo: "Reply Person <reply@example.invalid>",
    subject: "IMAP subject",
    text: "IMAP text",
    html: "<p>IMAP HTML</p>",
    attachments: [attachment],
  });
});

test("buildMailOptions passes attachments as checked copies and keeps msg unchanged", () => {
  const content = Buffer.from("hello");
  const attachment = { filename: "note.txt", content, checksum: "parser metadata" };
  const attachments = [attachment];
  const msg = createImapMessage({ attachments });

  const mailOptions = buildMailOptions({
    msg,
    account: { from: "forwarder@example.invalid" },
    fieldConfig: { toSource: "str", toValue: "new-recipient@example.invalid" },
  });

  assert.deepEqual(mailOptions.attachments, [{ filename: "note.txt", content }]);
  assert.notEqual(mailOptions.attachments, attachments);
  assert.notEqual(mailOptions.attachments[0], attachment);
  assert.equal(mailOptions.attachments[0].content, content);

  // Nodemailer rewrites the entries it is given; those must not be the caller's.
  mailOptions.attachments[0].filename = "changed.txt";
  mailOptions.attachments.push({ content: "added" });

  assert.equal(msg.email.attachments, attachments);
  assert.deepEqual(attachments, [attachment]);
  assert.deepEqual(attachment, { filename: "note.txt", content, checksum: "parser metadata" });
});

test("buildMailOptions rejects malformed attachment entries", () => {
  const build = (attachments) => buildMailOptions({
    msg: createImapMessage({ attachments }),
    account: { from: "forwarder@example.invalid" },
    fieldConfig: { toSource: "str", toValue: "new-recipient@example.invalid" },
  });

  assert.throws(() => build([null]), /^Error: Attachment 1 must be an object$/);
  assert.throws(
    () => build([{ content: "ok" }, { filename: "note.txt", content: { path: "/placeholder/secret" } }]),
    /^Error: Attachment 2: content must be a string, a Buffer or a readable stream$/,
  );
  assert.throws(
    () => build(JSON.parse('[{"content":"hi","contentTransferEncoding":{"toString":1}}]')),
    /^Error: Attachment 1: contentTransferEncoding must be a string or false$/,
  );
});

test("buildMailOptions refuses file and URL attachments unless access is enabled", () => {
  const fileAttachment = { path: "/placeholder/reports/report.pdf" };
  const urlAttachment = { href: "https://files.example.invalid/report.pdf" };
  const build = (attachments, attachmentAccess) => buildMailOptions({
    msg: createImapMessage({ attachments }),
    account: { from: "forwarder@example.invalid" },
    fieldConfig: { toSource: "str", toValue: "new-recipient@example.invalid" },
    attachmentAccess,
  });

  assert.throws(() => build([fileAttachment]), /^Error: Attachment 1: file paths are not enabled for this node$/);
  assert.throws(() => build([urlAttachment]), /^Error: Attachment 1: URLs are not enabled for this node$/);
  assert.throws(
    () => build([fileAttachment], { allowFileAccess: false, allowUrlAccess: true }),
    /^Error: Attachment 1: file paths are not enabled for this node$/,
  );
  assert.throws(
    () => build([urlAttachment], { allowFileAccess: true, allowUrlAccess: false }),
    /^Error: Attachment 1: URLs are not enabled for this node$/,
  );

  assert.deepEqual(
    build([fileAttachment, urlAttachment], { allowFileAccess: true, allowUrlAccess: true }).attachments,
    [fileAttachment, urlAttachment],
  );
});

test("buildMailOptions never copies access switches from msg into mail options", () => {
  const msg = createImapMessage({ attachments: [{ filename: "note.txt", content: "hello", disableFileAccess: false }] });
  msg.disableFileAccess = false;
  msg.disableUrlAccess = false;
  msg.allowFileAccess = true;
  msg.email.allowUrlAccess = true;

  const mailOptions = buildMailOptions({
    msg,
    account: { from: "forwarder@example.invalid" },
    fieldConfig: { toSource: "str", toValue: "new-recipient@example.invalid" },
  });

  assert.deepEqual(Object.keys(mailOptions).sort(), ["attachments", "from", "html", "replyTo", "subject", "text", "to"]);
  assert.deepEqual(mailOptions.attachments, [{ filename: "note.txt", content: "hello" }]);
});

test("buildMailOptions does not use legacy msg.to msg.payload or mode automatically", () => {
  const msg = createImapMessage();

  assert.throws(
    () => buildMailOptions({
      mode: "forward",
      msg,
      account: { from: "forwarder@example.invalid" },
    }),
    /Missing configured email recipient/,
  );
});

test("buildMailOptions falls back to account.from instead of msg.email.from by default", () => {
  const mailOptions = buildMailOptions({
    msg: createImapMessage(),
    account: { from: "forwarder@example.invalid" },
    fieldConfig: {
      toSource: "str",
      toValue: "new-recipient@example.invalid",
    },
  });

  assert.equal(mailOptions.from, "forwarder@example.invalid");
});

test("buildMailOptions can use fixed strings for ordinary mail fields", () => {
  const mailOptions = buildMailOptions({
    msg: createImapMessage(),
    account: { from: "forwarder@example.invalid" },
    fieldConfig: {
      toSource: "str",
      toValue: "new-recipient@example.invalid",
      subjectSource: "str",
      subjectValue: "Fixed subject",
      textSource: "str",
      textValue: "Fixed text",
      htmlSource: "str",
      htmlValue: "",
      replyToSource: "str",
      replyToValue: "reply@example.invalid",
    },
  });

  assert.deepEqual(mailOptions, {
    to: "new-recipient@example.invalid",
    from: "forwarder@example.invalid",
    replyTo: "reply@example.invalid",
    subject: "Fixed subject",
    text: "Fixed text",
  });
});

test("buildMailOptions rejects fixed string attachments", () => {
  assert.throws(
    () => buildMailOptions({
      msg: createImapMessage(),
      account: { from: "forwarder@example.invalid" },
      fieldConfig: {
        toSource: "str",
        toValue: "new-recipient@example.invalid",
        attachmentsSource: "str",
        attachmentsValue: "not-json-and-not-a-path",
      },
    }),
    /Attachments cannot be configured as a fixed string/,
  );
});

test("buildMailOptions rejects attachment msg paths that do not resolve to arrays", () => {
  assert.throws(
    () => buildMailOptions({
      msg: createImapMessage(),
      account: { from: "forwarder@example.invalid" },
      fieldConfig: {
        toSource: "str",
        toValue: "new-recipient@example.invalid",
        attachmentsSource: "msg",
        attachmentsValue: "email.text",
      },
    }),
    /Attachments field must resolve to an array/,
  );
});

test("buildMailOptions normalizes reply-to header values", () => {
  const msg = createImapMessage();
  msg.email.header["reply-to"] = [
    { text: "First <first@example.invalid>" },
    "Second <second@example.invalid>",
  ];

  const mailOptions = buildMailOptions({
    msg,
    account: { from: "forwarder@example.invalid" },
    fieldConfig: {
      toSource: "str",
      toValue: "new-recipient@example.invalid",
    },
  });

  assert.deepEqual(mailOptions.replyTo, ["First <first@example.invalid>", "Second <second@example.invalid>"]);
});

const ADDRESS_FIELDS = ["to", "cc", "bcc", "from"];

function buildWithField(field, value, path = "input") {
  return buildMailOptions({
    msg: { ...createImapMessage(), input: value },
    account: { from: "forwarder@example.invalid" },
    fieldConfig: {
      toSource: "str",
      toValue: "new-recipient@example.invalid",
      [`${field}Source`]: "msg",
      [`${field}Value`]: path,
    },
  })[field];
}

test("buildMailOptions reads addresses from objects", () => {
  const jane = { name: "Doe, Jane", address: "jane@example.invalid", extra: "dropped" };

  for (const field of [...ADDRESS_FIELDS, "replyTo"]) {
    assert.deepEqual(buildWithField(field, jane), { name: "Doe, Jane", address: "jane@example.invalid" });
    assert.deepEqual(
      buildWithField(field, ["john@example.invalid", jane, [{ address: "max@example.invalid", name: null }]]),
      [
        "john@example.invalid",
        { name: "Doe, Jane", address: "jane@example.invalid" },
        { name: "", address: "max@example.invalid" },
      ],
    );
    // The shape a mail parser gives to an address header.
    assert.equal(
      buildWithField(field, { value: [{ address: "jane@example.invalid", name: "" }], text: "jane@example.invalid" }),
      "jane@example.invalid",
    );
  }

  // Nodemailer may rewrite the object it is given; that must not be the caller's.
  assert.notEqual(buildWithField("cc", jane), jane);
  // A name without an address is passed on, so that it is listed as rejected.
  assert.deepEqual(buildWithField("cc", [{ name: "Jane", address: "" }]), [{ name: "Jane", address: "" }]);
});

test("buildMailOptions leaves out empty addresses", () => {
  const empty = [undefined, null, "", false, Buffer.alloc(0), { address: "" }, { text: "", value: [] }];

  for (const value of [...empty, [], empty]) {
    assert.equal(buildWithField("cc", value), undefined);
    assert.equal(buildWithField("bcc", value), undefined);
    assert.equal(buildWithField("from", value), "forwarder@example.invalid");
    assert.throws(() => buildWithField("to", value), /^Error: Missing configured email recipient$/);
  }

  assert.deepEqual(buildWithField("cc", [...empty, "jane@example.invalid"]), ["jane@example.invalid"]);
});

test("buildMailOptions fails instead of dropping a value that holds no address", () => {
  const marker = "PRIVATE-MARKER";
  const unusable = [42, true, {}, { email: marker }, { address: 42 }, { name: marker }, new Map([[marker, 1]]), () => marker];

  for (const field of ADDRESS_FIELDS) {
    for (const value of unusable) {
      assert.throws(() => buildWithField(field, value), {
        name: "Error",
        message: `Field ${field} must be an address string or an object with an address`,
      });
      assert.throws(() => buildWithField(field, ["jane@example.invalid", value]), {
        name: "Error",
        message: `Field ${field}: entry 2 must be an address string or an object with an address`,
      });
    }
  }

  // A reply address stays optional.
  assert.deepEqual(buildWithField("replyTo", [42, "jane@example.invalid"]), ["jane@example.invalid"]);
});

test("buildMailOptions reads msg paths with brackets", () => {
  const input = {
    list: ["first@example.invalid", "second@example.invalid"],
    rows: [{ "mail address": "third@example.invalid" }],
    "reply-to": "fourth@example.invalid",
    "a.b": "fifth@example.invalid",
  };
  const paths = {
    "input.list[1]": "second@example.invalid",
    "msg.input.list[0]": "first@example.invalid",
    'msg["input"].list[0]': "first@example.invalid",
    'input.rows[0]["mail address"]': "third@example.invalid",
    "input.rows[0]['mail address']": "third@example.invalid",
    'input["reply-to"]': "fourth@example.invalid",
    "input.reply-to": "fourth@example.invalid",
    'input["a.b"]': "fifth@example.invalid",
    "input.list.1": "second@example.invalid",
  };

  for (const [path, address] of Object.entries(paths)) {
    assert.equal(buildWithField("cc", input, path), address, path);
  }

  for (const path of ["input.list[2]", "input.missing[0]", 'input["missing"].list[0]']) {
    assert.equal(buildWithField("cc", input, path), undefined, path);
  }
});

test("buildMailOptions rejects msg paths it cannot read", () => {
  const invalid = ["input.list[", "input.list[0", "input.list[]", "input.list[x]", "input.list[-1]", "input.list[0]x",
    "input..list[0]", "input.list[0].", "input.list[msg.index]", 'input["list]', "input[\"list']", "input.list[0] "];

  for (const path of invalid) {
    assert.throws(() => buildWithField("cc", { list: ["first@example.invalid"] }, path), {
      name: "Error",
      message: `Invalid msg path for email field: ${path}`,
    });
  }

  for (const path of ['input["__proto__"].polluted', "input['constructor']", "input.prototype[0]"]) {
    assert.throws(() => buildWithField("cc", {}, path), {
      name: "Error",
      message: `Unsafe msg path for email field: ${path}`,
    });
  }
});

function buildReplyTo({ header = {}, from, ...config } = {}) {
  return buildMailOptions({
    msg: { email: { from, text: "IMAP text", header }, other: {} },
    account: { from: "forwarder@example.invalid" },
    fieldConfig: { toSource: "str", toValue: "new-recipient@example.invalid", ...config },
  }).replyTo;
}

test("buildMailOptions omits unusable reply-to objects", () => {
  assert.equal(buildReplyTo({ header: { "reply-to": { value: "not a supported address shape" } } }), undefined);
});

test("buildMailOptions replies to the original sender when the email has no reply-to", () => {
  const from = '"Doe, Jane" <jane@example.invalid>';

  for (const header of [
    undefined,
    {},
    { "reply-to": "" },
    { "reply-to": [] },
    // What the mail parser makes of an empty header, and a value without address.
    { "reply-to": { value: [], html: "", text: "" } },
    { "reply-to": { value: "not a supported address shape" } },
  ]) {
    assert.equal(buildReplyTo({ header, from }), from, JSON.stringify(header));
  }

  assert.equal(buildReplyTo({ from, replyToSource: "msg", replyToValue: "msg.email.header.reply-to" }), from);
  assert.deepEqual(
    buildReplyTo({ from: { name: "Jane", address: "jane@example.invalid" } }),
    { name: "Jane", address: "jane@example.invalid" },
  );
  assert.equal(buildReplyTo({ header: { "reply-to": "reply@example.invalid" }, from }), "reply@example.invalid");
});

test("buildMailOptions sets no reply-to when there is no usable sender", () => {
  for (const from of [undefined, "", null, 42, {}, []]) {
    assert.equal(buildReplyTo({ from }), undefined, JSON.stringify(from));
  }

  const { replyTo } = buildMailOptions({
    msg: { text: "Text" },
    account: { from: "forwarder@example.invalid" },
    fieldConfig: { toSource: "str", toValue: "new-recipient@example.invalid", textValue: "text" },
  });
  assert.equal(replyTo, undefined);
});

test("buildMailOptions takes any other reply-to setting as configured", () => {
  const from = "Original Sender <original-sender@example.invalid>";

  for (const config of [
    { replyToSource: "str", replyToValue: "" },
    { replyToSource: "msg", replyToValue: "" },
    { replyToSource: "msg", replyToValue: "other.replyTo" },
    // A fixed string that merely looks like the default path.
    { replyToSource: "str", replyToValue: "email.header.reply-to" },
  ]) {
    const expected = config.replyToSource === "str" && config.replyToValue ? config.replyToValue : undefined;
    assert.equal(buildReplyTo({ from, ...config }), expected, JSON.stringify(config));
  }
});

test("buildMailOptions rejects unsafe msg paths", () => {
  assert.throws(
    () => buildMailOptions({
      msg: createImapMessage(),
      account: { from: "forwarder@example.invalid" },
      fieldConfig: {
        toSource: "msg",
        toValue: "__proto__.polluted",
      },
    }),
    /Unsafe msg path/,
  );
});

test("buildMailOptions sends attachments without a text or html body", () => {
  const build = (email) => buildMailOptions({
    msg: { email },
    account: { from: "forwarder@example.invalid" },
    fieldConfig: { toSource: "str", toValue: "new-recipient@example.invalid" },
  });
  const attachments = [{ filename: "scan.pdf", content: Buffer.from("scan") }];

  for (const email of [{ attachments }, { text: "", html: undefined, attachments }]) {
    const mailOptions = build(email);

    assert.equal(mailOptions.attachments.length, 1);
    // An empty Buffer, not an empty string: see the integration test.
    assert.deepEqual(mailOptions.text, Buffer.alloc(0));
    assert.equal(mailOptions.html, undefined);
  }

  assert.equal(build({ html: "<p>Body</p>", attachments }).text, undefined);

  for (const email of [{}, { text: "" }, { attachments: [] }, { attachments: "" }]) {
    assert.throws(() => build(email), /^Error: No email content to send$/, JSON.stringify(email));
  }

  assert.throws(() => build({ attachments: [{ filename: "scan.pdf" }] }), /Attachment 1: content is missing/);
});

test("buildMailOptions requires recipient and some content", () => {
  assert.throws(
    () => buildMailOptions({
      msg: createImapMessage(),
      account: { from: "forwarder@example.invalid" },
      fieldConfig: {
        toSource: "str",
        toValue: "",
      },
    }),
    /Missing configured email recipient/,
  );

  assert.throws(
    () => buildMailOptions({
      msg: createImapMessage(),
      account: { from: "forwarder@example.invalid" },
      fieldConfig: {
        toSource: "str",
        toValue: "new-recipient@example.invalid",
        textSource: "str",
        textValue: "",
        htmlSource: "str",
        htmlValue: "",
      },
    }),
    /No email content to send/,
  );
});

test("buildMailOptions requires a sender from the send node or the account", () => {
  const build = (account, fieldConfig) => buildMailOptions({
    msg: { ...createImapMessage(), sender: "node@example.invalid" },
    account,
    fieldConfig: { toSource: "str", toValue: "new-recipient@example.invalid", ...fieldConfig },
  });
  const missing = /^Error: Missing sender address: set From in the SMTP account or the send node$/;

  for (const account of [{}, { from: "" }, { from: undefined }]) {
    assert.throws(() => build(account), missing);
    assert.throws(() => build(account, { fromSource: "msg", fromValue: "nowhere" }), missing);
    assert.equal(build(account, { fromSource: "msg", fromValue: "sender" }).from, "node@example.invalid");
  }

  // The login name is a credential and never becomes the sender by itself.
  assert.throws(() => build({ credentials: { username: "login@example.invalid", password: "placeholder" } }), missing);
});

test("buildMailOptions sends numbers as text", () => {
  const build = (value, fields = ["subject", "text", "html"]) => buildMailOptions({
    msg: { value },
    account: { from: "forwarder@example.invalid" },
    fieldConfig: {
      toSource: "str",
      toValue: "new-recipient@example.invalid",
      ...Object.fromEntries(fields.flatMap((field) => [[`${field}Source`, "msg"], [`${field}Value`, "value"]])),
    },
  });

  for (const [value, text] of [[21.5, "21.5"], [0, "0"], [-3, "-3"], [12n, "12"]]) {
    const { subject, text: body, html } = build(value);

    assert.deepEqual([subject, body, html], [text, text, text]);
  }

  // imap email in sets html to false if an email has no HTML part.
  for (const value of [false, true, Number.NaN, Number.POSITIVE_INFINITY, {}]) {
    assert.throws(() => build(value), /^Error: No email content to send$/);
  }
});

test("buildMailOptions does not mutate msg or imap ack tokens", () => {
  const ackToken = { id: "ack-token" };
  const msg = createImapMessage({ ackToken });
  const imap = msg.imap;
  const originalMsg = structuredClone(msg);

  buildMailOptions({
    msg,
    account: { from: "forwarder@example.invalid" },
    fieldConfig: {
      toSource: "str",
      toValue: "new-recipient@example.invalid",
    },
  });

  assert.deepEqual(msg, originalMsg);
  assert.equal(msg.imap, imap);
  assert.equal(msg.imap.ackToken, ackToken);
});

test("buildMailOptions does not copy credential or transport fields into mail options", () => {
  const msg = createImapMessage();
  msg.username = "msg-user";
  msg.password = "msg-password";
  msg.auth = { user: "msg-auth-user", pass: "msg-auth-pass" };

  const mailOptions = buildMailOptions({
    msg,
    account: {
      from: "forwarder@example.invalid",
      username: "account-user",
      password: "account-password",
      auth: { user: "account-auth-user", pass: "account-auth-pass" },
    },
    fieldConfig: {
      toSource: "str",
      toValue: "new-recipient@example.invalid",
    },
  });

  assert.equal(mailOptions.username, undefined);
  assert.equal(mailOptions.password, undefined);
  assert.equal(mailOptions.user, undefined);
  assert.equal(mailOptions.pass, undefined);
  assert.equal(mailOptions.auth, undefined);
});
