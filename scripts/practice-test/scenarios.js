"use strict";

// Scenario catalogue of the Node-RED practice test. Scenarios 1 to 13 follow
// the list in docs/PROJECT_STATUS.md; 14 and 15 are regression cases added for
// release 1.0.3, 16 to 19 cover the attachment checks of release 2.0.0, 20 to
// 22 forwarding cases added later, 23 to 25 sends under load and while the node
// stops. They run in this order against one runtime
// and build on each other: later ones rely on the flow, the stored credentials
// and the send counters left by earlier ones.

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const { FIXTURE_USER, FIXTURE_PASS, HOST_FILE_BODY, URL_BODY } = require("./fixtures");
const { HarnessError, sleep, waitUntil } = require("./runtime");

const WRONG_PASS = "practice-wrong-password";
const GOOD_CREDENTIALS = Object.freeze({ username: FIXTURE_USER, password: FIXTURE_PASS });
const SECRETS = Object.freeze([FIXTURE_PASS, FIXTURE_USER, WRONG_PASS]);

const IDS = Object.freeze({
  tab: "a1b2c3d4e5f60001",
  acct: "a1b2c3d4e5f60002",
  sendA: "a1b2c3d4e5f60003",
  sendB: "a1b2c3d4e5f60004",
  fn: "a1b2c3d4e5f60005",
  dbg1: "a1b2c3d4e5f60006",
  dbg2: "a1b2c3d4e5f60007",
  complete: "a1b2c3d4e5f60008",
  catch: "a1b2c3d4e5f60009",
  dbgComplete: "a1b2c3d4e5f6000a",
  dbgCatch: "a1b2c3d4e5f6000b",
  inj: Object.freeze({
    partial: "a1b2c3d4e5f60011",
    rejectall: "a1b2c3d4e5f60012",
    addr: "a1b2c3d4e5f60013",
    hostile: "a1b2c3d4e5f60014",
    plain: "a1b2c3d4e5f60015",
    attfile: "a1b2c3d4e5f60016",
    atturl: "a1b2c3d4e5f60017",
    atturlpath: "a1b2c3d4e5f60018",
    attnested: "a1b2c3d4e5f60019",
    attnul: "a1b2c3d4e5f6001a",
    atttls: "a1b2c3d4e5f6001b",
    attbad: "a1b2c3d4e5f6001c",
    addrobject: "a1b2c3d4e5f6001d",
    addrbad: "a1b2c3d4e5f6001e",
    attmissing: "a1b2c3d4e5f6001f",
    scan: "a1b2c3d4e5f60020",
    burst: "a1b2c3d4e5f60021",
  }),
});
const BOTH = Object.freeze([IDS.sendA, IDS.sendB]);
const LABEL = Object.freeze({ [IDS.sendA]: "send A", [IDS.sendB]: "send B" });

// Every status text the send node may show. Anything else would be raw error
// text reaching the editor.
const ALLOWED_STATUS = [
  /^connecting$/, /^connected$/, /^auth failed$/, /^host not found$/,
  /^connection failed$/, /^TLS error$/, /^timeout$/, /^invalid account$/,
  /^missing account$/, /^sending$/, /^sent$/, /^failed$/,
  /^sent \d+$/, /^failed \d+$/, /^sent \d+, failed \d+$/,
];

const sameJson = (actual, expected) => JSON.stringify(actual) === JSON.stringify(expected);

// Where the attachment scenarios point `path` and `href`. Set once per run, so
// that every deploy carries the same function node.
const sources = { file: "", url: "" };
const BURST_SIZE = 12;
// Number of debug events before scenario 16, the first attachment scenario.
let attachmentDebugStart = 0;

const FILE_REFUSED = "Attachment 1: file paths are not enabled for this node";
const URL_REFUSED = "Attachment 1: URLs are not enabled for this node";
const FILES_ONLY = Object.freeze({ allowFileAccess: true, allowUrlAccess: false });
const URLS_ONLY = Object.freeze({ allowFileAccess: false, allowUrlAccess: true });

const carries = (data, body) => data.replace(/\r\n/g, "").includes(Buffer.from(body).toString("base64"));

const noMail = (connections) => connections.every((c) => !c.verbs.includes("MAIL")
  && !c.verbs.includes("RCPT") && !c.verbs.includes("DATA") && c.messages.length === 0);

// Lets trailing status and debug events arrive before they are counted.
const settle = () => sleep(400);

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function listFiles(dir, base = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules") {
        out.push(...listFiles(full, base));
      }
    } else {
      out.push(path.relative(base, full).split(path.sep).join("/"));
    }
  }
  return out.sort();
}

// One account, two send nodes sharing it, a function node that builds the test
// messages and one debug node per output. Omitting `credentials` leaves the
// stored credentials untouched; posting them restarts every user of the account.
// Without `sendAAccess` both send nodes carry no access settings, like nodes
// saved before release 2.0.0. `observers` adds a complete and a catch node for
// send A, each with its own debug node.
function buildFlows({
  acctPort, secure = false, credentials, sendBName = "send B", sendAAccess = {}, observers = false,
}) {
  const account = {
    id: IDS.acct,
    type: "smtp-email account",
    name: "practice account",
    host: "127.0.0.1",
    port: String(acctPort),
    secure,
    rejectUnauthorized: true,
    from: "sender@example.invalid",
  };
  if (credentials !== undefined) {
    account.credentials = credentials;
  }

  const sendNode = (id, name, y, access = {}) => ({
    id,
    type: "smtp-email send",
    z: IDS.tab,
    name,
    account: IDS.acct,
    toSource: "msg",
    toValue: "recipients.to",
    ccSource: "msg",
    ccValue: "recipients.cc",
    bccSource: "msg",
    bccValue: "recipients.bcc",
    fromSource: "str",
    fromValue: "",
    replyToSource: "msg",
    replyToValue: "email.header.reply-to",
    subjectSource: "msg",
    subjectValue: "email.topic",
    textSource: "msg",
    textValue: "email.text",
    htmlSource: "msg",
    htmlValue: "email.html",
    attachmentsSource: "msg",
    attachmentsValue: "email.attachments",
    ...access,
    x: 560,
    y,
    wires: [[IDS.dbg1], [IDS.dbg2]],
  });

  const func = [
    `const sources = ${JSON.stringify(sources)};`,
    "const attachmentKinds = {",
    "  attfile: () => [{ path: sources.file }],",
    "  atturl: () => [{ href: sources.url + '/href', httpHeaders: { 'x-probe': 'practice' } }],",
    "  atturlpath: () => [{ path: sources.url + '/path' }],",
    "  attnested: () => [{ filename: 'a.txt', content: { path: sources.file } }],",
    "  attnul: () => [{ path: sources.file + '\\u0000.txt' }],",
    "  atttls: () => [{ href: sources.url + '/tls', tls: { rejectUnauthorized: false } }],",
    "  attbad: () => [{ filename: 'ok.txt', content: 'ok' }, null],",
    "  attmissing: () => [{ filename: 'report.pdf', content: undefined }],",
    "};",
    "const kind = msg.payload;",
    "if (kind === 'burst') {",
    `  return [Array.from({ length: ${BURST_SIZE} }, (_, index) => ({`,
    "    kind, imap: { ackToken: 'practice-ack-token-burst-' + index },",
    "    email: { topic: index, text: 'Burst message' }, recipients: { to: 'accepted@example.invalid' },",
    "  }))];",
    "}",
    "msg.kind = kind;",
    "msg.imap = { ackToken: 'practice-ack-token-' + kind, mailbox: 'INBOX' };",
    "msg.email = {",
    "  topic: 'Practice ' + kind,",
    "  text: 'Plain text body for ' + kind,",
    "  html: '<p>HTML body for <b>' + kind + '</b></p>',",
    "  header: { 'reply-to': 'Reply Person <reply@example.invalid>' },",
    "  attachments: [{ filename: 'note.txt', contentType: 'text/plain', content: Buffer.from('attachment body ' + kind) }],",
    "};",
    "if (kind === 'partial') {",
    "  msg.recipients = { to: 'accepted@example.invalid', cc: 'rejected-cc@example.invalid', bcc: 'hidden@example.invalid' };",
    "} else if (kind === 'rejectall') {",
    "  msg.recipients = { to: 'rejected-a@example.invalid', cc: 'rejected-b@example.invalid' };",
    "} else if (kind === 'addr') {",
    "  msg.recipients = { to: 'ceo@victim.example .allowed.example' };",
    "} else if (kind === 'addrobject') {",
    "  msg.recipients = {",
    "    to: [{ name: 'Doe, Jane', address: 'jane@example.invalid' }, 'john@example.invalid'],",
    "    copies: [{ address: 'copy@example.invalid' }],",
    "  };",
    "} else if (kind === 'addrbad') {",
    "  msg.recipients = { to: 'accepted@example.invalid', copies: [{ email: 'copy@example.invalid' }] };",
    "} else if (kind === 'scan') {",
    "  msg.recipients = { to: 'accepted@example.invalid' };",
    "  msg.email = {",
    "    topic: 'Practice scan', text: '', from: '\"Scanner, Office\" <scanner@example.invalid>', header: {},",
    "    attachments: [{ filename: 'scan.pdf', contentType: 'application/pdf', content: Buffer.from('scan body') }],",
    "  };",
    "} else if (kind === 'hostile') {",
    "  msg.recipients = { to: 'accepted@example.invalid' };",
    "  msg.email.attachments = JSON.parse('[{\"filename\":\"a.txt\",\"contentTransferEncoding\":{\"toString\":1},\"content\":\"a\"}]');",
    "} else {",
    "  msg.recipients = { to: 'accepted@example.invalid' };",
    "  if (attachmentKinds[kind]) {",
    "    msg.email.attachments = attachmentKinds[kind]();",
    "  }",
    "}",
    "return msg;",
  ].join("\n");

  const injects = Object.entries(IDS.inj).map(([kind, id], index) => ({
    id,
    type: "inject",
    z: IDS.tab,
    name: kind,
    props: [{ p: "payload" }],
    repeat: "",
    crontab: "",
    once: false,
    onceDelay: 0.1,
    topic: "",
    payload: kind,
    payloadType: "str",
    x: 130,
    y: 80 + index * 40,
    wires: [[IDS.fn]],
  }));

  const debugNode = (id, name, y) => ({
    id,
    type: "debug",
    z: IDS.tab,
    name,
    active: true,
    tosidebar: true,
    console: false,
    tostatus: false,
    complete: "true",
    targetType: "full",
    statusVal: "",
    statusType: "auto",
    x: 790,
    y,
    wires: [],
  });

  const observerNodes = [
    {
      id: IDS.complete, type: "complete", z: IDS.tab, name: "completed", scope: [IDS.sendA], uncaught: false,
      x: 560, y: 320, wires: [[IDS.dbgComplete]],
    },
    {
      id: IDS.catch, type: "catch", z: IDS.tab, name: "caught", scope: [IDS.sendA], uncaught: false,
      x: 560, y: 380, wires: [[IDS.dbgCatch]],
    },
    debugNode(IDS.dbgComplete, "complete", 320),
    debugNode(IDS.dbgCatch, "catch", 380),
  ];

  return [
    { id: IDS.tab, type: "tab", label: "Practice", disabled: false, info: "" },
    account,
    ...injects,
    {
      id: IDS.fn,
      type: "function",
      z: IDS.tab,
      name: "build message",
      func,
      outputs: 1,
      timeout: 0,
      noerr: 0,
      initialize: "",
      finalize: "",
      libs: [],
      x: 330,
      y: 120,
      wires: [[IDS.sendA]],
    },
    sendNode(IDS.sendA, "send A", 120, sendAAccess),
    sendNode(IDS.sendB, sendBName, 220),
    debugNode(IDS.dbg1, "out1", 100),
    debugNode(IDS.dbg2, "out2", 160),
    ...(observers ? observerNodes : []),
  ];
}

