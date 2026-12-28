"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const registerSmtpEmailSendNode = require("../nodes/smtp-email-send");
const { startSmtpFixture } = require("../scripts/practice-test/fixtures");

// These tests use the real Nodemailer against an in-process relay bound to the
// loopback interface. Nothing leaves the machine and no account is involved.
// The recipient comes from the message, as in a flow that takes it from
// received data and checks its domain before it reaches the send node.

async function startRelay(t) {
  const relay = await startSmtpFixture({ mode: "noauth" });

  t.after(() => relay.close());

  return relay;
}

function createSendNode(relay, config = {}) {
  let SendNode;
  const account = { host: "127.0.0.1", port: relay.port, secure: false, from: "forwarder@example.invalid" };
  const RED = {
    nodes: {
      createNode(node) {
        node.handlers = new Map();
        node.on = (event, handler) => node.handlers.set(event, handler);
        node.status = () => {};
        node.send = () => {};
      },
      getNode: () => account,
      registerType(type, constructor) {
        SendNode = constructor;
      },
    },
  };

  // No transport factory: the node creates a real Nodemailer transport.
  registerSmtpEmailSendNode(RED, { verifyAccount: async () => "connected" });

  return new SendNode({ account: "smtp-account-1", toSource: "msg", toValue: "payload.to", ...config });
}

async function send(node, to) {
  const ackToken = { id: "ack-token" };
  const msg = { payload: { to }, email: { topic: "Subject", text: "Body" }, imap: { ackToken } };
  const outputs = [];

  await node.handlers.get("input")(msg, (messages) => outputs.push(messages), () => {});

  assert.equal(outputs.length, 1);
  assert.equal(msg.imap.ackToken, ackToken);

  return { output: outputs[0][0] ? 1 : 2, smtpEmail: msg.smtpEmail };
}

// Every address the relay saw in RCPT TO, in order, and the messages it took.
function envelopeRecipients(relay) {
  return relay.connections.flatMap((connection) => [...connection.rcptAccepted, ...connection.rcptRejected]);
}

function deliveredMessages(relay) {
  return relay.connections.flatMap((connection) => connection.messages);
}

const NO_VALID_RECIPIENT = "Can't send mail - none of the recipients is a valid address";

// Nodemailer up to 10.6.6 read the text after the mailbox as a display name and
// delivered to the first domain, while a check of the last "@" or of the end of
// the address reads the second one (GHSA-2rr7-3r8j-j22f).
test("a second domain after the mailbox names no recipient", { timeout: 10000 }, async (t) => {
  const relay = await startRelay(t);
  const node = createSendNode(relay);

  const alone = await send(node, "user@other.example @allowed.example");

  assert.equal(alone.output, 2);
  assert.equal(alone.smtpEmail.error, NO_VALID_RECIPIENT);
  assert.deepEqual(envelopeRecipients(relay), []);
  assert.deepEqual(deliveredMessages(relay), []);

  // Next to a valid entry only the valid one receives the message.
  const mixed = await send(node, "user@other.example @allowed.example, second@allowed.example");

  assert.equal(mixed.output, 1);
  assert.deepEqual(mixed.smtpEmail.accepted, ["second@allowed.example"]);
  assert.deepEqual(mixed.smtpEmail.rejected, ["user@other.example @allowed.example"]);
  assert.deepEqual(envelopeRecipients(relay), ["second@allowed.example"]);
  assert.equal(deliveredMessages(relay).length, 1);
});

// Nodemailer up to 10.6.6 dropped the part of the local part before such a dot
// and delivered to the rest, while a lenient reader of the same address joins
// both parts (GHSA-7j7x-qp4q-rwj3).
test("whitespace around a dot of the local part keeps the whole local part", { timeout: 10000 }, async (t) => {
  const relay = await startRelay(t);
  const node = createSendNode(relay);

  const result = await send(node, "victim . attacker@corp.example");

  assert.equal(result.output, 1);
  assert.deepEqual(result.smtpEmail.accepted, ["victim.attacker@corp.example"]);
  assert.deepEqual(envelopeRecipients(relay), ["victim.attacker@corp.example"]);
  assert.equal(deliveredMessages(relay).length, 1);
});

