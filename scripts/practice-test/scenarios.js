"use strict";

// Scenario catalogue of the Node-RED practice test. Scenarios 1 to 13 follow
// the list in docs/PROJECT_STATUS.md; 14 and 15 are regression cases added for
// release 1.0.3. They run in this order against one runtime and build on each
// other: later ones rely on the flow, the stored credentials and the send
// counters left by earlier ones.

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const { FIXTURE_USER, FIXTURE_PASS } = require("./fixtures");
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
  inj: Object.freeze({
    partial: "a1b2c3d4e5f60011",
    rejectall: "a1b2c3d4e5f60012",
    addr: "a1b2c3d4e5f60013",
    hostile: "a1b2c3d4e5f60014",
    plain: "a1b2c3d4e5f60015",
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
function buildFlows({ acctPort, secure = false, credentials, sendBName = "send B" }) {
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

  const sendNode = (id, name, y) => ({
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
    x: 560,
    y,
    wires: [[IDS.dbg1], [IDS.dbg2]],
  });

  const func = [
    "const kind = msg.payload;",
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
    "} else if (kind === 'hostile') {",
    "  msg.recipients = { to: 'accepted@example.invalid' };",
    "  msg.email.attachments = JSON.parse('[{\"filename\":\"a.txt\",\"contentTransferEncoding\":{\"toString\":1},\"content\":\"a\"}]');",
    "} else {",
    "  msg.recipients = { to: 'accepted@example.invalid' };",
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
    sendNode(IDS.sendA, "send A", 120),
    sendNode(IDS.sendB, sendBName, 220),
    debugNode(IDS.dbg1, "out1", 100),
    debugNode(IDS.dbg2, "out2", 160),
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
async function deployPracticeFlow({ probe, fixtures }) {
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
  check("die Pruefung authentifiziert sich mit den gespeicherten Credentials",
    conns.length > 0 && conns.every((c) => c.authenticated && c.authAttempts === 1),
    conns.map((c) => c.authAttempts));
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
  check("eine authentifizierte Verbindung liefert genau eine Nachricht",
    conns.length === 1 && sent.authenticated === true && sent.messages.length === 1,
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
];

// ctx: { runtime, probe, report, fixtures: { auth, relay, silent },
//        pkg: { name, version, installedDir, packedDir, packedFiles } }
async function runScenarios(ctx) {
  await deployPracticeFlow(ctx);
  for (const run of SCENARIOS) {
    await run(ctx);
  }
}

// Control run against the last combination known to show the defects behind
// scenarios 14 and 15. Here the defects must be visible: that is what proves
// the two scenarios can fail.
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
}

module.exports = {
  createProbe,
  createReport,
  deployPracticeFlow,
  listFiles,
  runControl,
  runScenarios,
};