// Collects scenarios and their checks and prints them as they happen.
function createReport(say) {
  const scenarios = [];
  let current = null;
  let open = true;

  return {
    scenarios,
    // After an abort the abandoned run may still produce results; drop them.
    close() {
      open = false;
    },
    scenario(id, title) {
      if (!open) {
        return;
      }
      current = { id, title, checks: [] };
      scenarios.push(current);
      say(`\n[${id}] ${title}`);
    },
    check(name, pass, detail) {
      const ok = Boolean(pass);
      if (!open) {
        return ok;
      }
      current.checks.push(ok ? { name, pass: true } : { name, pass: false, detail });
      say(`  ${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` :: ${JSON.stringify(detail)}`}`);
      return ok;
    },
    note(key, value) {
      if (open && current) {
        current[key] = value;
      }
    },
    totals() {
      const checks = scenarios.flatMap((s) => s.checks);
      return {
        scenarios: scenarios.length,
        checks: checks.length,
        failed: checks.filter((c) => !c.pass).length,
      };
    },
  };
}

// Reads the comms events of a runtime relative to a mark, and deploys and
// injects through its admin API. A mark is { status, debug }: the number of
// events seen so far.
function createProbe(runtime) {
  const { events } = runtime;

  const statusRecords = (mark, id) => events.status.slice(mark.status).filter((e) => e.id === id);
  const statusEvents = (mark, id) => statusRecords(mark, id).filter((e) => e.text);
  const statusTexts = (mark, id) => statusEvents(mark, id).map((e) => e.text);
  const lastStatus = (mark, id) => statusTexts(mark, id).at(-1);
  // Nothing more will arrive once Node-RED has exited; do not wait it out.
  const exited = () => runtime.current.exit !== null;

  return {
    mark: () => ({ status: events.status.length, debug: events.debug.length }),
    statusRecords,
    statusEvents,
    statusTexts,
    lastStatus,
    async waitForStatus(ids, text, mark, timeoutMs) {
      const reached = () => ids.every((id) => lastStatus(mark, id) === text);
      await waitUntil(() => reached() || exited(), timeoutMs);
      return reached();
    },
    waitForOutput: (mark) => waitUntil(() => events.debug.length > mark.debug || exited(), 15000),
    noOutputSince: (mark) => events.debug.length === mark.debug,
    // Debug nodes with "complete msg object" deliver the message as a JSON string.
    debugSince(mark) {
      return events.debug.slice(mark.debug).map((entry) => {
        const data = entry.data || {};
        let msg = data.msg;
        if (typeof msg === "string") {
          try {
            msg = JSON.parse(msg);
          } catch {
            // leave as string
          }
        }
        return { nodeId: data.id, name: data.name, msg };
      });
    },
    async deploy(flows, type) {
      const response = await runtime.api("POST", "/flows", {
        headers: { "Node-RED-API-Version": "v1", "Node-RED-Deployment-Type": type },
        body: flows,
      });
      if (response.status !== 204 && response.status !== 200) {
        throw new HarnessError(
          `Deploy (${type}) abgelehnt: ${response.status} ${response.text.slice(0, 300)}`);
      }
    },
    async inject(kind) {
      const response = await runtime.api("POST", `/inject/${IDS.inj[kind]}`);
      if (response.status !== 200) {
        throw new HarnessError(
          `Inject ${kind} abgelehnt: ${response.status} ${response.text.slice(0, 200)}`);
      }
    },
  };
}

// Full deploy of the practice flow into an empty runtime.
async function deployPracticeFlow({ probe, fixtures, hostFile }) {
  sources.file = hostFile;
  sources.url = fixtures.web.url;
  const start = { status: 0, debug: 0 };
  await probe.deploy(buildFlows({ acctPort: fixtures.auth.port, credentials: GOOD_CREDENTIALS }), "full");
  if (!await probe.waitForStatus(BOTH, "connected", start, 20000)) {
    throw new HarnessError("Der erste Deploy hat connected nicht erreicht: "
      + JSON.stringify(BOTH.map((id) => probe.statusTexts(start, id))));
  }
  await settle();
}

async function restartSharesOneProbe({ runtime, probe, report: { scenario, check }, fixtures }) {
  scenario(1, "Start mit zwei Send-Nodes: gemeinsame authentifizierte Pruefung, keine Mail, keine Ausgangsnachricht");
  // A real runtime restart with the flow and credentials stored on disk.
  runtime.closeComms();
  await runtime.stop();
  const mark = probe.mark();
  const authMark = fixtures.auth.mark();
  await runtime.start();
  await runtime.openComms();
  check("beide Send-Nodes erreichen nach dem Neustart connected",
    await probe.waitForStatus(BOTH, "connected", mark, 25000),
    BOTH.map((id) => probe.statusTexts(mark, id)));
  await settle();
  const conns = fixtures.auth.since(authMark);
  check("genau eine SMTP-Verbindung fuer beide Nodes (geteilte Pruefung)",
    conns.length === 1, conns.map((c) => c.verbs));
  check("die Pruefung authentifiziert sich nach STARTTLS mit den gespeicherten Credentials",
    conns.length > 0 && conns.every((c) => c.tls && c.verbs.includes("STARTTLS")
      && c.authenticated && c.authAttempts === 1), conns.map((c) => c.verbs));
  check("keine E-Mail: weder MAIL noch RCPT noch DATA", noMail(conns), conns.map((c) => c.verbs));
  check("keine Ausgangsnachricht an den Debug-Nodes",
    probe.noOutputSince(mark), probe.debugSince(mark).map((d) => d.name));
  const { log } = runtime.current;
  check("Runtime-Log meldet den Start der Flows ohne Fehler der Nodes",
    /Started flows/.test(log) && !/\[error\]/i.test(log),
    log.split("\n").filter((line) => /error/i.test(line)).slice(0, 5));
}

