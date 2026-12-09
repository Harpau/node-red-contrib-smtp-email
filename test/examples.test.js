"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const nodemailer = require("nodemailer");
const registerSmtpEmailSendNode = require("../nodes/smtp-email-send");

const rootDir = path.resolve(__dirname, "..");
const examplesDir = path.join(rootDir, "examples");
const examplePath = path.join(examplesDir, "imap-forward-to-smtp.json");

function readExample(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function indexById(nodes) {
  return new Map(nodes.map((node) => [node.id, node]));
}

function canReachNodeType(startIds, nodesById, targetType) {
  const visited = new Set();
  const queue = [...startIds];

  while (queue.length > 0) {
    const id = queue.shift();

    if (visited.has(id)) {
      continue;
    }

    visited.add(id);

    const node = nodesById.get(id);

    if (!node) {
      continue;
    }

    if (node.type === targetType) {
      return true;
    }

    for (const wireGroup of node.wires || []) {
      queue.push(...wireGroup);
    }
  }

  return false;
}

test("examples directory contains the IMAP forwarding flow", () => {
  const exampleFiles = fs.readdirSync(examplesDir).filter((file) => file.endsWith(".json"));

  assert.ok(exampleFiles.length > 0);
  assert.ok(exampleFiles.includes("imap-forward-to-smtp.json"));
});

test("IMAP forwarding example wires SMTP success to ack and failure away from ack", () => {
  const flow = readExample(examplePath);
  const nodesById = indexById(flow);
  const smtpSend = nodesById.get("smtp-forward-send");

  assert.ok(Array.isArray(flow));
  assert.equal(nodesById.get("imap-email-in").type, "imap-email in");
  assert.equal(smtpSend.type, "smtp-email send");
  assert.equal(Object.prototype.hasOwnProperty.call(smtpSend, "mode"), false);
  assert.equal(smtpSend.toSource, "str");
  assert.equal(smtpSend.toValue, "recipient@example.invalid");
  assert.equal(smtpSend.ccSource, "str");
  assert.equal(smtpSend.ccValue, "");
  assert.equal(smtpSend.bccSource, "str");
  assert.equal(smtpSend.bccValue, "");
  assert.equal(smtpSend.fromSource, "str");
  assert.equal(smtpSend.fromValue, "");
  assert.equal(smtpSend.replyToSource, "msg");
  assert.equal(smtpSend.replyToValue, "email.header.reply-to");
  assert.equal(smtpSend.subjectSource, "msg");
  assert.equal(smtpSend.subjectValue, "email.topic");
  assert.equal(smtpSend.textSource, "msg");
  assert.equal(smtpSend.textValue, "email.text");
  assert.equal(smtpSend.htmlSource, "msg");
  assert.equal(smtpSend.htmlValue, "email.html");
  assert.equal(smtpSend.attachmentsSource, "msg");
  assert.equal(smtpSend.attachmentsValue, "email.attachments");
  // Forwarded attachments carry their content; the example needs no host access.
  assert.equal(smtpSend.allowFileAccess, false);
  assert.equal(smtpSend.allowUrlAccess, false);
  assert.equal(nodesById.get("imap-email-ack").type, "imap-email ack");

  assert.deepEqual(nodesById.get("imap-email-in").wires, [["smtp-forward-send"], ["imap-fetch-error"], []]);
  assert.deepEqual(smtpSend.wires, [["imap-email-ack"], ["smtp-forward-error"]]);
  assert.equal(canReachNodeType(smtpSend.wires[0], nodesById, "imap-email ack"), true);
  assert.equal(canReachNodeType(smtpSend.wires[1], nodesById, "imap-email ack"), false);
});

test("the example fetches attachments manually and reports each failure without displaying the message", () => {
  const flow = readExample(examplePath);
  const nodes = indexById(flow);
  const inject = nodes.get("fetch-imap-mail");
  assert.equal(inject.type, "inject");
  assert.equal(inject.once, false);
  assert.equal(inject.repeat, "");
  assert.equal(inject.crontab, "");
  assert.deepEqual(inject.wires, [["imap-email-in"]]);

  const input = nodes.get("imap-email-in");
  const ack = nodes.get("imap-email-ack");
  assert.equal(input.account, ack.account);
  assert.equal(input.includeAttachments, true);
  assert.equal(input.expungeDeletedFront, false);
  assert.equal(nodes.get(input.account).tlsRejectUnauthorized, true);
  assert.equal(ack.actionMode, "delete");
  assert.deepEqual(ack.wires[1], ["imap-ack-error"]);

  const smtp = nodes.get(nodes.get("smtp-forward-send").account);
  assert.equal(smtp.port, 587);
  assert.equal(smtp.secure, false);
  assert.equal(smtp.requireTLS, true);
  assert.equal(smtp.rejectUnauthorized, true);

  const positions = new Set();
  for (const node of flow.filter((item) => item.z === inject.z)) {
    assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y), node.id);
    const position = [node.x, node.y].join(",");
    assert.equal(positions.has(position), false, node.id);
    positions.add(position);
  }

  for (const [id, targetType, complete] of [
    ["imap-fetch-error", "jsonata", '"IMAP fetch or parse failed"'],
    ["smtp-forward-error", "msg", "smtpEmail.error"],
    ["imap-ack-error", "msg", "imapAck.ok"],
  ]) {
    const debug = nodes.get(id);
    assert.equal(debug.type, "debug");
    assert.equal(debug.targetType, targetType);
    assert.equal(debug.complete, complete);
    assert.equal(debug.console, false);
    assert.deepEqual(debug.wires, []);
  }
});