// A check of these strings can read allowed.example, while Nodemailer before the
// version that fixes the named advisory delivered to a mailbox at another
// domain. 10.6.11 is the first version that fixes all of them.
const CRAFTED_ENTRIES = [
  ["an unclosed comment inside an angle address (GHSA-ppgq-hq5v-jvjg)", "<user@other.example(@allowed.example"],
  ["a second angle address (GHSA-88gx-fmgj-xx9h)", "Name <user@other.example> <second@allowed.example>"],
  ["a second, unclosed angle address (GHSA-88gx-fmgj-xx9h)", "<user@other.example> <@allowed.example"],
  ["an empty quoted string behind the domain (GHSA-wwx8-gmvg-m95h)", 'user@allowed.example"".other.example'],
  ["an empty angle address behind the domain (GHSA-wwx8-gmvg-m95h)", "user@allowed.example<>.other.example"],
  ["a bare line break before a dot (GHSA-x4pp-6hmm-9gm8)", "user@allowed.example\r\n.other.example"],
  ["a control character before a dot (GHSA-x4pp-6hmm-9gm8)", "user@allowed.example \u0000.other.example"],
  ["a backslash before a second @ (GHSA-x4pp-6hmm-9gm8)", "user@allowed.example\\@other.example"],
  ["a no-break space before a dot (Nodemailer 10.6.10)", "user@other.example\u00a0.allowed.example"],
];

for (const [name, entry] of CRAFTED_ENTRIES) {
  test(`${name} names no recipient`, { timeout: 10000 }, async (t) => {
    const relay = await startRelay(t);
    const node = createSendNode(relay);

    const alone = await send(node, entry);

    assert.equal(alone.output, 2);
    assert.deepEqual(envelopeRecipients(relay), []);
    assert.deepEqual(deliveredMessages(relay), []);

    // Next to a valid entry only the valid one receives the message.
    const mixed = await send(node, `valid@allowed.example, ${entry}`);

    assert.equal(mixed.output, 1);
    assert.deepEqual(mixed.smtpEmail.accepted, ["valid@allowed.example"]);
    assert.equal(mixed.smtpEmail.rejected.length, 1);
    assert.deepEqual(envelopeRecipients(relay), ["valid@allowed.example"]);
    assert.equal(deliveredMessages(relay).length, 1);
  });
}

// U+FF20 is a fullwidth "@". No conformant reader takes this for a domain, but
// Nodemailer up to 10.6.7 encoded it into an "xn--" domain that anybody could
// register (GHSA-f2c2-38w6-2hm2). Later versions pass it on as it is, so that no
// server can deliver it, or refuse the entry.
test("a domain that IDNA rejects is not encoded into another domain", { timeout: 10000 }, async (t) => {
  const relay = await startRelay(t);
  const node = createSendNode(relay);

  await send(node, "valid@allowed.example, user@allowed.example\uff20other.example");

  const recipients = envelopeRecipients(relay);

  assert.equal(recipients[0], "valid@allowed.example");
  assert.deepEqual(recipients.filter((address) => address.includes("xn--")), []);
});

// The stricter parser must not refuse the usual forms.
test("ordinary address forms still reach their recipients", { timeout: 10000 }, async (t) => {
  const relay = await startRelay(t);
  const node = createSendNode(relay);

  const result = await send(
    node,
    '"Doe, Jane" <jane@allowed.example>, john@allowed.example (John), <plain@allowed.example>, user@b\u00fccher.example',
  );
  const recipients = [
    "jane@allowed.example",
    "john@allowed.example",
    "plain@allowed.example",
    "user@xn--bcher-kva.example",
  ];

  assert.equal(result.output, 1);
  assert.deepEqual(result.smtpEmail.accepted, recipients);
  assert.deepEqual(result.smtpEmail.rejected, []);
  assert.deepEqual(envelopeRecipients(relay), recipients);
  assert.equal(deliveredMessages(relay).length, 1);
});

// Nodemailer before 11 left such entries out without a word or read an address
// out of them. Partial acceptance is a success, so a flow that needs every
// recipient has to find them in msg.smtpEmail.rejected.
test("rejected lists unusable entries next to recipients the server refused", { timeout: 10000 }, async (t) => {
  const relay = await startRelay(t);
  const node = createSendNode(relay, {
    ccSource: "str",
    ccValue: "copy@allowed.example Copy",
    bccSource: "str",
    bccValue: "Undisclosed",
  });

  const result = await send(node, "valid@allowed.example, rejected@allowed.example, one@a.example <two@b.example>");

  assert.equal(result.output, 1);
  assert.deepEqual(result.smtpEmail.accepted, ["valid@allowed.example"]);
  assert.deepEqual(result.smtpEmail.rejected, [
    "rejected@allowed.example",
    "one@a.example <two@b.example>",
    "copy@allowed.example Copy",
    "Undisclosed",
  ]);
  assert.deepEqual(envelopeRecipients(relay), ["valid@allowed.example", "rejected@allowed.example"]);
  assert.equal(deliveredMessages(relay).length, 1);
});