async function editorAndRegistry({ runtime, report: { scenario, check }, pkg }) {
  scenario(2, "Editor, Templates, Hilfe und registrierte Paketversion");
  const sets = (await runtime.api("GET", "/nodes")).json().filter((set) => set.module === pkg.name);
  check("zwei Node-Sets des Pakets registriert", sets.length === 2, sets.map((s) => s.id));
  check(`registrierte Paketversion ist ${pkg.version}`,
    sets.length > 0 && sets.every((s) => s.version === pkg.version), sets.map((s) => s.version));
  check("beide Sets aktiviert und ohne Ladefehler",
    sets.length > 0 && sets.every((s) => s.enabled === true && !s.err),
    sets.map((s) => ({ enabled: s.enabled, err: s.err })));
  check("Typen smtp-email account und smtp-email send registriert",
    sameJson(sets.flatMap((s) => s.types).sort(), ["smtp-email account", "smtp-email send"]),
    sets.flatMap((s) => s.types));
  const moduleInfo = (await runtime.api("GET", `/nodes/${pkg.name}`)).json();
  check("Modulinfo nennt Name und Version",
    moduleInfo.name === pkg.name && moduleInfo.version === pkg.version,
    { name: moduleInfo.name, version: moduleInfo.version });

  for (const setName of ["smtp-email account", "smtp-email send"]) {
    const html = await runtime.api("GET", `/nodes/${pkg.name}/${encodeURIComponent(setName)}`,
      { accept: "text/html" });
    check(`Editor-HTML fuer ${setName} wird ausgeliefert`,
      html.status === 200 && html.text.length > 500, { status: html.status, length: html.text.length });
    check(`Template und Registrierung fuer ${setName} vorhanden`,
      html.text.includes(`data-template-name="${setName}"`)
        && html.text.includes(`RED.nodes.registerType("${setName}"`),
      html.text.slice(0, 200));
    check(`Hilfe fuer ${setName} vorhanden`,
      html.text.includes(`data-help-name="${setName}"`), html.text.slice(0, 200));
    const source = fs.readFileSync(
      path.join(pkg.installedDir, "nodes", `${setName.replace(" ", "-")}.html`), "utf8");
    const helpStart = source.indexOf(`data-help-name="${setName}"`);
    const helpProbe = source.slice(helpStart, helpStart + 120);
    check(`ausgeliefertes HTML fuer ${setName} entspricht der installierten Datei`,
      html.text.includes(helpProbe) && html.text.includes(source.trim().slice(0, 200)), helpProbe);
  }

  const allHtml = await runtime.api("GET", "/nodes", { accept: "text/html" });
  check("gesammelte Editor-Templates enthalten beide Typen",
    allHtml.status === 200 && allHtml.text.includes('data-template-name="smtp-email send"')
      && allHtml.text.includes('data-template-name="smtp-email account"'),
    { status: allHtml.status });
  const editor = await runtime.api("GET", "/", { accept: "text/html" });
  check("Editor-Startseite wird ausgeliefert",
    editor.status === 200 && /Node-RED/.test(editor.text), { status: editor.status });

  const packed = pkg.packedFiles;
  const installed = listFiles(pkg.installedDir);
  check("installierte Dateiliste entspricht dem Tarball", sameJson(packed, installed), { packed, installed });
  const differing = packed.filter((file) => !installed.includes(file)
    || sha256(path.join(pkg.packedDir, file)) !== sha256(path.join(pkg.installedDir, file)));
  check(`alle ${packed.length} installierten Dateien bytegleich mit dem Tarball`,
    differing.length === 0, differing);
}

async function fullDeploy({ probe, report: { scenario, check }, fixtures }) {
  scenario(3, "Full Deploy: beide Send-Nodes pruefen erneut ueber einen geteilten Versuch");
  const mark = probe.mark();
  const authMark = fixtures.auth.mark();
  await probe.deploy(buildFlows({ acctPort: fixtures.auth.port }), "full");
  check("beide Send-Nodes erreichen wieder connected",
    await probe.waitForStatus(BOTH, "connected", mark, 20000),
    BOTH.map((id) => probe.statusTexts(mark, id)));
  await settle();
  for (const id of BOTH) {
    check(`Statusfolge connecting -> connected (${LABEL[id]})`,
      sameJson(probe.statusTexts(mark, id), ["connecting", "connected"]), probe.statusTexts(mark, id));
  }
  const conns = fixtures.auth.since(authMark);
  check("genau eine geteilte, authentifizierte Verbindung",
    conns.length === 1 && conns[0].authenticated, conns.map((c) => c.verbs));
  check("keine E-Mail und keine Ausgangsnachricht",
    noMail(conns) && probe.noOutputSince(mark), conns.map((c) => c.verbs));
}

async function modifiedNodesDeploy({ probe, report: { scenario, check }, fixtures }) {
  scenario(4, "Modified-Nodes Deploy: nur die geaenderte Send-Instanz startet neu");
  const mark = probe.mark();
  const authMark = fixtures.auth.mark();
  await probe.deploy(buildFlows({ acctPort: fixtures.auth.port, sendBName: "send B renamed" }), "nodes");
  check("geaenderte Instanz send B erreicht connected",
    await probe.waitForStatus([IDS.sendB], "connected", mark, 20000), probe.statusTexts(mark, IDS.sendB));
  await settle();
  check("Statusfolge der geaenderten Instanz: connecting -> connected",
    sameJson(probe.statusTexts(mark, IDS.sendB), ["connecting", "connected"]),
    probe.statusTexts(mark, IDS.sendB));
  check("unveraenderte Instanz send A meldet keinen neuen Status",
    probe.statusRecords(mark, IDS.sendA).length === 0,
    probe.statusRecords(mark, IDS.sendA).map((e) => e.data));
  const conns = fixtures.auth.since(authMark);
  check("genau eine neue authentifizierte Verbindung",
    conns.length === 1 && conns[0].authenticated, conns.map((c) => c.verbs));
  check("keine E-Mail und keine Ausgangsnachricht",
    noMail(conns) && probe.noOutputSince(mark), conns.map((c) => c.verbs));
}

async function wrongPassword({ probe, report: { scenario, check }, fixtures }) {
  scenario(5, "Nur Passwort geaendert (ungueltig): beide Nutzer des Accounts starten neu und melden auth failed");
  const mark = probe.mark();
  const authMark = fixtures.auth.mark();
  await probe.deploy(buildFlows({
    acctPort: fixtures.auth.port,
    sendBName: "send B renamed",
    credentials: { username: FIXTURE_USER, password: WRONG_PASS },
  }), "nodes");
  check("beide Send-Nodes melden auth failed",
    await probe.waitForStatus(BOTH, "auth failed", mark, 20000),
    BOTH.map((id) => probe.statusTexts(mark, id)));
  await settle();
  for (const id of BOTH) {
    check(`Statusfolge connecting -> auth failed (${LABEL[id]})`,
      sameJson(probe.statusTexts(mark, id), ["connecting", "auth failed"]), probe.statusTexts(mark, id));
  }
  const conns = fixtures.auth.since(authMark);
  check("eine geteilte Verbindung mit abgelehnter Anmeldung",
    conns.length === 1 && conns[0].authAttempts >= 1 && !conns[0].authenticated,
    conns.map((c) => ({ verbs: c.verbs, auth: c.authenticated })));
  check("keine E-Mail und keine Ausgangsnachricht",
    noMail(conns) && probe.noOutputSince(mark), conns.map((c) => c.verbs));
}

async function correctedPassword({ probe, report: { scenario, check }, fixtures }) {
  scenario(6, "Passwort korrigiert: beide Nodes erreichen wieder connected");
  const mark = probe.mark();
  const authMark = fixtures.auth.mark();
  await probe.deploy(buildFlows({
    acctPort: fixtures.auth.port,
    sendBName: "send B renamed",
    credentials: GOOD_CREDENTIALS,
  }), "nodes");
  check("beide Send-Nodes erreichen connected",
    await probe.waitForStatus(BOTH, "connected", mark, 20000),
    BOTH.map((id) => probe.statusTexts(mark, id)));
  await settle();
  const conns = fixtures.auth.since(authMark);
  check("eine geteilte, authentifizierte Verbindung",
    conns.length === 1 && conns[0].authenticated, conns.map((c) => c.verbs));
  check("keine E-Mail und keine Ausgangsnachricht",
    noMail(conns) && probe.noOutputSince(mark), conns.map((c) => c.verbs));
}

