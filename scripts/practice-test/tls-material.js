"use strict";

const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

// Generate a separate loopback certificate per run. The private key stays in
// this process after generation. The child trusts the public PEM file.
function createTestCertificate(directory) {
  const dir = fs.mkdtempSync(path.join(directory, "fixture-tls-"));
  const configPath = path.join(dir, "openssl.cnf");
  const keyPath = path.join(dir, "key.pem");
  const certPath = path.join(dir, "cert.pem");
  fs.writeFileSync(configPath, [
    "[req]",
    "prompt = no",
    "distinguished_name = subject",
    "x509_extensions = extensions",
    "[subject]",
    "CN = localhost",
    "[extensions]",
    "subjectAltName = DNS:localhost, IP:127.0.0.1",
    "extendedKeyUsage = serverAuth",
  ].join("\n") + "\n");
  try {
    execFileSync("openssl", [
      "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-sha256", "-days", "1",
      "-config", configPath, "-keyout", keyPath, "-out", certPath,
    ], { stdio: "pipe" });
    return { cert: fs.readFileSync(certPath), key: fs.readFileSync(keyPath), certPath };
  } finally {
    fs.rmSync(keyPath, { force: true });
    fs.rmSync(configPath, { force: true });
  }
}

module.exports = { createTestCertificate };