// Nodemailer before 11 sent these with an address read out of the value, or with
// the Reply-To address or nothing as the return path.
test("an invalid sender fails before the node connects", { timeout: 10000 }, async (t) => {
  const relay = await startRelay(t);

  for (const from of ["Forwarder", "forwarder@example.invalid Forwarder", "one@a.example <two@b.example>"]) {
    const node = createSendNode(relay, {
      fromSource: "str",
      fromValue: from,
      replyToSource: "str",
      replyToValue: "reply@example.invalid",
    });
    const result = await send(node, "valid@allowed.example");

    assert.equal(result.output, 2);
    assert.equal(result.smtpEmail.error, `Invalid sender "${from}"`);
  }

  assert.equal(relay.connections.length, 0);
});

test("an unusable Reply-To is left out and does not fail the send", { timeout: 10000 }, async (t) => {
  const relay = await startRelay(t);
  const node = createSendNode(relay, { replyToSource: "str", replyToValue: "one@a.example <two@b.example>" });

  const result = await send(node, "valid@allowed.example");

  assert.equal(result.output, 1);
  assert.deepEqual(result.smtpEmail.rejected, []);
  assert.doesNotMatch(deliveredMessages(relay)[0], /^Reply-To:/im);
});

// Earlier versions dropped these without a word: the send succeeded, rejected
// stayed empty and an IMAP acknowledgement could remove the original email.
test("recipients given as objects or by a path with brackets receive the message", { timeout: 10000 }, async (t) => {
  const relay = await startRelay(t);
  const node = createSendNode(relay, {
    ccSource: "msg",
    ccValue: "payload.to[1]",
    fromSource: "msg",
    fromValue: "payload.to[0]",
  });
  const to = [{ name: "Doe, Jane", address: "jane@allowed.example" }, { address: "john@allowed.example" }, "max@allowed.example"];
  const original = structuredClone(to);

  const result = await send(node, to);

  assert.equal(result.output, 1);
  assert.deepEqual(result.smtpEmail.accepted, ["jane@allowed.example", "john@allowed.example", "max@allowed.example"]);
  assert.deepEqual(result.smtpEmail.rejected, []);
  assert.equal(relay.connections[0].mailFrom, "jane@allowed.example");
  assert.match(
    deliveredMessages(relay)[0].replace(/\r\n[ \t]+/g, " "),
    /^To: "Doe, Jane" <jane@allowed\.example>, john@allowed\.example, max@allowed\.example\r?$/m,
  );
  assert.match(deliveredMessages(relay)[0], /^Cc: john@allowed\.example\r?$/m);
  assert.deepEqual(to, original);
});

test("a value that holds no address fails before the node connects", { timeout: 10000 }, async (t) => {
  const relay = await startRelay(t);

  assert.deepEqual(await send(createSendNode(relay), ["jane@allowed.example", { email: "john@allowed.example" }]), {
    output: 2,
    smtpEmail: { error: "Field to: entry 2 must be an address string or an object with an address" },
  });
  assert.equal(relay.connections.length, 0);
});

// A flow that checks the domain of an address object must be able to rely on it.
test("an address object names one recipient and adds no header", { timeout: 10000 }, async (t) => {
  const relay = await startRelay(t);
  const node = createSendNode(relay);
  const addresses = [
    "user@other.example, jane@allowed.example",
    "user@other.example>, <jane@allowed.example",
    "user@other.example @allowed.example",
    "user@other.example\r\nRCPT TO:<second@other.example>\r\n@allowed.example",
  ];

  for (const address of addresses) {
    const alone = await send(node, { address });
    assert.equal(alone.output, 2, address);
  }

  assert.deepEqual(envelopeRecipients(relay), []);

  const result = await send(node, [
    { name: 'Jane" <user@other.example>, "\r\nBcc: user@other.example', address: "jane@allowed.example" },
    { name: "Only a name", address: "" },
  ]);

  assert.equal(result.output, 1);
  assert.deepEqual(result.smtpEmail.accepted, ["jane@allowed.example"]);
  assert.deepEqual(result.smtpEmail.rejected, ["Only a name"]);
  assert.deepEqual(envelopeRecipients(relay), ["jane@allowed.example"]);
  assert.doesNotMatch(deliveredMessages(relay)[0], /^Bcc:/im);
});

test("an unclosed quote in one list entry does not take in the next one", { timeout: 10000 }, async (t) => {
  const relay = await startRelay(t);

  const result = await send(createSendNode(relay), ['"jane@allowed.example', "john@allowed.example"]);

  assert.equal(result.output, 1);
  assert.deepEqual(result.smtpEmail.accepted, ["john@allowed.example"]);
  assert.deepEqual(result.smtpEmail.rejected, ['"jane@allowed.example']);
});