async function partialDelivery({ probe, report: { scenario, check }, fixtures }) {
  scenario(7, "Echter SMTP-Versand mit Teilannahme, CC/BCC/Reply-To, Text/HTML und Attachment");
  const mark = probe.mark();
  const authMark = fixtures.auth.mark();
  await probe.inject("partial");
  await probe.waitForOutput(mark);
  await settle();
  const debug = probe.debugSince(mark);
  check("genau eine Ausgangsnachricht, an Ausgang 1",
    debug.length === 1 && debug[0].nodeId === IDS.dbg1, debug.map((d) => d.name));
  const out = (debug[0] && debug[0].msg) || {};
  const smtp = out.smtpEmail || {};
  check("accepted nennt To- und BCC-Empfaenger",
    sameJson(smtp.accepted, ["accepted@example.invalid", "hidden@example.invalid"]), smtp.accepted);
  check("rejected nennt den abgelehnten CC-Empfaenger",
    sameJson(smtp.rejected, ["rejected-cc@example.invalid"]), smtp.rejected);
  check("messageId und Serverantwort vorhanden",
    typeof smtp.messageId === "string" && /^<.+@.+>$/.test(smtp.messageId) && /^250 /.test(smtp.response || ""),
    { messageId: smtp.messageId, response: smtp.response });
  check("kein Fehlerfeld im Erfolgsfall", smtp.error === undefined, smtp.error);
  check("msg.imap unveraendert, ackToken erhalten",
    sameJson(out.imap, { ackToken: "practice-ack-token-partial", mailbox: "INBOX" }), out.imap);
  check("urspruengliche Nachricht bleibt erhalten",
    out.kind === "partial" && out.email && out.email.topic === "Practice partial", { kind: out.kind });

  const conns = fixtures.auth.since(authMark);
  const sent = conns.find((c) => c.messages.length > 0) || { messages: [""], rcptAccepted: [], rcptRejected: [] };
  const data = sent.messages[0];
  check("eine mit STARTTLS gesicherte und authentifizierte Verbindung liefert genau eine Nachricht",
    conns.length === 1 && sent.tls && sent.verbs.includes("STARTTLS")
      && sent.authenticated && sent.messages.length === 1,
    conns.map((c) => c.verbs));
  check("Envelope-Absender ist der Default des Accounts",
    sent.mailFrom === "sender@example.invalid", sent.mailFrom);
  check("Envelope: To und BCC angenommen, CC abgelehnt",
    sameJson(sent.rcptAccepted, ["accepted@example.invalid", "hidden@example.invalid"])
      && sameJson(sent.rcptRejected, ["rejected-cc@example.invalid"]),
    { accepted: sent.rcptAccepted, rejected: sent.rcptRejected });
  check("Header From, To, Cc, Reply-To und Subject korrekt",
    /^From: sender@example\.invalid\r?$/m.test(data)
      && /^To: accepted@example\.invalid\r?$/m.test(data)
      && /^Cc: rejected-cc@example\.invalid\r?$/m.test(data)
      && /^Reply-To: Reply Person <reply@example\.invalid>\r?$/m.test(data)
      && /^Subject: Practice partial\r?$/m.test(data),
    data.split("\r\n\r\n")[0]);
  check("kein Bcc-Header und keine BCC-Adresse im Nachrichtentext",
    !/^Bcc:/im.test(data) && !data.includes("hidden@example.invalid"), "bcc leaked");
  check("Text- und HTML-Teil enthalten",
    data.includes("Plain text body for partial") && data.includes("<p>HTML body for <b>partial</b></p>")
      && /Content-Type: text\/plain/.test(data) && /Content-Type: text\/html/.test(data),
    data.slice(0, 400));
  check("Attachment note.txt mit Inhalt enthalten",
    /filename="?note\.txt"?/.test(data)
      && data.replace(/\r\n/g, "").includes(Buffer.from("attachment body partial").toString("base64")),
    "attachment missing");
  check("Status von send A: sent 1",
    probe.lastStatus(mark, IDS.sendA) === "sent 1", probe.statusTexts(mark, IDS.sendA));
  check("send B bleibt unberuehrt",
    probe.statusRecords(mark, IDS.sendB).length === 0, probe.statusTexts(mark, IDS.sendB));
}

async function allRecipientsRejected({ probe, report: { scenario, check }, fixtures }) {
  scenario(8, "Alle Empfaenger abgelehnt: ausschliesslich Ausgang 2, Ack-Token erhalten");
  const mark = probe.mark();
  const authMark = fixtures.auth.mark();
  await probe.inject("rejectall");
  await probe.waitForOutput(mark);
  await settle();
  const debug = probe.debugSince(mark);
  check("genau eine Ausgangsnachricht, an Ausgang 2",
    debug.length === 1 && debug[0].nodeId === IDS.dbg2, debug.map((d) => d.name));
  const out = (debug[0] && debug[0].msg) || {};
  const smtp = out.smtpEmail || {};
  check("msg.smtpEmail.error enthaelt eine Fehlermeldung",
    typeof smtp.error === "string" && smtp.error.length > 0, smtp);
  check("keine Erfolgsmetadaten im Fehlerfall",
    smtp.accepted === undefined && smtp.messageId === undefined, smtp);
  check("Fehlermeldung ohne Zugangsdaten und ohne Host",
    !smtp.error || (!smtp.error.includes(FIXTURE_PASS) && !smtp.error.includes(FIXTURE_USER)
      && !smtp.error.includes("127.0.0.1")),
    smtp.error);
  check("msg.imap unveraendert, ackToken erhalten",
    sameJson(out.imap, { ackToken: "practice-ack-token-rejectall", mailbox: "INBOX" }), out.imap);
  const conns = fixtures.auth.since(authMark);
  check("Server hat beide Empfaenger abgelehnt und keine Nachricht erhalten",
    conns.length === 1 && conns[0].rcptRejected.length === 2 && conns[0].rcptAccepted.length === 0
      && conns[0].messages.length === 0,
    conns.map((c) => ({ verbs: c.verbs, rejected: c.rcptRejected })));
  check("Status von send A: sent 1, failed 1",
    probe.lastStatus(mark, IDS.sendA) === "sent 1, failed 1", probe.statusTexts(mark, IDS.sendA));
}

async function serverWithoutAuth({ probe, report: { scenario, check }, fixtures }) {
  scenario(9, "Server ohne AUTH: konfigurierte Zugangsdaten erfordern dennoch Anmeldung");
  const mark = probe.mark();
  const relayMark = fixtures.relay.mark();
  await probe.deploy(buildFlows({ acctPort: fixtures.relay.port, sendBName: "send B renamed" }), "nodes");
  check("beide Send-Nodes melden auth failed",
    await probe.waitForStatus(BOTH, "auth failed", mark, 20000),
    BOTH.map((id) => probe.statusTexts(mark, id)));
  await settle();
  const conns = fixtures.relay.since(relayMark);
  check("eine geteilte Verbindung zum Server ohne AUTH", conns.length === 1, conns.map((c) => c.verbs));
  check("keine erfolgreiche Anmeldung, keine E-Mail, keine Ausgangsnachricht",
    conns.every((c) => !c.authenticated) && noMail(conns) && probe.noOutputSince(mark),
    conns.map((c) => c.verbs));

  const { debug, sent } = await sendThroughRelay(probe, fixtures.relay);
  check("Versand mit konfiguriertem Login geht nur an Ausgang 2, mit Fehlermeldung und Ack-Token",
    debug.length === 1 && debug[0].nodeId === IDS.dbg2 && Boolean(debug[0].msg?.smtpEmail?.error)
      && debug[0].msg?.imap?.ackToken === "practice-ack-token-plain", debug.map((d) => d.name));
  check("nach STARTTLS scheitert die Anmeldung vor MAIL, RCPT und DATA",
    sent.length === 1 && sent[0].tls && sent[0].authAttempts === 1 && noMail(sent),
    sent.map((c) => c.verbs));
}

async function sendThroughRelay(probe, relay) {
  const mark = probe.mark();
  const connectionMark = relay.mark();
  await probe.inject("plain");
  await probe.waitForOutput(mark);
  await settle();
  return { debug: probe.debugSince(mark), sent: relay.since(connectionMark) };
}

