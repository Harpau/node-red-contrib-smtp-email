"use strict";

// Runs one isolated Node-RED instance as a child process and talks to it the
// way the editor does: the admin HTTP API for deploys and injects, the comms
// websocket for node status and debug messages. Loopback only.

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

const START_TIMEOUT_MS = 90000;
const STOP_GRACE_MS = 8000;
const REQUEST_TIMEOUT_MS = 30000;

// The test environment itself failed, as opposed to a failed check.
class HarnessError extends Error {}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitUntil(predicate, timeoutMs, intervalMs = 50) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (predicate()) {
      return true;
    }
    if (Date.now() >= deadline) {
      return false;
    }
    await sleep(intervalMs);
  }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

// debugMaxLength: the default of 1000 truncates the full-message debug output
// the scenarios read. Nothing in here contacts another host.
function settingsSource(port) {
  return `"use strict";
// Generated for the practice test. Placeholder secret, loopback only.
module.exports = {
  uiPort: ${port},
  uiHost: "127.0.0.1",
  flowFile: "flows.json",
  flowFilePretty: true,
  credentialSecret: "practice-test-credential-secret",
  debugMaxLength: 200000,
  diagnostics: { enabled: false, ui: false },
  runtimeState: { enabled: false, ui: false },
  telemetry: { enabled: false, updateNotification: false },
  logging: { console: { level: "info", metrics: false, audit: false } },
  editorTheme: { tours: false, projects: { enabled: false } },
  functionExternalModules: false,
};
`;
}

class NodeRedRuntime {
  constructor({ redJs, userDir, logPath, certPath, port, track = () => {} }) {
    this.redJs = redJs;
    this.userDir = userDir;
    this.logPath = logPath;
    this.certPath = certPath;
    this.port = port;
    this.track = track;
    this.settingsPath = path.join(userDir, "settings.js");
    // Everything Node-RED printed, across restarts.
    this.log = "";
    // The process started last: { child, log, exit, exited }.
    this.current = null;
    // Everything the comms websocket delivered, across restarts.
    this.events = { status: [], debug: [], notifications: [], other: [] };
    this.comms = null;
    this.disposed = false;
    fs.writeFileSync(this.settingsPath, settingsSource(port));
    fs.writeFileSync(logPath, "");
  }

  static async create(options) {
    return new NodeRedRuntime({ ...options, port: await freePort() });
  }

  // Starts Node-RED and resolves with its /settings once the admin API answers.
  async start() {
    if (this.disposed) {
      throw new HarnessError("Die Testumgebung wurde bereits beendet");
    }
    const child = spawn(
      process.execPath,
      [this.redJs, "-u", this.userDir, "-s", this.settingsPath, "-p", String(this.port)],
      {
        cwd: this.userDir,
        // Node-RED picks its log language from the locale. The scenarios read
        // the English log, whatever the calling shell uses.
        env: { ...process.env, LC_ALL: "en_US.UTF-8", NODE_EXTRA_CA_CERTS: this.certPath },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    this.track(child);
    const entry = { child, log: "", exit: null };
    const onData = (chunk) => {
      const text = chunk.toString("utf8");
      entry.log += text;
      this.log += text;
      try {
        fs.appendFileSync(this.logPath, text);
      } catch {
        // The work directory is already gone; the log stays in memory.
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    entry.exited = new Promise((resolve) => {
      child.once("error", (error) => {
        entry.exit = { code: null, signal: null, error: error.message };
        resolve(entry.exit);
      });
      child.once("exit", (code, signal) => {
        entry.exit = { code, signal };
        resolve(entry.exit);
      });
    });
    this.current = entry;

    const deadline = Date.now() + START_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (entry.exit) {
        throw new HarnessError(`Node-RED hat sich beim Start beendet: ${JSON.stringify(entry.exit)}`);
      }
      try {
        const response = await this.api("GET", "/settings");
        if (response.status === 200) {
          return response.json();
        }
      } catch {
        // not listening yet
      }
      await sleep(150);
    }
    throw new HarnessError("Node-RED wurde nicht rechtzeitig bereit");
  }

  async stop() {
    const entry = this.current;
    if (!entry || entry.exit) {
      return;
    }
    entry.child.kill("SIGTERM");
    let timer;
    const graceOver = new Promise((resolve) => {
      timer = setTimeout(() => resolve(true), STOP_GRACE_MS);
    });
    const forced = await Promise.race([entry.exited.then(() => false), graceOver]);
    clearTimeout(timer);
    if (forced) {
      entry.child.kill("SIGKILL");
      await entry.exited;
    }
  }

  // Final stop: nothing may be started afterwards.
  async dispose() {
    this.disposed = true;
    this.closeComms();
    await this.stop();
  }

  async api(method, urlPath, { headers = {}, body, accept = "application/json" } = {}) {
    let response;
    let text;
    try {
      response = await fetch(`http://127.0.0.1:${this.port}${urlPath}`, {
        method,
        headers: {
          Accept: accept,
          ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
          ...headers,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      text = await response.text();
    } catch (error) {
      const exit = this.current && this.current.exit;
      throw new HarnessError(exit
        ? `Node-RED laeuft nicht mehr (${method} ${urlPath}): beendet mit ${JSON.stringify(exit)}`
        : `Node-RED antwortet nicht (${method} ${urlPath}): ${(error.cause || error).message}`);
    }
    return { status: response.status, text, json: () => JSON.parse(text) };
  }

  // Subscribes like the editor does. Node-RED replays the retained status of
  // every node to a new subscriber.
  async openComms() {
    const { events } = this;
    const state = { open: false };
    const socket = new WebSocket(`ws://127.0.0.1:${this.port}/comms`);
    const record = (message) => {
      if (!message || typeof message !== "object") {
        return;
      }
      const { topic, data } = message;
      if (typeof topic !== "string") {
        // Heartbeats and anything else without a topic.
        events.other.push(message);
      } else if (topic.startsWith("status/")) {
        events.status.push({ t: Date.now(), id: topic.slice(7), text: data && data.text, data: data || {} });
      } else if (topic === "debug") {
        events.debug.push({ t: Date.now(), data });
      } else if (topic.startsWith("notification/")) {
        events.notifications.push({ t: Date.now(), topic, data });
      } else {
        events.other.push(message);
      }
    };
    socket.addEventListener("open", () => {
      state.open = true;
      for (const topic of ["status/#", "debug", "notification/#"]) {
        socket.send(JSON.stringify({ subscribe: topic }));
      }
    });
    socket.addEventListener("message", (event) => {
      let parsed;
      try {
        parsed = JSON.parse(typeof event.data === "string" ? event.data : String(event.data));
      } catch {
        return;
      }
      if (Array.isArray(parsed)) {
        parsed.forEach(record);
      } else {
        record(parsed);
      }
    });
    socket.addEventListener("error", () => {});
    state.close = () => {
      try {
        socket.close();
      } catch {
        // already closed
      }
    };
    this.comms = state;

    if (!await waitUntil(() => state.open, 10000)) {
      throw new HarnessError("Der Comms-Websocket von Node-RED liess sich nicht oeffnen");
    }
    // Let the retained status messages arrive.
    await sleep(200);
  }

  closeComms() {
    if (this.comms) {
      this.comms.close();
      this.comms = null;
    }
  }
}

module.exports = { HarnessError, NodeRedRuntime, sleep, waitUntil };