test("the example send node includes the original attachment bytes in the outgoing MIME message", async () => {
  const nodes = indexById(readExample(examplePath));
  const config = nodes.get("smtp-forward-send");
  const handlers = new Map();
  let SendNode;
  const RED = {
    nodes: {
      createNode(node) { node.on = (event, handler) => handlers.set(event, handler); },
      getNode(id) { return nodes.get(id); },
      registerType(type, constructor) { SendNode = constructor; },
    },
  };
  const submissions = [];
  registerSmtpEmailSendNode(RED, {
    verifyAccount: async () => "connected",
    transportFactory(options) {
      // Capture the MIME message Nodemailer generates before any network transport.
      const capture = nodemailer.createTransport({ ...options, streamTransport: true, buffer: true });
      return {
        async sendMail(mail) {
          const result = await capture.sendMail(mail);
          submissions.push(result);
          return result;
        },
      };
    },
  });
  new SendNode(config);

  const content = Buffer.from([0x00, 0x80, 0xff, 0x41]);
  const ackToken = { id: "fixture-ack" };
  const msg = {
    email: {
      topic: "Receipt", text: "See attachment",
      attachments: [{ filename: "receipt.bin", contentType: "application/octet-stream", content }],
    },
    imap: { ackToken },
  };
  const outputs = [];
  await handlers.get("input")(msg, (output) => outputs.push(output));
  assert.equal(outputs.length, 1);
  assert.equal(outputs[0][0], msg);
  assert.equal(outputs[0][1], null);
  assert.equal(msg.imap.ackToken, ackToken);
  assert.equal(submissions.length, 1);
  assert.deepEqual(submissions[0].envelope.to, [config.toValue]);
  const part = submissions[0].message.toString("utf8").split("\r\n--").find((section) =>
    /^Content-Disposition: attachment;\s*filename="?receipt\.bin"?/im.test(section));
  assert.ok(part, "the submitted MIME message contains receipt.bin");
  assert.match(part, /^Content-Transfer-Encoding: base64\s*$/im);
  assert.deepEqual(Buffer.from(part.split("\r\n\r\n")[1], "base64"), content);
});

test("IMAP forwarding example uses placeholders and no credentials", () => {
  const flow = readExample(examplePath);
  const serialized = JSON.stringify(flow);
  const forbiddenKeyPattern = /"(password|pass|token|secret|auth|username|user)"\s*:/i;
  const forbiddenValuePattern = /(gmail|outlook|office365|yahoo|icloud|hotmail|localhost|127\.0\.0\.1|192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)/i;

  assert.doesNotMatch(serialized, forbiddenKeyPattern);
  assert.doesNotMatch(serialized, forbiddenValuePattern);
  assert.match(serialized, /imap\.example\.invalid/);
  assert.match(serialized, /smtp\.example\.invalid/);
  assert.match(serialized, /recipient@example\.invalid/);
  assert.match(serialized, /forwarder@example\.invalid/);
});