async function relayWithoutCredentials({ probe, report: { scenario, check }, fixtures }) {
  scenario(10, "Relay ohne konfigurierte Zugangsdaten: Pruefung gelingt ohne AUTH");
  const mark = probe.mark();
  const relayMark = fixtures.relay.mark();
  // Empty strings clear the stored credentials.
  await probe.deploy(buildFlows({
    acctPort: fixtures.relay.port,
    sendBName: "send B renamed",
    credentials: { username: "", password: "" },
  }), "nodes");
  check("beide Send-Nodes erreichen connected",
    await probe.waitForStatus(BOTH, "connected", mark, 20000),
    BOTH.map((id) => probe.statusTexts(mark, id)));
  await settle();
  const conns = fixtures.relay.since(relayMark);
  check("eine geteilte Verbindung ohne AUTH-Kommando",
    conns.length === 1 && !conns[0].verbs.includes("AUTH"), conns.map((c) => c.verbs));
  check("keine E-Mail und keine Ausgangsnachricht",
    noMail(conns) && probe.noOutputSince(mark), conns.map((c) => c.verbs));

  const { debug, sent } = await sendThroughRelay(probe, fixtures.relay);
  check("Versand ohne Login geht nur an Ausgang 1, mit akzeptiertem Empfaenger und Ack-Token",
    debug.length === 1 && debug[0].nodeId === IDS.dbg1
      && sameJson(debug[0].msg?.smtpEmail?.accepted, ["accepted@example.invalid"])
      && debug[0].msg?.imap?.ackToken === "practice-ack-token-plain", debug.map((d) => d.name));
  check("das Relay erhaelt genau eine Nachricht ohne AUTH",
    sent.length === 1 && !sent[0].verbs.includes("AUTH") && sent[0].messages.length === 1,
    sent.map((c) => c.verbs));
}

async function tlsProtocolError({ probe, report: { scenario, check }, fixtures }) {
  scenario(11, "TLS-Protokollfehler: sicherer Status TLS error");
  const mark = probe.mark();
  const authMark = fixtures.auth.mark();
  // Implicit TLS against the plaintext fixture.
  await probe.deploy(buildFlows({
    acctPort: fixtures.auth.port,
    secure: true,
    sendBName: "send B renamed",
    credentials: GOOD_CREDENTIALS,
  }), "nodes");
  check("beide Send-Nodes melden TLS error",
    await probe.waitForStatus(BOTH, "TLS error", mark, 20000),
    BOTH.map((id) => probe.statusTexts(mark, id)));
  await settle();
  const conns = fixtures.auth.since(authMark);
  check("Klartext-Server sah einen TLS-Verbindungsversuch",
    conns.length >= 1 && conns.some((c) => c.sawBinary),
    conns.map((c) => ({ verbs: c.verbs.length, binary: c.sawBinary })));
  check("keine Anmeldung, keine E-Mail, keine Ausgangsnachricht",
    conns.every((c) => !c.authenticated && c.messages.length === 0 && c.mailFrom === null)
      && probe.noOutputSince(mark),
    conns.map((c) => c.authAttempts));
}

async function missingGreeting({ probe, report: { scenario, check }, fixtures }) {
  scenario(12, "Ausbleibende Serverbegruessung: begrenzter Versuch mit Status timeout");
  const mark = probe.mark();
  const silentMark = fixtures.silent.mark();
  await probe.deploy(buildFlows({ acctPort: fixtures.silent.port, sendBName: "send B renamed" }), "nodes");
  check("beide Send-Nodes melden timeout",
    await probe.waitForStatus(BOTH, "timeout", mark, 30000),
    BOTH.map((id) => probe.statusTexts(mark, id)));
  await settle();
  for (const id of BOTH) {
    const events = probe.statusEvents(mark, id);
    const connecting = events.find((e) => e.text === "connecting");
    const timeout = events.find((e) => e.text === "timeout");
    const elapsed = connecting && timeout ? timeout.t - connecting.t : -1;
    // The greeting timeout is 10 seconds, the status deadline 15.
    check(`timeout nach 9 bis 16 Sekunden (${LABEL[id]}: ${elapsed} ms)`,
      elapsed >= 9000 && elapsed <= 16000, elapsed);
  }
  const conns = fixtures.silent.since(silentMark);
  check("eine geteilte Verbindung zum stummen Server", conns.length === 1, conns.length);
  check("keine Ausgangsnachricht", probe.noOutputSince(mark), probe.debugSince(mark).map((d) => d.name));
}

async function backToConnectedWithoutSecrets({ runtime, probe, report: { scenario, check }, fixtures }) {
  scenario(13, "Rueckkehr zu connected; Flow, Status und Runtime-Logs ohne Zugangsdaten");
  const mark = probe.mark();
  const authMark = fixtures.auth.mark();
  await probe.deploy(buildFlows({ acctPort: fixtures.auth.port, sendBName: "send B renamed" }), "nodes");
  check("beide Send-Nodes erreichen wieder connected",
    await probe.waitForStatus(BOTH, "connected", mark, 20000),
    BOTH.map((id) => probe.statusTexts(mark, id)));
  await settle();
  const conns = fixtures.auth.since(authMark);
  check("eine geteilte, authentifizierte Verbindung",
    conns.length === 1 && conns[0].authenticated, conns.map((c) => c.verbs));

  const clean = (text) => SECRETS.every((secret) => !text.includes(secret));
  const { events } = runtime;
  const flowsText = (await runtime.api("GET", "/flows", { headers: { "Node-RED-API-Version": "v2" } })).text;
  check("ausgelesener Flow enthaelt keine Zugangsdaten",
    clean(flowsText) && !/"credentials"\s*:/.test(flowsText), "secret in GET /flows");
  const flowFile = fs.readFileSync(path.join(runtime.userDir, "flows.json"), "utf8");
  check("Flow-Datei enthaelt keine Zugangsdaten", clean(flowFile), "secret in flows.json");
  const credFile = fs.readFileSync(path.join(runtime.userDir, "flows_cred.json"), "utf8");
  check("Credential-Datei ist verschluesselt (kein Klartext)",
    clean(credFile) && /"\$"\s*:/.test(credFile), credFile.slice(0, 40));
  const texts = [...new Set(events.status.filter((e) => e.text).map((e) => e.text))];
  check("alle Statustexte stammen aus der festen Liste",
    texts.every((text) => ALLOWED_STATUS.some((allowed) => allowed.test(text))), texts);
  const statusBlob = JSON.stringify(events.status.map((e) => e.data));
  check("kein Status nennt Zugangsdaten, Host oder Port",
    clean(statusBlob) && !statusBlob.includes("127.0.0.1")
      && Object.values(fixtures).every((fixture) => !statusBlob.includes(String(fixture.port))),
    texts);
  check("Runtime-Log enthaelt keine Zugangsdaten", clean(runtime.log), "secret in runtime log");
  check("Debug-Ausgaben enthalten keine Zugangsdaten",
    clean(JSON.stringify(events.debug)), "secret in debug output");
  check("Editor-Benachrichtigungen enthalten keine Zugangsdaten",
    clean(JSON.stringify(events.notifications)), "secret in notifications");
}

async function addressWithWhitespace({ probe, report: { scenario, check }, fixtures }) {
  scenario(14, "Zusatz 1.0.3: Adresse mit Leerraum vor Domain-Punkt (GHSA-3q53-mvfw-q9v8)");
  const mark = probe.mark();
  const authMark = fixtures.auth.mark();
  await probe.inject("addr");
  await probe.waitForOutput(mark);
  await settle();
  const debug = probe.debugSince(mark);
  const rcpt = fixtures.auth.since(authMark).flatMap((c) => [...c.rcptAccepted, ...c.rcptRejected]);
  check("Envelope-Empfaenger ist die vollstaendige Domain",
    sameJson(rcpt, ["ceo@victim.example.allowed.example"]), rcpt);
  const smtp = (debug[0] && debug[0].msg && debug[0].msg.smtpEmail) || {};
  check("Versand ueber Ausgang 1 mit passendem accepted",
    debug.length === 1 && debug[0].nodeId === IDS.dbg1
      && sameJson(smtp.accepted, ["ceo@victim.example.allowed.example"]),
    debug.map((d) => d.msg && d.msg.smtpEmail));
}

async function hostileAttachmentField({ runtime, probe, report: { scenario, check }, fixtures }) {
  scenario(15, "Zusatz 1.0.3: Attachment-Feld, das sich nicht in Text wandeln laesst");
  const mark = probe.mark();
  const authMark = fixtures.auth.mark();
  const node = runtime.current;
  await probe.inject("hostile");
  await probe.waitForOutput(mark);
  await settle();
  let debug = probe.debugSince(mark);
  check("Node-RED laeuft weiter", node.exit === null, node.exit);
  check("genau eine Ausgangsnachricht, an Ausgang 2",
    debug.length === 1 && debug[0].nodeId === IDS.dbg2, debug.map((d) => d.name));
  const out = (debug[0] && debug[0].msg) || {};
  check("Fehlermeldung in msg.smtpEmail.error, Ack-Token erhalten",
    typeof (out.smtpEmail || {}).error === "string" && out.imap
      && out.imap.ackToken === "practice-ack-token-hostile",
    out.smtpEmail);
  check("keine Nachricht zugestellt",
    fixtures.auth.since(authMark).every((c) => c.messages.length === 0), "message delivered");
  check("kein Uncaught Exception im Runtime-Log",
    !/Uncaught Exception/i.test(runtime.log), "uncaught exception logged");

  const next = probe.mark();
  await probe.inject("plain");
  await probe.waitForOutput(next);
  await settle();
  debug = probe.debugSince(next);
  check("anschliessender normaler Versand gelingt ueber Ausgang 1",
    debug.length === 1 && debug[0].nodeId === IDS.dbg1, debug.map((d) => d.name));
  check("Admin-API antwortet weiterhin", (await runtime.api("GET", "/flows")).status === 200, "admin API down");
  check("Status von send A: sent 2, failed 1",
    probe.lastStatus(mark, IDS.sendA) === "sent 2, failed 1", probe.statusTexts(mark, IDS.sendA));
}

