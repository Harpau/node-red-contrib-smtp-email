"use strict";

// In-process SMTP and HTTP fixtures for the Node-RED practice test. They listen
// on 127.0.0.1 only, never deliver anything and use placeholder values only.

const http = require("node:http");
const net = require("node:net");
const tls = require("node:tls");

// Placeholder login used only by these fixtures.
const FIXTURE_USER = "practice-user@example.invalid";
const FIXTURE_PASS = "practice-placeholder-password";

// What the attachment scenarios try to get out of the host: the content of a
// file in the work directory and the answer of the HTTP fixture.
const HOST_FILE_BODY = "practice-host-file-body";
const URL_BODY = "practice-url-body";

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve(server.address().port);
    });
  });
}

function closeServer(server, sockets) {
  return new Promise((resolve) => {
    server.close(() => resolve());
    for (const socket of sockets) {
      socket.destroy();
    }
  });
}

// mode "auth": requires AUTH PLAIN before MAIL. Login succeeds only over TLS.
// mode "noauth": advertises no AUTH and relays without login.
// Both reject every recipient whose address starts with "rejected".
// cramReply: offers AUTH CRAM-MD5 only and answers it with this raw line.
// The returned object can be changed during a run: dataDelayMs holds back the
// confirmation of a message, rejectData answers messages with this line instead.
async function startSmtpFixture({ mode, certificate, implicitTls = false, cramReply }) {
  const connections = [];
  const sockets = new Set();
  const secureContext = certificate && tls.createSecureContext(certificate);
  const fixture = { dataDelayMs: 0, rejectData: null, pendingConfirmations: 0, maxPendingConfirmations: 0 };

  function onConnection(connection) {
    let socket = connection;
    const record = {
      index: connections.length,
      openedAt: Date.now(),
      verbs: [],
      authAttempts: 0,
      authenticated: false,
      tls: Boolean(connection.encrypted),
      mailFrom: null,
      rcptAccepted: [],
      rcptRejected: [],
      messages: [],
      confirmed: 0,
      sawBinary: false,
    };
    connections.push(record);
    connection.on("close", () => {
      record.closedAt = Date.now();
    });
    socket.on("error", () => {});
    socket.write("220 fixture.example.invalid ESMTP practice fixture\r\n");

    function confirm() {
      fixture.pendingConfirmations -= 1;
      if (!socket.destroyed) {
        record.confirmed += 1;
        socket.write("250 2.0.0 accepted by practice fixture\r\n");
      }
    }

    let pending = "";
    let inData = false;

    function onData(chunk) {
      // A TLS ClientHello against this plaintext fixture is binary data.
      if (chunk.length > 0 && chunk[0] === 0x16 && record.verbs.length === 0) {
        record.sawBinary = true;
      }
      pending += chunk.toString("latin1");

      for (;;) {
        if (inData) {
          const end = pending.indexOf("\r\n.\r\n");
          if (end === -1) {
            return;
          }
          const message = Buffer.from(pending.slice(0, end), "latin1").toString("utf8");
          pending = pending.slice(end + 5);
          inData = false;
          if (fixture.rejectData) {
            socket.write(`${fixture.rejectData}\r\n`);
            continue;
          }
          record.messages.push(message);
          fixture.pendingConfirmations += 1;
          fixture.maxPendingConfirmations = Math.max(fixture.maxPendingConfirmations, fixture.pendingConfirmations);
          if (fixture.dataDelayMs > 0) {
            setTimeout(confirm, fixture.dataDelayMs);
          } else {
            confirm();
          }
          continue;
        }

        const boundary = pending.indexOf("\r\n");
        if (boundary === -1) {
          return;
        }
        const line = pending.slice(0, boundary);
        pending = pending.slice(boundary + 2);
        const verb = line.split(/[ :]/)[0].toUpperCase();
        // Only the verb is recorded: EHLO carries the local host name.
        record.verbs.push(verb);

        if (verb === "EHLO" || verb === "HELO") {
          if (secureContext && !record.tls) {
            socket.write("250-fixture.example.invalid\r\n250 STARTTLS\r\n");
          } else {
            socket.write(mode === "auth"
              ? `250-fixture.example.invalid\r\n250 AUTH ${cramReply ? "CRAM-MD5" : "PLAIN"}\r\n`
              : "250 fixture.example.invalid\r\n");
          }
        } else if (verb === "STARTTLS" && secureContext && !record.tls) {
          connection.removeListener("data", onData);
          pending = "";
          connection.write("220 2.0.0 Begin TLS negotiation\r\n");
          socket = new tls.TLSSocket(connection, { isServer: true, secureContext });
          socket.on("error", () => {});
          socket.once("secure", () => { record.tls = true; });
          socket.on("data", onData);
          return;
        } else if (verb === "AUTH") {
          record.authAttempts += 1;
          const [, method, value] = line.split(" ");
          if (cramReply && method === "CRAM-MD5") {
            socket.write(cramReply);
            continue;
          }
          const expected = `\0${FIXTURE_USER}\0${FIXTURE_PASS}`;
          const actual = Buffer.from(value || "", "base64").toString("utf8");
          if (mode === "auth" && record.tls && method === "PLAIN" && actual === expected) {
            record.authenticated = true;
            socket.write("235 2.7.0 Authentication successful\r\n");
          } else {
            socket.write("535 5.7.8 Authentication failed\r\n");
          }
        } else if (verb === "MAIL") {
          if (mode === "auth" && !record.authenticated) {
            socket.write("530 5.7.0 Authentication required\r\n");
          } else {
            record.mailFrom = (/<([^>]*)>/.exec(line) || [])[1] || line;
            socket.write("250 2.1.0 sender ok\r\n");
          }
        } else if (verb === "RCPT") {
          const address = (/<([^>]*)>/.exec(line) || [])[1] || line;
          if (/^rejected/i.test(address)) {
            record.rcptRejected.push(address);
            socket.write("550 5.1.1 recipient rejected by practice fixture\r\n");
          } else {
            record.rcptAccepted.push(address);
            socket.write("250 2.1.5 recipient ok\r\n");
          }
        } else if (verb === "DATA") {
          if (record.rcptAccepted.length === 0) {
            socket.write("503 5.5.1 no valid recipients\r\n");
          } else {
            inData = true;
            socket.write("354 end data with <CR><LF>.<CR><LF>\r\n");
          }
        } else if (verb === "RSET" || verb === "NOOP") {
          socket.write("250 2.0.0 ok\r\n");
        } else if (verb === "QUIT") {
          socket.end("221 2.0.0 closing connection\r\n");
        } else {
          socket.write("502 5.5.1 command not implemented\r\n");
        }
      }
    }

    socket.on("data", onData);
  }

  const server = implicitTls ? tls.createServer(certificate, onConnection) : net.createServer(onConnection);
  server.on("connection", (rawSocket) => {
    sockets.add(rawSocket);
    rawSocket.on("close", () => sockets.delete(rawSocket));
  });

  const port = await listen(server);
  return Object.assign(fixture, {
    mode,
    port,
    connections,
    mark() { return connections.length; },
    since(mark) { return connections.slice(mark); },
    close() { return closeServer(server, sockets); },
  });
}

