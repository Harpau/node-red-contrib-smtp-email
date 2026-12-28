"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { createSmtpTransport } = require("../lib/smtp-transport");
const registerSmtpEmailSendNode = require("../nodes/smtp-email-send");
const { createTestCertificate } = require("../scripts/practice-test/tls-material");

// These tests use the real Nodemailer against in-process fixtures bound to the
// loopback interface. Nothing leaves the machine and no account is involved.
const FILE_BODY = "placeholder-file-body";
const URL_BODY = "placeholder-url-body";
const FILE_REFUSED = "Attachment 1: file paths are not enabled for this node";
const URL_REFUSED = "Attachment 1: URLs are not enabled for this node";

function closeServer(server, sockets) {
  for (const socket of sockets) {
    socket.destroy();
  }

  return new Promise((resolve) => {
    server.close(() => resolve());
  });
}

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve(server.address().port);
    });
  });
}

// Accepts every message and keeps what arrived after DATA.
async function startSmtpSink(t) {
  const sockets = new Set();
  const sink = { connections: 0, messages: [] };
  const server = net.createServer((socket) => {
    sink.connections += 1;
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => {});
    socket.setEncoding("latin1");
    socket.write("220 smtp.example.invalid SMTP attachment fixture\r\n");
    let pending = "";
    let readingData = false;

    socket.on("data", (chunk) => {
      pending += chunk;

      for (;;) {
        const boundary = pending.indexOf(readingData ? "\r\n.\r\n" : "\r\n");
        if (boundary === -1) {
          return;
        }

        const line = pending.slice(0, boundary);
        pending = pending.slice(boundary + (readingData ? 5 : 2));

        if (readingData) {
          readingData = false;
          sink.messages.push(line);
          socket.write("250 2.0.0 Accepted by fixture\r\n");
          continue;
        }

        switch (line.split(" ")[0].toUpperCase()) {
          case "EHLO":
          case "HELO":
            socket.write("250 smtp.example.invalid\r\n");
            break;
          case "MAIL":
          case "RCPT":
            socket.write("250 2.1.0 Ok\r\n");
            break;
          case "DATA":
            readingData = true;
            socket.write("354 End data with <CR><LF>.<CR><LF>\r\n");
            break;
          case "QUIT":
            socket.end("221 2.0.0 Closing connection\r\n");
            break;
          default:
            socket.write("502 5.5.1 Command not implemented\r\n");
        }
      }
    });
  });

  t.after(() => closeServer(server, sockets));
  sink.port = await listen(server);

  return sink;
}

// Stands in for an internal service that only the Node-RED host can reach.
// With redirectTo it answers every request with a redirect to that URL.
async function startHttpFixture(t, { redirectTo, certificate } = {}) {
  const sockets = new Set();
  const web = { requests: [] };
  const server = (certificate ? https : http).createServer({ ...certificate }, (request, response) => {
    web.requests.push({ url: request.url, probe: request.headers["x-probe"] });

    if (redirectTo) {
      response.writeHead(302, { location: redirectTo });
      response.end();
      return;
    }

    response.writeHead(200, { "content-type": "text/plain" });
    response.end(URL_BODY);
  });

  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });
  t.after(() => closeServer(server, sockets));
  web.url = `${certificate ? "https" : "http"}://127.0.0.1:${await listen(server)}`;

  return web;
}

function createHostFile(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "smtp-email-attachment-"));
  const file = path.join(directory, "host-file.txt");

  fs.writeFileSync(file, FILE_BODY);
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));

  return file;
}

async function startFixtures(t) {
  const sink = await startSmtpSink(t);
  const web = await startHttpFixture(t);
  const file = createHostFile(t);
  const account = { host: "127.0.0.1", port: sink.port, secure: false, from: "forwarder@example.invalid" };

  return { sink, web, file, account };
}

function createSendNode(account, config = {}) {
  let SendNode;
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

  return new SendNode({ account: "smtp-account-1", toSource: "str", toValue: "recipient@example.invalid", ...config });
}

async function send(node, attachments) {
  const ackToken = { id: "ack-token" };
  const msg = { email: { topic: "Subject", text: "Body", attachments }, imap: { ackToken } };
  const outputs = [];

  await node.handlers.get("input")(msg, (messages) => outputs.push(messages), () => {});

  assert.equal(outputs.length, 1);
  assert.equal(msg.imap.ackToken, ackToken);

  return { output: outputs[0][0] ? 1 : 2, error: msg.smtpEmail.error };
}