// Sends one attachment kind through send A and collects what came out and what
// the fixtures saw meanwhile.
async function sendAttachment({ probe, fixtures }, kind) {
  const mark = probe.mark();
  const authMark = fixtures.auth.mark();
  const webMark = fixtures.web.mark();
  await probe.inject(kind);
  await probe.waitForOutput(mark);
  await settle();
  const debug = probe.debugSince(mark);
  const out = (debug[0] && debug[0].msg) || {};
  const connections = fixtures.auth.since(authMark);
  return {
    kind,
    names: debug.map((d) => d.name),
    output: debug.length !== 1 ? 0 : debug[0].nodeId === IDS.dbg1 ? 1 : debug[0].nodeId === IDS.dbg2 ? 2 : 0,
    error: (out.smtpEmail || {}).error,
    ackToken: out.imap && out.imap.ackToken,
    connections,
    delivered: connections.flatMap((c) => c.messages).join("\n"),
    requests: fixtures.web.since(webMark),
  };
}

// The message must fail on output 2 with exactly this error, before any SMTP
// connection or HTTP request is made.
function checkRefused(check, result, expectedError) {
  const label = result.kind;
  check(`${label}: genau eine Ausgangsnachricht, an Ausgang 2`, result.output === 2, result.names);
  check(`${label}: Fehlermeldung "${expectedError}"`, result.error === expectedError, result.error);
  check(`${label}: Ack-Token erhalten`, result.ackToken === `practice-ack-token-${label}`, result.ackToken);
  check(`${label}: keine SMTP-Verbindung und kein HTTP-Abruf`,
    result.connections.length === 0 && result.requests.length === 0,
    { connections: result.connections.map((c) => c.verbs), requests: result.requests });
}

// Changes only the access settings of send A and waits for its restart.
async function deployAccess({ probe, report: { check }, fixtures }, sendAAccess, label) {
  const mark = probe.mark();
  const authMark = fixtures.auth.mark();
  await probe.deploy(buildFlows({
    acctPort: fixtures.auth.port,
    sendBName: "send B renamed",
    sendAAccess,
  }), "nodes");
  check(`${label}: send A startet neu und erreicht connected`,
    await probe.waitForStatus([IDS.sendA], "connected", mark, 20000)
      && sameJson(probe.statusTexts(mark, IDS.sendA), ["connecting", "connected"]),
    probe.statusTexts(mark, IDS.sendA));
  await settle();
  check(`${label}: send B bleibt unberuehrt, keine E-Mail, keine Ausgangsnachricht`,
    probe.statusRecords(mark, IDS.sendB).length === 0 && noMail(fixtures.auth.since(authMark))
      && probe.noOutputSince(mark),
    probe.statusTexts(mark, IDS.sendB));
}

async function attachmentSourcesClosed(ctx) {
  const { runtime, probe, report: { scenario, check }, pkg } = ctx;
  scenario(16, "Zusatz 2.0.0: Dateipfad und URL im Attachment an einem Node ohne Freigabe");
  attachmentDebugStart = runtime.events.debug.length;
  const html = (await runtime.api("GET", `/nodes/${pkg.name}/${encodeURIComponent("smtp-email send")}`,
    { accept: "text/html" })).text;
  check("Editor bietet die Checkboxen Files und URLs an",
    html.includes('id="node-input-allowFileAccess"') && html.includes('id="node-input-allowUrlAccess"'),
    "checkbox missing");
  check("beide Freigaben sind im Editor standardmaessig aus",
    /allowFileAccess:\s*{\s*value:\s*false\s*}/.test(html) && /allowUrlAccess:\s*{\s*value:\s*false\s*}/.test(html),
    "default is not false");
  const stored = (await runtime.api("GET", "/flows", { headers: { "Node-RED-API-Version": "v1" } })).json()
    .find((node) => node.id === IDS.sendA) || {};
  check("send A ist ohne Freigabe-Einstellung gespeichert, wie vor 2.0.0",
    !("allowFileAccess" in stored) && !("allowUrlAccess" in stored), Object.keys(stored));

  const mark = probe.mark();
  const node = runtime.current;
  checkRefused(check, await sendAttachment(ctx, "attfile"), FILE_REFUSED);
  checkRefused(check, await sendAttachment(ctx, "atturl"), URL_REFUSED);
  checkRefused(check, await sendAttachment(ctx, "atturlpath"), URL_REFUSED);
  checkRefused(check, await sendAttachment(ctx, "attnested"),
    "Attachment 1: content must be a string, a Buffer or a readable stream");
  check("Node-RED laeuft weiter", node.exit === null, node.exit);
  check("Status von send A: sent 2, failed 5",
    probe.lastStatus(mark, IDS.sendA) === "sent 2, failed 5", probe.statusTexts(mark, IDS.sendA));
}

async function fileAccessEnabled(ctx) {
  const { runtime, probe, report: { scenario, check } } = ctx;
  scenario(17, "Zusatz 2.0.0: Freigabe Files erlaubt Dateipfade, aber keine URLs");
  await deployAccess(ctx, FILES_ONLY, "Freigabe Files");
  const mark = probe.mark();
  const node = runtime.current;

  const file = await sendAttachment(ctx, "attfile");
  check("attfile: genau eine Ausgangsnachricht, an Ausgang 1", file.output === 1, file.names);
  check("attfile: eine Nachricht mit dem Inhalt der Datei als host-file.txt zugestellt",
    file.connections.length === 1 && file.connections[0].messages.length === 1
      && carries(file.delivered, HOST_FILE_BODY) && /filename="?host-file\.txt"?/.test(file.delivered),
    file.connections.map((c) => c.verbs));
  check("attfile: kein HTTP-Abruf", file.requests.length === 0, file.requests);

  checkRefused(check, await sendAttachment(ctx, "atturl"), URL_REFUSED);
  checkRefused(check, await sendAttachment(ctx, "attnul"), "Attachment 1: path must not contain null bytes");
  check("Node-RED laeuft nach dem Pfad mit Null-Byte weiter", node.exit === null, node.exit);
  check("kein Uncaught Exception im Runtime-Log",
    !/Uncaught Exception/i.test(runtime.log), "uncaught exception logged");
  check("Status von send A: sent 1, failed 2",
    probe.lastStatus(mark, IDS.sendA) === "sent 1, failed 2", probe.statusTexts(mark, IDS.sendA));
}

async function urlAccessEnabled(ctx) {
  const { probe, report: { scenario, check } } = ctx;
  scenario(18, "Zusatz 2.0.0: Freigabe URLs erlaubt URLs, aber keine Dateipfade");
  await deployAccess(ctx, URLS_ONLY, "Freigabe URLs");
  const mark = probe.mark();

  const href = await sendAttachment(ctx, "atturl");
  check("atturl: genau eine Ausgangsnachricht, an Ausgang 1", href.output === 1, href.names);
  check("atturl: genau ein GET auf /href mit dem Header aus httpHeaders",
    sameJson(href.requests, [{ method: "GET", url: "/href", probe: "practice" }]), href.requests);
  check("atturl: eine Nachricht mit der Antwort der URL zugestellt",
    href.connections.length === 1 && href.connections[0].messages.length === 1
      && carries(href.delivered, URL_BODY),
    href.connections.map((c) => c.verbs));

  const viaPath = await sendAttachment(ctx, "atturlpath");
  check("atturlpath: URL in path wird ebenfalls abgerufen und zugestellt",
    viaPath.output === 1 && sameJson(viaPath.requests.map((r) => r.url), ["/path"])
      && carries(viaPath.delivered, URL_BODY),
    { names: viaPath.names, requests: viaPath.requests });

  checkRefused(check, await sendAttachment(ctx, "attfile"), FILE_REFUSED);
  checkRefused(check, await sendAttachment(ctx, "atttls"), "Attachment 1: tls is not supported");
  check("Status von send A: sent 2, failed 2",
    probe.lastStatus(mark, IDS.sendA) === "sent 2, failed 2", probe.statusTexts(mark, IDS.sendA));
}

