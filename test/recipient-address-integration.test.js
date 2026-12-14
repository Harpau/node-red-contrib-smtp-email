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

function createSendNode(relay) {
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

  return new SendNode({ account: "smtp-account-1", toSource: "msg", toValue: "payload.to" });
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

// Nodemailer up to 10.6.6 read the text after the mailbox as a display name and
// delivered to the first domain, while a check of the last "@" or of the end of
// the address reads the second one (GHSA-2rr7-3r8j-j22f).
test("a second domain after the mailbox names no recipient", { timeout: 10000 }, async (t) => {
  const relay = await startRelay(t);
  const node = createSendNode(relay);

  const alone = await send(node, "user@other.example @allowed.example");

  assert.equal(alone.output, 2);
  assert.equal(alone.smtpEmail.error, "No recipients defined");
  assert.deepEqual(envelopeRecipients(relay), []);
  assert.deepEqual(deliveredMessages(relay), []);

  // Next to a valid entry only the valid one receives the message.
  const mixed = await send(node, "user@other.example @allowed.example, second@allowed.example");

  assert.equal(mixed.output, 1);
  assert.deepEqual(mixed.smtpEmail.accepted, ["second@allowed.example"]);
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