// Accepts connections but never sends the SMTP greeting.
async function startSilentFixture() {
  const connections = [];
  const sockets = new Set();
  const server = net.createServer((socket) => {
    connections.push({ openedAt: Date.now() });
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => {});
  });
  const port = await listen(server);
  return {
    mode: "silent",
    port,
    connections,
    mark() { return connections.length; },
    since(mark) { return connections.slice(mark); },
    close() { return closeServer(server, sockets); },
  };
}

// Stands in for an address that only the Node-RED host can reach. An
// attachment may make the host request it only if the send node allows URLs.
async function startHttpFixture() {
  const requests = [];
  const sockets = new Set();
  const server = http.createServer((request, response) => {
    requests.push({ method: request.method, url: request.url, probe: request.headers["x-probe"] });
    response.writeHead(200, { "content-type": "text/plain" });
    response.end(URL_BODY);
  });
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });
  const port = await listen(server);
  return {
    mode: "http",
    port,
    url: `http://127.0.0.1:${port}`,
    requests,
    mark() { return requests.length; },
    since(mark) { return requests.slice(mark); },
    close() { return closeServer(server, sockets); },
  };
}

module.exports = {
  FIXTURE_USER,
  FIXTURE_PASS,
  HOST_FILE_BODY,
  URL_BODY,
  startHttpFixture,
  startSilentFixture,
  startSmtpFixture,
};