function carries(sink, body) {
  const delivered = sink.messages.join("\n");

  return delivered.includes(Buffer.from(body).toString("base64")) || delivered.includes(body);
}

test("a node with default settings sends inline attachments from a received email", { timeout: 10000 }, async (t) => {
  const { sink, web, account } = await startFixtures(t);
  const received = {
    type: "attachment",
    content: Buffer.from("inline-attachment-body"),
    contentType: "text/plain",
    partId: "2",
    release: null,
    contentDisposition: "attachment",
    filename: "note.txt",
    headers: new Map([["content-type", { value: "text/plain", params: { name: "note.txt" } }]]),
    checksum: "0123456789abcdef0123456789abcdef",
    size: 22,
  };

  const result = await send(createSendNode(account), [received, { path: "data:text/plain;base64,ZGF0YS11cmktYm9keQ==" }]);

  assert.deepEqual(result, { output: 1, error: undefined });
  assert.equal(sink.messages.length, 1);
  assert.equal(carries(sink, "inline-attachment-body"), true);
  assert.equal(carries(sink, "data-uri-body"), true);
  assert.match(sink.messages[0], /filename="?note\.txt"?/);
  assert.deepEqual(web.requests, []);
});

test("a node with default settings refuses files and URLs before it connects", { timeout: 10000 }, async (t) => {
  const { sink, web, file, account } = await startFixtures(t);
  const node = createSendNode(account);
  const nested = "content must be a string, a Buffer or a readable stream";
  const cases = [
    [{ path: file }, FILE_REFUSED],
    [{ href: `${web.url}/internal` }, URL_REFUSED],
    [{ path: `${web.url}/internal` }, URL_REFUSED],
    [{ filename: "a.txt", content: { path: file } }, `Attachment 1: ${nested}`],
    [{ filename: "a.txt", content: { href: `${web.url}/internal` } }, `Attachment 1: ${nested}`],
    [{ raw: { path: file } }, "Attachment 1: raw must be a string, a Buffer or a readable stream"],
  ];

  for (const [attachment, error] of cases) {
    assert.deepEqual(await send(node, [attachment]), { output: 2, error });
  }

  assert.equal(sink.connections, 0);
  assert.deepEqual(sink.messages, []);
  assert.deepEqual(web.requests, []);
});

// Earlier versions sent an empty file and reported success, after which an IMAP
// acknowledgement could remove the original email.
test("an attachment without content fails before the node connects", { timeout: 10000 }, async (t) => {
  const { sink, account } = await startFixtures(t);
  const node = createSendNode(account);
  const cases = [
    [{ filename: "report.pdf" }, "Attachment 1: content is missing"],
    [{ filename: "report.pdf", content: null }, "Attachment 1: content is missing"],
    [{ filename: "report.pdf", path: "data:application/pdf;base64" }, "Attachment 1: data URI contains no data"],
  ];

  for (const [attachment, error] of cases) {
    assert.deepEqual(await send(node, [attachment]), { output: 2, error });
  }

  assert.equal(sink.connections, 0);

  // A file that is empty itself still goes out.
  assert.deepEqual(await send(node, [{ filename: "empty.txt", content: Buffer.alloc(0) }]), { output: 1, error: undefined });
  assert.match(sink.messages[0], /filename="?empty\.txt"?/);
});

test("Nodemailer refuses files and URLs on a transport that is not opened", { timeout: 10000 }, async (t) => {
  const { sink, web, file, account } = await startFixtures(t);
  // Entries are handed to Nodemailer unchecked here: its own switches must hold.
  const fileRefused = /^File access rejected/;
  const urlRefused = /^Url access rejected/;
  const cases = [
    [{ path: file }, fileRefused],
    [{ filename: "a.txt", content: { path: file } }, fileRefused],
    [{ raw: { path: file } }, fileRefused],
    [{ href: `${web.url}/internal` }, urlRefused],
    [{ path: `${web.url}/internal` }, urlRefused],
    [{ filename: "a.txt", content: { href: `${web.url}/internal` } }, urlRefused],
  ];

  for (const [attachment, message] of cases) {
    const transport = createSmtpTransport({ account });

    await assert.rejects(
      transport.sendMail({
        from: "forwarder@example.invalid",
        to: "recipient@example.invalid",
        text: "Body",
        attachments: [attachment],
        // A message cannot switch the transport setting back off.
        disableFileAccess: false,
        disableUrlAccess: false,
      }),
      { message },
    );
    transport.close();
  }

  assert.deepEqual(sink.messages, []);
  assert.deepEqual(web.requests, []);
  assert.equal(carries(sink, FILE_BODY), false);
});