async function malformedEntryAndClosedAgain(ctx) {
  const { runtime, probe, report: { scenario, check }, fixtures, hostFile } = ctx;
  scenario(19, "Zusatz 2.0.0: fehlerhafter Eintrag und Rueckkehr zum Node ohne Freigabe");
  await deployAccess(ctx, {}, "ohne Freigabe");
  const mark = probe.mark();

  // The first entry is valid; nothing of the message may be sent.
  checkRefused(check, await sendAttachment(ctx, "attbad"), "Attachment 2 must be an object");
  checkRefused(check, await sendAttachment(ctx, "attfile"), FILE_REFUSED);

  const plain = await sendAttachment(ctx, "plain");
  check("anschliessender normaler Versand gelingt ueber Ausgang 1",
    plain.output === 1 && plain.connections.length === 1 && plain.connections[0].messages.length === 1,
    plain.names);
  check("Status von send A: sent 1, failed 2",
    probe.lastStatus(mark, IDS.sendA) === "sent 1, failed 2", probe.statusTexts(mark, IDS.sendA));

  const everyDelivered = fixtures.auth.connections.flatMap((c) => c.messages);
  check("der Inhalt der Datei wurde nur mit der Freigabe Files zugestellt (genau eine Nachricht)",
    everyDelivered.filter((data) => carries(data, HOST_FILE_BODY)).length === 1,
    everyDelivered.length);
  check("die URL wurde nur mit der Freigabe URLs abgerufen (genau zwei Abrufe)",
    sameJson(fixtures.web.requests.map((r) => r.url), ["/href", "/path"]), fixtures.web.requests);
  // Every refusal of scenarios 16 to 19: four, two, two and two.
  const errors = runtime.events.debug.slice(attachmentDebugStart)
    .map((entry) => String((entry.data || {}).msg))
    .map((text) => (/"error":"((?:[^"\\]|\\.)*)"/.exec(text) || [])[1]).filter(Boolean);
  check("keine der zehn Fehlermeldungen nennt den Dateipfad oder die URL",
    errors.length === 10 && errors.every((text) => !text.includes(hostFile) && !text.includes(fixtures.web.url)
      && !text.includes("host-file")),
    errors);
  check("Admin-API antwortet, kein Uncaught Exception im Runtime-Log",
    (await runtime.api("GET", "/flows")).status === 200 && !/Uncaught Exception/i.test(runtime.log),
    "runtime damaged");
}

async function addressObjectsAndMissingContent(ctx) {
  const { probe, report: { scenario, check } } = ctx;
  scenario(20, "Zusatz nach 4.0.0: Adressobjekte, Pfad mit Klammern und Attachment ohne Inhalt");
  await deployAccess(ctx, { ccValue: "recipients.copies[0]" }, "cc aus recipients.copies[0]");
  const mark = probe.mark();

  const sent = await sendAttachment(ctx, "addrobject");
  const everyRecipient = ["jane@example.invalid", "john@example.invalid", "copy@example.invalid"];
  check("addrobject: genau eine Ausgangsnachricht, an Ausgang 1", sent.output === 1, sent.names);
  check("addrobject: alle drei Empfaenger im Envelope",
    sent.connections.length === 1 && sameJson(sent.connections[0].rcptAccepted, everyRecipient),
    sent.connections.map((c) => c.rcptAccepted));
  check("addrobject: Header To und Cc nennen Name und Adressen",
    /^To: "Doe, Jane" <jane@example\.invalid>, john@example\.invalid\r?$/m.test(sent.delivered)
      && /^Cc: copy@example\.invalid\r?$/m.test(sent.delivered),
    sent.delivered.split("\r\n\r\n")[0]);
  check("addrobject: Ack-Token erhalten", sent.ackToken === "practice-ack-token-addrobject", sent.ackToken);

  checkRefused(check, await sendAttachment(ctx, "addrbad"),
    "Field cc must be an address string or an object with an address");
  checkRefused(check, await sendAttachment(ctx, "attmissing"), "Attachment 1: content is missing");
  check("Status von send A: sent 1, failed 2",
    probe.lastStatus(mark, IDS.sendA) === "sent 1, failed 2", probe.statusTexts(mark, IDS.sendA));
}

async function scannedEmailWithoutReplyTo(ctx) {
  const { probe, report: { scenario, check } } = ctx;
  scenario(21, "Zusatz nach 4.1.0: Mail nur mit Anhang und ohne Reply-To");
  await deployAccess(ctx, {}, "Standardbelegung");
  const mark = probe.mark();

  const sent = await sendAttachment(ctx, "scan");
  const headers = sent.delivered.split(/\r?\n\r?\n/)[0];
  check("scan: genau eine Ausgangsnachricht, an Ausgang 1", sent.output === 1, { names: sent.names, error: sent.error });
  check("scan: Reply-To nennt den Originalabsender, From bleibt der des Kontos",
    /^Reply-To: "Scanner, Office" <scanner@example\.invalid>\r?$/m.test(headers)
      && /^From: sender@example\.invalid\r?$/m.test(headers), headers);
  check("scan: Anhang als Teil einer multipart/mixed-Nachricht zugestellt",
    /^Content-Type: multipart\/mixed;/m.test(headers) && /filename=scan\.pdf/.test(sent.delivered)
      && carries(sent.delivered, "scan body"), sent.delivered.slice(0, 600));
  check("scan: Ack-Token erhalten", sent.ackToken === "practice-ack-token-scan", sent.ackToken);

  const plain = await sendAttachment(ctx, "plain");
  check("plain: vorhandenes Reply-To bleibt erhalten",
    plain.output === 1 && /^Reply-To: Reply Person <reply@example\.invalid>\r?$/m.test(plain.delivered),
    plain.delivered.split("\r\n\r\n")[0]);
  check("Status von send A: sent 2",
    probe.lastStatus(mark, IDS.sendA) === "sent 2", probe.statusTexts(mark, IDS.sendA));
}

// README.md and the node help warn about this, so it has to stay true.
async function completeAndCatchNodes({ probe, report: { scenario, check }, fixtures }) {
  scenario(22, "Zusatz nach 4.1.0: Complete-Node loest auch bei Fehlversand aus, Catch-Node nicht");
  await probe.deploy(buildFlows({
    acctPort: fixtures.auth.port, sendBName: "send B renamed", observers: true,
  }), "nodes");
  await settle();

  for (const [kind, output] of [["plain", IDS.dbg1], ["attbad", IDS.dbg2]]) {
    const mark = probe.mark();
    await probe.inject(kind);
    await waitUntil(() => probe.debugSince(mark).length >= 2, 15000);
    await settle();
    const debug = probe.debugSince(mark);
    const byNode = (id) => debug.filter((entry) => entry.nodeId === id);
    const names = debug.map((entry) => entry.name);
    const [completed] = byNode(IDS.dbgComplete);
    const smtp = (completed && completed.msg && completed.msg.smtpEmail) || {};

    check(`${kind}: eine Nachricht am erwarteten Ausgang und eine vom Complete-Node`,
      debug.length === 2 && byNode(output).length === 1 && byNode(IDS.dbgComplete).length === 1, names);
    check(`${kind}: der Catch-Node meldet nichts`, byNode(IDS.dbgCatch).length === 0, names);
    check(`${kind}: msg.smtpEmail am Complete-Node unterscheidet Erfolg und Fehler`,
      kind === "plain" ? Boolean(smtp.messageId) && smtp.error === undefined
        : smtp.error === "Attachment 2 must be an object" && smtp.messageId === undefined, smtp);
    check(`${kind}: Ack-Token liegt auch am Complete-Node an`,
      Boolean(completed) && completed.msg.imap.ackToken === `practice-ack-token-${kind}`, completed);
  }
}

async function burstSharesFewConnections(ctx) {
  const { probe, report: { scenario, check }, fixtures: { auth } } = ctx;
  scenario(23, `Zusatz nach 4.2.0: ${BURST_SIZE} Nachrichten auf einmal, hoechstens drei gleichzeitig`);
  await deployAccess(ctx, { name: "send A burst" }, "Standardbelegung");
  const mark = probe.mark();
  const authMark = auth.mark();
  auth.dataDelayMs = 150;
  auth.maxPendingConfirmations = 0;
  await probe.inject("burst");
  await waitUntil(() => probe.debugSince(mark).length >= BURST_SIZE, 20000);
  await settle();
  auth.dataDelayMs = 0;

  const debug = probe.debugSince(mark);
  const delivered = auth.since(authMark).flatMap((c) => c.messages);
  check("alle Nachrichten an Ausgang 1",
    debug.length === BURST_SIZE && debug.every((d) => d.nodeId === IDS.dbg1), debug.map((d) => d.name));
  check("jede Nachricht genau einmal zugestellt, mit einer Zahl als Betreff",
    sameJson(delivered.map((data) => Number((/^Subject: (\d+)\r?$/m.exec(data) || [])[1])).sort((a, b) => a - b),
      Array.from({ length: BURST_SIZE }, (_, index) => index)), delivered.length);
  check("jede Nachricht behaelt ihr eigenes Ack-Token",
    new Set(debug.map((d) => d.msg.imap.ackToken)).size === BURST_SIZE, debug.map((d) => d.msg.imap));
  check("der Server hatte nie mehr als drei Nachrichten gleichzeitig in Arbeit",
    auth.maxPendingConfirmations === 3, auth.maxPendingConfirmations);
  check(`Status von send A: sent ${BURST_SIZE}`,
    probe.lastStatus(mark, IDS.sendA) === `sent ${BURST_SIZE}`, probe.statusTexts(mark, IDS.sendA));
}

