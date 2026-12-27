"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const tls = require("node:tls");
const nodemailer = require("nodemailer");

const { createSmtpTransport, verifySmtpAccount } = require("../lib/smtp-transport");
const { FIXTURE_USER, FIXTURE_PASS, startSmtpFixture } = require("../scripts/practice-test/fixtures");
const { createTestCertificate } = require("../scripts/practice-test/tls-material");

let certificate;

// Verify the actual peer certificate without changing trust for other tests.
function trustedTransport(options) {
  return nodemailer.createTransport({ ...options, tls: { ...options.tls, ca: certificate.cert } });
}

test.before(() => {
  // Warm up the system certificate store outside the verification deadline.
  tls.createSecureContext();
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "smtp-email-tls-"));
  test.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  certificate = createTestCertificate(directory);
});

async function start(t, options = {}) {
  const fixture = await startSmtpFixture({ mode: "auth", certificate, ...options });
  t.after(() => fixture.close());
  const account = {
    host: "127.0.0.1",
    port: fixture.port,
    secure: options.implicitTls === true,
    rejectUnauthorized: true,
    credentials: { username: FIXTURE_USER, password: FIXTURE_PASS },
  };

  return { fixture, account };
}

function verify(account, transportFactory = trustedTransport) {
  return verifySmtpAccount({ account, transportFactory, timeoutMs: 4000 });
}

async function send(account, transportFactory = trustedTransport) {
  const transport = createSmtpTransport({ account, transportFactory });
  try {
    return await transport.sendMail({
      from: "sender@example.invalid",
      to: "recipient@example.invalid",
      text: "SMTP fixture message",
    });
  } finally {
    transport.close();
  }
}

function assertNoMessage(connection) {
  assert.equal(connection.verbs.includes("MAIL"), false);
  assert.equal(connection.verbs.includes("RCPT"), false);
  assert.equal(connection.verbs.includes("DATA"), false);
  assert.deepEqual(connection.messages, []);
}

for (const implicitTls of [false, true]) {
  const mode = implicitTls ? "implicit TLS" : "STARTTLS";
  test(`real SMTP authenticates over verified ${mode} for verification and delivery`, { timeout: 10000 }, async (t) => {
    const { account, fixture } = await start(t, { implicitTls });

    assert.equal(await verify(account), "connected");
    assert.equal(fixture.connections.length, 1);
    assertNoMessage(fixture.connections[0]);

    const info = await send(account);
    assert.deepEqual(info.accepted, ["recipient@example.invalid"]);
    assert.equal(fixture.connections.length, 2);
    for (const connection of fixture.connections) {
      assert.equal(connection.tls, true);
      assert.equal(connection.authenticated, true);
      assert.equal(connection.verbs.includes("STARTTLS"), !implicitTls);
      if (!implicitTls) {
        assert.ok(connection.verbs.indexOf("STARTTLS") < connection.verbs.indexOf("AUTH"));
      }
    }
    assert.equal(fixture.connections[1].messages.length, 1);
    assert.match(fixture.connections[1].messages[0], /SMTP fixture message/);
  });
}

// Longest time the event loop needed for one turn while the operation ran.
async function longestBlock(operation) {
  let longest = 0;
  let last = performance.now();
  const measure = () => {
    const now = performance.now();
    longest = Math.max(longest, now - last);
    last = now;
  };
  const timer = setInterval(measure, 5);
  try {
    await operation();
  } finally {
    clearInterval(timer);
    measure();
  }
  return longest;
}