test("a node that allows files attaches a file but still fetches no URL", { timeout: 10000 }, async (t) => {
  const { sink, web, file, account } = await startFixtures(t);
  const node = createSendNode(account, { allowFileAccess: true });

  assert.deepEqual(await send(node, [{ path: file }]), { output: 1, error: undefined });
  assert.equal(sink.messages.length, 1);
  assert.equal(carries(sink, FILE_BODY), true);

  assert.deepEqual(await send(node, [{ href: `${web.url}/internal` }]), { output: 2, error: URL_REFUSED });
  assert.equal(sink.messages.length, 1);
  assert.deepEqual(web.requests, []);
});

test("a node that allows URLs fetches a URL but still reads no file", { timeout: 10000 }, async (t) => {
  const { sink, web, file, account } = await startFixtures(t);
  const node = createSendNode(account, { allowUrlAccess: true });
  const attachment = { href: `${web.url}/report`, httpHeaders: { "x-probe": "from-attachment" } };

  assert.deepEqual(await send(node, [attachment]), { output: 1, error: undefined });
  assert.deepEqual(web.requests, [{ url: "/report", probe: "from-attachment" }]);
  assert.equal(carries(sink, URL_BODY), true);

  assert.deepEqual(await send(node, [{ path: file }]), { output: 2, error: FILE_REFUSED });
  assert.equal(sink.messages.length, 1);
  assert.equal(carries(sink, FILE_BODY), false);
});

// Nodemailer up to 10.6.4 passed every header except Authorization, Cookie and
// Proxy-Authorization on to the target of a redirect (GHSA-qmf5-h269-h7pm).
// Another port on the loopback interface is another origin.
test("a URL attachment keeps its request headers from the origin it is redirected to", { timeout: 10000 }, async (t) => {
  const { sink, web, account } = await startFixtures(t);
  const entry = await startHttpFixture(t, { redirectTo: `${web.url}/moved` });
  const node = createSendNode(account, { allowUrlAccess: true });
  const attachment = { href: `${entry.url}/report`, httpHeaders: { "x-probe": "from-attachment" } };

  assert.deepEqual(await send(node, [attachment]), { output: 1, error: undefined });
  assert.deepEqual(entry.requests, [{ url: "/report", probe: "from-attachment" }]);
  assert.deepEqual(web.requests, [{ url: "/moved", probe: undefined }]);
  assert.equal(carries(sink, URL_BODY), true);
});

// Nodemailer up to 11.0.2 followed such a redirect, so anyone on the network path
// could replace the attachment.
test("a URL attachment is not fetched over http after a redirect from https", { timeout: 10000 }, async (t) => {
  const { sink, web, account } = await startFixtures(t);
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "smtp-email-https-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const certificate = createTestCertificate(directory);
  const entry = await startHttpFixture(t, { redirectTo: `${web.url}/moved`, certificate });
  const node = createSendNode(account, { allowUrlAccess: true });
  // Trust the fixture certificate for this request only. Validation stays on.
  const request = https.request;
  t.mock.method(https, "request", (options, ...rest) => request({ ...options, ca: certificate.cert }, ...rest));

  const result = await send(node, [{ href: `${entry.url}/report` }]);

  assert.equal(result.output, 2);
  assert.match(result.error, /^Refused a redirect from https to http:/);
  assert.equal(entry.requests.length, 1);
  assert.deepEqual(web.requests, []);
  assert.deepEqual(sink.messages, []);
});

test("attachment values that can end the process inside Nodemailer fail on output 2", { timeout: 10000 }, async (t) => {
  const { sink, file, account } = await startFixtures(t);
  const node = createSendNode(account, { allowFileAccess: true, allowUrlAccess: true });
  const cases = [
    ['{"content":"hi","contentTransferEncoding":{"toString":1}}', "contentTransferEncoding must be a string or false"],
    ['{"content":"hi","headers":{"X-Note":{"value":{"toString":1}}}}', "headers must be an object with string values"],
    ['{"content":"hi","contentDisposition":{"value":{"toString":1}}}', "contentDisposition must be a string"],
    [JSON.stringify({ path: `${file}\0.txt` }), "path must not contain null bytes"],
  ];

  for (const [json, problem] of cases) {
    assert.deepEqual(await send(node, [JSON.parse(json)]), { output: 2, error: `Attachment 1: ${problem}` });
  }

  assert.equal(sink.connections, 0);
});