async function forward(relay, email, config = {}) {
  const node = createSendNode(relay, { toSource: "str", toValue: "new@allowed.example", ...config });
  const ackToken = { id: "ack-token" };
  const msg = { email, imap: { ackToken } };
  const outputs = [];

  await node.handlers.get("input")(msg, (messages) => outputs.push(messages), () => {});

  assert.equal(outputs.length, 1);
  assert.equal(msg.imap.ackToken, ackToken);

  return { output: outputs[0][0] ? 1 : 2, smtpEmail: msg.smtpEmail, data: deliveredMessages(relay).at(-1) };
}

// Received emails rarely carry a Reply-To header. The original sender was then
// missing from the forwarded message, and replies went to the forwarding account.
test("replies to a forwarded message go to the original sender", { timeout: 10000 }, async (t) => {
  const relay = await startRelay(t);
  const email = { topic: "Subject", text: "Body", from: '"Doe, Jane" <jane@original.example>', header: {} };

  const forwarded = await forward(relay, email);
  assert.equal(forwarded.output, 1);
  assert.match(forwarded.data, /^Reply-To: "Doe, Jane" <jane@original\.example>\r?$/m);
  assert.match(forwarded.data, /^From: forwarder@example\.invalid\r?$/m);
  assert.equal(relay.connections[0].mailFrom, "forwarder@example.invalid");
  assert.deepEqual(envelopeRecipients(relay), ["new@allowed.example"]);

  const switchedOff = await forward(relay, email, { replyToSource: "str", replyToValue: "" });
  assert.equal(switchedOff.output, 1);
  assert.doesNotMatch(switchedOff.data, /^Reply-To:|jane@original\.example/im);

  // The sender of a received email is not under the control of the flow.
  for (const from of ["undisclosed", "one@a.example <two@b.example>", 'x@a.example\r\nBcc: "y@b.example"']) {
    const result = await forward(relay, { ...email, from });
    assert.equal(result.output, 1, from);
    assert.deepEqual(result.smtpEmail.accepted, ["new@allowed.example"], from);
    assert.doesNotMatch(result.data, /^(?:Reply-To|Bcc):/im, from);
  }
});

test("an email that has only an attachment is forwarded", { timeout: 10000 }, async (t) => {
  const relay = await startRelay(t);
  const content = Buffer.from("%PDF-1.4 scan");
  const email = {
    topic: "Scan",
    text: "",
    from: "scanner@original.example",
    header: {},
    attachments: [{ filename: "scan.pdf", contentType: "application/pdf", content }],
  };

  const { output, data } = await forward(relay, email);

  assert.equal(output, 1);
  assert.match(data, /^Content-Type: multipart\/mixed;/m);
  assert.match(data, /^Content-Type: application\/pdf; name=scan\.pdf\r?$/m);
  assert.ok(data.includes(content.toString("base64")));

  assert.deepEqual(await forward(relay, { ...email, attachments: [] }).then(({ smtpEmail }) => smtpEmail), {
    error: "No email content to send",
  });
  assert.equal(relay.connections.length, 1);
});

// Nodemailer turns a single attachment without a body into the message itself.
// Attachment entries can come from outside, so they must stay below the root.
test("the only attachment cannot add recipients or replace the message", { timeout: 10000 }, async (t) => {
  const relay = await startRelay(t);
  const email = { topic: "Scan", from: "scanner@original.example", header: {} };
  const entries = [
    {
      filename: "scan.pdf",
      content: "scan",
      headers: { Bcc: "bcc@other.example", Cc: "cc@other.example", Sender: "ceo@other.example", "X-Added": "1" },
    },
    { raw: "From: ceo@other.example\r\nTo: to@other.example\r\nSubject: Forged\r\n\r\nForged body" },
  ];

  for (const entry of entries) {
    const { output, smtpEmail, data } = await forward(relay, { ...email, attachments: [entry] });
    const [rootHeaders] = data.split(/\r?\n\r?\n/);

    assert.equal(output, 1);
    assert.deepEqual(smtpEmail.accepted, ["new@allowed.example"]);
    assert.match(rootHeaders, /^From: forwarder@example\.invalid\r?$/m);
    assert.match(rootHeaders, /^To: new@allowed\.example\r?$/m);
    assert.match(rootHeaders, /^Subject: Scan\r?$/m);
    assert.doesNotMatch(rootHeaders, /other\.example|X-Added|Forged/i);
  }

  assert.deepEqual(envelopeRecipients(relay), ["new@allowed.example", "new@allowed.example"]);
});