// Nodemailer up to 11.1.0 read this challenge in quadratic time and blocked the
// whole process, with 64,000 spaces for several seconds (GHSA-6jq5-7362-344c).
// The current version needs a few milliseconds, so the limit leaves room for a
// busy machine.
for (const [name, operation] of [
  ["verification", async (account) => assert.equal(await verify(account), "auth failed")],
  ["delivery", (account) => assert.rejects(send(account), { code: "EAUTH" })],
]) {
  test(`a padded CRAM-MD5 challenge does not block the event loop during ${name}`, { timeout: 60000 }, async (t) => {
    const { account, fixture } = await start(t, { cramReply: `334 ${" ".repeat(64000)}\r\r\r\n` });

    const blockedMs = await longestBlock(() => operation(account));

    assert.ok(blockedMs < 1000, `event loop blocked for ${Math.round(blockedMs)} ms`);
    assert.equal(fixture.connections.length, 1);
    assert.equal(fixture.connections[0].tls, true);
    assert.equal(fixture.connections[0].authAttempts, 1);
    assertNoMessage(fixture.connections[0]);
  });
}

test("real SMTP rejects incorrect credentials over TLS", { timeout: 10000 }, async (t) => {
  const { account, fixture } = await start(t);
  account.credentials.password = "incorrect-placeholder-password";

  assert.equal(await verify(account), "auth failed");
  await assert.rejects(send(account), { code: "EAUTH" });
  assert.equal(fixture.connections.length, 2);
  for (const connection of fixture.connections) {
    assert.equal(connection.tls, true);
    assert.equal(connection.authAttempts, 1);
    assertNoMessage(connection);
  }
});

test("real SMTP requires configured authentication on a TLS relay without AUTH", { timeout: 10000 }, async (t) => {
  const { account, fixture } = await start(t, { mode: "noauth" });

  assert.equal(await verify(account), "auth failed");
  await assert.rejects(send(account), { code: "EAUTH" });
  assert.equal(fixture.connections.length, 2);
  for (const connection of fixture.connections) {
    assert.equal(connection.tls, true);
    assert.equal(connection.authAttempts, 1);
    assertNoMessage(connection);
  }
});

test("real SMTP allows an anonymous relay when its account permits plaintext", { timeout: 10000 }, async (t) => {
  const { account, fixture } = await start(t, { mode: "noauth", certificate: null });
  delete account.credentials;

  assert.equal(await verify(account), "connected");
  assertNoMessage(fixture.connections[0]);
  assert.deepEqual((await send(account)).accepted, ["recipient@example.invalid"]);
  assert.equal(fixture.connections.length, 2);
  for (const connection of fixture.connections) {
    assert.equal(connection.authAttempts, 0);
    assert.equal(connection.tls, false);
  }
});

for (const authenticated of [true, false]) {
  const label = authenticated ? "configured credentials" : "explicit requireTLS on an anonymous relay";
  test(`real SMTP requires STARTTLS for ${label}`, { timeout: 10000 }, async (t) => {
    const { account, fixture } = await start(t, { certificate: null });
    if (!authenticated) {
      delete account.credentials;
      account.requireTLS = true;
    }

    assert.equal(await verify(account), "TLS error");
    await assert.rejects(send(account), { code: "ETLS" });
    assert.equal(fixture.connections.length, 2);
    for (const connection of fixture.connections) {
      assert.equal(connection.authAttempts, 0);
      assertNoMessage(connection);
    }
  });
}

test("real SMTP rejects an untrusted STARTTLS certificate before AUTH and MAIL", { timeout: 10000 }, async (t) => {
  const { account, fixture } = await start(t);

  assert.equal(await verify(account, nodemailer.createTransport), "TLS error");
  await assert.rejects(send(account, nodemailer.createTransport));
  assert.equal(fixture.connections.length, 2);
  for (const connection of fixture.connections) {
    assert.ok(connection.verbs.includes("STARTTLS"));
    assert.equal(connection.authAttempts, 0);
    assertNoMessage(connection);
  }
});

test("real SMTP verification maps implicit TLS against a plaintext server to TLS error", { timeout: 10000 }, async (t) => {
  const { account, fixture } = await start(t, { certificate: null });
  account.secure = true;

  assert.equal(await verify(account), "TLS error");
  assert.equal(fixture.connections.length, 1);
  assert.equal(fixture.connections[0].authAttempts, 0);
  assertNoMessage(fixture.connections[0]);
});