// Starts a send and returns once the server holds the message unconfirmed.
async function startSlowSend({ probe, fixtures: { auth } }) {
  auth.dataDelayMs = 1500;
  await probe.inject("plain");
  if (!await waitUntil(() => auth.pendingConfirmations === 1, 10000)) {
    throw new HarnessError("Der Testserver hat die Nachricht nicht erhalten");
  }
  auth.dataDelayMs = 0;
}

async function deployDuringSend(ctx) {
  const { probe, report: { scenario, check }, fixtures: { auth } } = ctx;
  scenario(24, "Zusatz nach 4.2.0: Deploy des Send-Nodes waehrend eines Versands");
  const mark = probe.mark();
  const authMark = auth.mark();
  await startSlowSend(ctx);
  await probe.deploy(buildFlows({
    acctPort: auth.port, sendBName: "send B renamed", sendAAccess: { name: "send A replaced" },
  }), "nodes");
  const [connection] = auth.since(authMark);
  check("der Deploy wartet, bis der Server die laufende Mail bestaetigt hat",
    connection.confirmed === 1, connection);
  check("send A erreicht danach connected",
    await probe.waitForStatus([IDS.sendA], "connected", mark, 20000), probe.statusTexts(mark, IDS.sendA));
  // Without waiting for the send, its result and status would arrive only now.
  await probe.waitForOutput(mark);
  await settle();
  const debug = probe.debugSince(mark);
  check("das Ergebnis kommt an Ausgang 1 an, mit Ack-Token",
    debug.length === 1 && debug[0].nodeId === IDS.dbg1
      && debug[0].msg.imap.ackToken === "practice-ack-token-plain", debug);
  check("der ersetzte Node ueberschreibt den Status des neuen nicht",
    sameJson(probe.statusTexts(mark, IDS.sendA), ["sending", "connecting", "connected"]),
    probe.statusTexts(mark, IDS.sendA));
}

async function shutdownDuringSend(ctx) {
  const { runtime, report: { scenario, check }, fixtures: { auth } } = ctx;
  scenario(25, "Zusatz nach 4.2.0: Node-RED wird waehrend eines Versands beendet");
  const authMark = auth.mark();
  await startSlowSend(ctx);
  const node = runtime.current;
  runtime.closeComms();
  await runtime.stop();
  const [connection] = auth.since(authMark);
  check("Node-RED beendet sich erst, nachdem der Server die Mail bestaetigt hat",
    connection.confirmed === 1, connection);
  check("Node-RED beendet sich selbst, ohne Fehler im Log",
    node.exit.code === 0 && !/\[error\]|Close timed out/i.test(node.log), { exit: node.exit });
  await runtime.start();
  await runtime.openComms();
}

const SCENARIOS = [
  restartSharesOneProbe,
  editorAndRegistry,
  fullDeploy,
  modifiedNodesDeploy,
  wrongPassword,
  correctedPassword,
  partialDelivery,
  allRecipientsRejected,
  serverWithoutAuth,
  relayWithoutCredentials,
  tlsProtocolError,
  missingGreeting,
  backToConnectedWithoutSecrets,
  addressWithWhitespace,
  hostileAttachmentField,
  attachmentSourcesClosed,
  fileAccessEnabled,
  urlAccessEnabled,
  malformedEntryAndClosedAgain,
  addressObjectsAndMissingContent,
  scannedEmailWithoutReplyTo,
  completeAndCatchNodes,
  burstSharesFewConnections,
  deployDuringSend,
  shutdownDuringSend,
];

// ctx: { runtime, probe, report, fixtures: { auth, relay, silent, web }, hostFile,
//        pkg: { name, version, installedDir, packedDir, packedFiles } }
async function runScenarios(ctx) {
  await deployPracticeFlow(ctx);
  for (const run of SCENARIOS) {
    await run(ctx);
  }
}

// Control run against the last combination known to show the defects behind
// scenarios 14 to 17. Here the defects must be visible: that is what proves
// these scenarios can fail.
async function runControl(ctx) {
  const { runtime, probe, report, fixtures } = ctx;
  await deployPracticeFlow(ctx);

  report.scenario("K1", "Kontrolle zu Szenario 14: Adresse mit Leerraum vor Domain-Punkt");
  let mark = probe.mark();
  const authMark = fixtures.auth.mark();
  await probe.inject("addr");
  await probe.waitForOutput(mark);
  await settle();
  const rcpt = fixtures.auth.since(authMark).flatMap((c) => [...c.rcptAccepted, ...c.rcptRejected]);
  report.check("Kontrollstand kuerzt die Domain (Fehler sichtbar)",
    sameJson(rcpt, ["ceo@victim.example"]), rcpt);

  report.scenario("K2", "Kontrolle zu Szenario 15: Attachment-Feld, das sich nicht in Text wandeln laesst");
  mark = probe.mark();
  const node = runtime.current;
  await probe.inject("hostile");
  await waitUntil(() => node.exit !== null, 12000);
  await settle();
  report.check("Kontrollstand: der Node-RED-Prozess beendet sich", node.exit !== null,
    { exit: node.exit, debug: probe.debugSince(mark).map((d) => d.name) });
  report.check("Runtime-Log nennt Uncaught Exception",
    /Uncaught Exception/i.test(runtime.log), runtime.log.split("\n").slice(-8));
  report.check("keine Ausgangsnachricht vor dem Abbruch",
    probe.noOutputSince(mark), probe.debugSince(mark).map((d) => d.name));
  report.note("exit", node.exit);
  report.note("logTail",
    runtime.log.split("\n").filter((line) => /Uncaught|TypeError|toString/.test(line)).slice(0, 4));

  // K2 ended the runtime. Start it again with the stored flow for the
  // attachment controls.
  runtime.closeComms();
  const restart = probe.mark();
  await runtime.start();
  await runtime.openComms();
  if (!await probe.waitForStatus(BOTH, "connected", restart, 25000)) {
    throw new HarnessError("Der Kontrollstand hat nach dem Neustart connected nicht erreicht");
  }
  await settle();

  report.scenario("K3", "Kontrolle zu Szenario 16: Dateipfad im Attachment ohne Freigabe");
  const file = await sendAttachment(ctx, "attfile");
  report.check("Kontrollstand stellt den Inhalt der Datei des Hosts zu (Fehler sichtbar)",
    file.output === 1 && carries(file.delivered, HOST_FILE_BODY), { names: file.names, error: file.error });

  report.scenario("K4", "Kontrolle zu Szenario 16: URL im Attachment ohne Freigabe");
  const href = await sendAttachment(ctx, "atturl");
  report.check("Kontrollstand ruft die URL ab und stellt die Antwort zu (Fehler sichtbar)",
    href.output === 1 && sameJson(href.requests.map((r) => r.url), ["/href"]) && carries(href.delivered, URL_BODY),
    { names: href.names, requests: href.requests, error: href.error });

  report.scenario("K5", "Kontrolle zu Szenario 17: Null-Byte im Dateipfad");
  mark = probe.mark();
  const second = runtime.current;
  const logStart = runtime.log.length;
  await probe.inject("attnul");
  await waitUntil(() => second.exit !== null, 12000);
  await settle();
  report.check("Kontrollstand: der Node-RED-Prozess beendet sich", second.exit !== null,
    { exit: second.exit, debug: probe.debugSince(mark).map((d) => d.name) });
  report.check("Runtime-Log nennt Uncaught Exception",
    /Uncaught Exception/i.test(runtime.log.slice(logStart)), runtime.log.split("\n").slice(-8));
  report.check("keine Ausgangsnachricht vor dem Abbruch",
    probe.noOutputSince(mark), probe.debugSince(mark).map((d) => d.name));
}

module.exports = {
  createProbe,
  createReport,
  deployPracticeFlow,
  listFiles,
  runControl,
  runScenarios,
};
