"use strict";

const assert = require("node:assert/strict");
const net = require("node:net");
const test = require("node:test");

const registerSmtpEmailSendNode = require("../nodes/smtp-email-send");
const { startSmtpFixture } = require("../scripts/practice-test/fixtures");

// These tests use the real Nodemailer against an in-process relay bound to the
// loopback interface. Nothing leaves the machine and no account is involved.

function createSendNodes(account, count, runtimeOptions = {}) {
  let SendNode;
  const RED = {
    nodes: {
      createNode(node) {
        node.handlers = new Map();
        node.on = (event, handler) => node.handlers.set(event, handler);
        node.statusTexts = [];
        node.status = (status) => node.statusTexts.push(status.text);
        node.warnings = [];
        node.warn = (text) => node.warnings.push(text);
        node.send = () => {};
      },
      getNode: () => account,
      registerType(type, constructor) {
        SendNode = constructor;
      },
    },
  };

  registerSmtpEmailSendNode(RED, { verifyAccount: async () => "connected", ...runtimeOptions });

  return Array.from({ length: count }, () => new SendNode({
    account: "smtp-account-1",
    toSource: "str",
    toValue: "recipient@example.invalid",
  }));
}

async function startRelay(t, options) {
  const relay = await startSmtpFixture({ mode: "noauth" });

  relay.dataDelayMs = options.dataDelayMs;
  t.after(() => relay.close());

  return { relay, account: { host: "127.0.0.1", port: relay.port, from: "sender@example.invalid" } };
}

function send(node, topic) {
  const msg = { email: { topic, text: "Body" }, imap: { ackToken: `ack-${topic}` } };
  const outputs = [];

  return node.handlers.get("input")(msg, (messages) => outputs.push(messages), () => {})
    .then(() => {
      assert.equal(outputs.length, 1);
      assert.equal(msg.imap.ackToken, `ack-${topic}`);
      return { output: outputs[0][0] ? 1 : 2, error: msg.smtpEmail.error };
    });
}

const close = (node) => new Promise((resolve) => node.handlers.get("close")(false, resolve));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const delivered = (relay) => relay.connections.flatMap((connection) => connection.messages).length;

// Resolves once the relay holds as many unconfirmed messages as it ever should.
async function waitUntilBusy(relay) {
  for (let attempt = 0; relay.maxPendingConfirmations < 3; attempt += 1) {
    assert.ok(attempt < 1000, "the relay received too few messages");
    await sleep(5);
  }
}

test("a burst of messages opens only a few connections and is sent completely", { timeout: 20000 }, async (t) => {
  const { relay, account } = await startRelay(t, { dataDelayMs: 30 });
  const [first, second] = createSendNodes(account, 2);

  // Two nodes with the same account share its connections.
  const results = await Promise.all(Array.from({ length: 24 }, (_, index) => send(index % 2 ? first : second, `m${index}`)));

  assert.ok(results.every(({ output }) => output === 1), JSON.stringify(results));
  assert.equal(delivered(relay), 24);
  // Messages wait for a confirmation at the same time, never more than three.
  assert.equal(relay.maxPendingConfirmations, 3);
  assert.equal(first.statusTexts.at(-1), "sent 12");
  assert.equal(second.statusTexts.at(-1), "sent 12");
});

test("closing a node waits for its running and waiting messages", { timeout: 20000 }, async (t) => {
  const { relay, account } = await startRelay(t, { dataDelayMs: 100 });
  const [node] = createSendNodes(account, 1);
  const sends = Array.from({ length: 5 }, (_, index) => send(node, `m${index}`));

  await waitUntilBusy(relay);
  const statusTexts = [...node.statusTexts];
  await close(node);

  assert.equal(delivered(relay), 5);
  assert.ok((await Promise.all(sends)).every(({ output }) => output === 1));
  // The next instance has the same id. Nothing may overwrite its status.
  assert.deepEqual(node.statusTexts, statusTexts);
  assert.deepEqual(node.warnings, []);
});

test("closing a node gives up on waiting messages after a while and reports them", { timeout: 20000 }, async (t) => {
  const { relay, account } = await startRelay(t, { dataDelayMs: 400 });
  const [node, other] = createSendNodes(account, 2, { closeWaitMs: 50 });
  const sends = Array.from({ length: 5 }, (_, index) => send(node, `m${index}`));
  const otherSend = send(other, "other");

  await waitUntilBusy(relay);
  await close(node);
  assert.deepEqual(node.warnings, ["Waiting emails not sent because the node was stopped: 2"]);

  const results = await Promise.all(sends);

  // Messages that are on their way cannot be taken back and keep their result.
  assert.deepEqual(results.map(({ output }) => output), [1, 1, 1, 2, 2]);
  assert.equal(results[4].error, "The node was stopped before the message was sent");
  // Another node with the same account is not affected.
  assert.equal((await otherSend).output, 1);
  assert.equal(delivered(relay), 4);
  assert.deepEqual(node.warnings, ["Waiting emails not sent because the node was stopped: 2"]);
});

test("a send that fails after its node was closed is logged without its error", { timeout: 20000 }, async (t) => {
  const { relay, account } = await startRelay(t, { dataDelayMs: 0 });
  const [node] = createSendNodes(account, 1);
  relay.rejectData = "554 5.7.1 <recipient@example.invalid> refused by host.example.invalid";

  const sending = send(node, "refused");
  await close(node);
  const result = await sending;

  assert.equal(result.output, 2);
  assert.match(result.error, /refused by/);
  assert.deepEqual(node.warnings, ["An email failed while the node was being stopped"]);
});

test("an unreachable localhost is reported with a reason", { timeout: 20000 }, async () => {
  const server = net.createServer();
  const port = await new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
  await new Promise((resolve) => server.close(resolve));
  const [node] = createSendNodes({ host: "localhost", port, from: "sender@example.invalid" }, 1);

  const { output, error } = await send(node, "unreachable");

  assert.equal(output, 2);
  assert.match(error, /ECONNREFUSED/);
  assert.doesNotMatch(error, /localhost/);
});
