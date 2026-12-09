"use strict";

// Node-RED practice test for this package, see docs/RELEASING.md.
//
//   node scripts/practice-test/run.js [--node-red <version>] [--serve | --control]
//
// Packs the working tree with `npm pack`, installs Node-RED and the tarball
// into a temporary directory outside the repository, drives the runtime
// through the admin API and the comms websocket against in-process SMTP and
// HTTP fixtures on 127.0.0.1, then stops everything and removes the directory.
// Placeholder data only; nothing is delivered anywhere.
//
// This is a release check and deliberately not part of `npm test`: keep the
// file names in this directory clear of the `node --test` patterns
// (*.test.js, *-test.js, *_test.js, test-*.js, test.js, test/).

const { execFileSync, spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { HOST_FILE_BODY, startHttpFixture, startSilentFixture, startSmtpFixture } = require("./fixtures");
const { HarnessError, NodeRedRuntime, waitUntil } = require("./runtime");
const { createTestCertificate } = require("./tls-material");
const {
  createProbe,
  createReport,
  deployPracticeFlow,
  listFiles,
  runControl,
  runScenarios,
} = require("./scenarios");

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const writeJson = (file, value) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);

const REPO_ROOT = fs.realpathSync(path.resolve(__dirname, "..", ".."));
const PACKAGE = readJson(path.join(REPO_ROOT, "package.json"));

// Last published combination that still shows the defects covered by
// scenarios 14 to 17. --control installs it and expects to see them.
const CONTROL = Object.freeze({ packageVersion: "1.0.2", nodemailerVersion: "10.2.1" });

// What Node-RED's palette manager passes to `npm install`.
const PALETTE_INSTALL_FLAGS = Object.freeze([
  "--no-audit", "--no-update-notifier", "--no-fund",
  "--save", "--save-prefix=~", "--omit=dev", "--engine-strict",
]);

const NPM_TIMEOUT_MS = 10 * 60 * 1000;
const SCENARIO_TIMEOUT_MS = 8 * 60 * 1000;
const SERVE_TIMEOUT_MS = 30 * 60 * 1000;

const USAGE = `Aufruf: node scripts/practice-test/run.js [Optionen]

Packt den Arbeitsbaum mit npm pack, installiert Node-RED und das Tarball in ein
temporaeres Verzeichnis ausserhalb des Repositories und prueft das Paket dort
gegen lokale SMTP- und HTTP-Testserver auf 127.0.0.1. Am Ende werden alle
Testdienste beendet und das Verzeichnis entfernt.

Optionen:
  --node-red <version>  Node-RED-Version oder dist-tag fuer npm (Standard: latest)
  --serve               Runtime mit dem Testflow starten und fuer die
                        Editor-Pruefung im Browser offen halten (Ende: Strg+C)
  --control             Kontrolllauf statt Arbeitsbaum: Paket ${CONTROL.packageVersion} mit
                        Nodemailer ${CONTROL.nodemailerVersion} aus der Registry. Die Fehler,
                        die die Szenarien 14 bis 17 abdecken, muessen dort sichtbar sein.
  --json <datei>        Ergebnis zusaetzlich als JSON schreiben
  --keep                temporaeres Verzeichnis mit Logs nicht loeschen
  --help                diese Hilfe

Exitcode: 0 = alle Pruefungen bestanden, 1 = Pruefung fehlgeschlagen, Abbruch
oder Fehler beim Aufbau der Testumgebung.

Braucht Zugriff auf die npm-Registry und openssl fuer das kurzlebige Testzertifikat. Gehoert nicht zu npm test.
`;

class UsageError extends Error {}
class Interrupted extends HarnessError {}

function say(line = "") {
  process.stdout.write(`${line}\n`);
}

// A reader that went away (for example `| head`) must not end the run early.
process.stdout.on("error", () => {});

function parseArgs(argv) {
  const options = { nodeRed: "latest", mode: "test", keep: false, json: null, help: false };
  const rest = [...argv];

  while (rest.length > 0) {
    const arg = rest.shift();
    const split = arg.startsWith("--") ? arg.indexOf("=") : -1;
    const flag = split === -1 ? arg : arg.slice(0, split);
    const inline = split === -1 ? undefined : arg.slice(split + 1);
    const value = () => {
      const given = inline !== undefined ? inline : rest.shift();
      if (given === undefined || given === "" || (inline === undefined && given.startsWith("-"))) {
        throw new UsageError(`${flag} braucht einen Wert`);
      }
      return given;
    };
    const noValue = () => {
      if (inline !== undefined) {
        throw new UsageError(`${flag} nimmt keinen Wert`);
      }
    };
    const setMode = (mode) => {
      noValue();
      if (options.mode !== "test" && options.mode !== mode) {
        throw new UsageError("--serve und --control schliessen sich aus");
      }
      options.mode = mode;
    };

    if (flag === "--node-red") {
      options.nodeRed = value();
    } else if (flag === "--json") {
      options.json = path.resolve(value());
    } else if (flag === "--serve") {
      setMode("serve");
    } else if (flag === "--control") {
      setMode("control");
    } else if (flag === "--keep") {
      noValue();
      options.keep = true;
    } else if (flag === "--help" || flag === "-h") {
      noValue();
      options.help = true;
    } else {
      throw new UsageError(`Unbekannte Option: ${arg}`);
    }
  }

  if (!/^[\w.^~*-]+$/.test(options.nodeRed)) {
    throw new UsageError(`--node-red erwartet eine Version oder einen dist-tag, nicht "${options.nodeRed}"`);
  }
  if (options.json && options.mode === "serve") {
    throw new UsageError("--json passt nicht zu --serve");
  }
  if (options.json && !fs.existsSync(path.dirname(options.json))) {
    throw new UsageError(`Verzeichnis fuer --json fehlt: ${path.dirname(options.json)}`);
  }
  return options;
}

function isInside(parent, child) {
  const relative = path.relative(parent, child);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function createSession(options) {
  return {
    options,
    report: createReport(say),
    workDir: null,
    runtime: null,
    fixtures: [],
    // Every child process that is still running.
    children: new Set(),
    closed: false,
  };
}

function track(session, child) {
  session.children.add(child);
  const forget = () => session.children.delete(child);
  child.once("exit", forget);
  child.once("error", forget);
}

// Runs npm quietly; its output is only shown when it fails.
function npm(session, args, cwd) {
  const label = `npm ${args.join(" ")}`;
  return new Promise((resolve, reject) => {
    if (session.closed) {
      reject(new HarnessError(`${label}: nicht mehr gestartet, der Lauf wird beendet`));
      return;
    }
    const stdio = ["ignore", "pipe", "pipe"];
    let child;
    if (process.platform === "win32") {
      // npm is a .cmd shim on Windows and needs a shell. Not tested there.
      const quoted = args.map((arg) => (/[\s"^&|<>]/.test(arg) ? `"${arg.replace(/"/g, '""')}"` : arg));
      child = spawn(["npm", ...quoted].join(" "), { cwd, stdio, shell: true });
    } else {
      child = spawn("npm", args, { cwd, stdio });
    }
    track(session, child);

    let output = "";
    let timedOut = false;
    const collect = (chunk) => {
      output += chunk.toString("utf8");
    };
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, NPM_TIMEOUT_MS);
    child.once("error", (error) => {
      clearTimeout(timer);
      reject(new HarnessError(`${label} liess sich nicht starten: ${error.message}`));
    });
    child.once("close", (code, signal) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve(output);
      } else if (timedOut) {
        reject(new HarnessError(`${label}: Zeitlimit von ${NPM_TIMEOUT_MS / 60000} Minuten ueberschritten`));
      } else {
        const tail = output.trimEnd().split("\n").slice(-40).join("\n");
        reject(new HarnessError(`${label} endete mit ${code === null ? signal : `Exitcode ${code}`}\n${tail}`));
      }
    });
  });
}

// Packs the working tree outside the repository and unpacks the result once
// so the scenarios can compare it with what npm installs.
async function packTarball(session) {
  const artifactDir = path.join(session.workDir, "artifact");
  fs.mkdirSync(artifactDir);
  say("npm pack ...");
  await npm(session, ["pack", "--pack-destination", artifactDir], REPO_ROOT);
  const tarballs = fs.readdirSync(artifactDir).filter((name) => name.endsWith(".tgz"));
  if (tarballs.length !== 1) {
    throw new HarnessError(`npm pack hat ${tarballs.length} Tarballs erzeugt, erwartet war genau eins`);
  }
  const file = path.join(artifactDir, tarballs[0]);
  const bytes = fs.readFileSync(file);
  const extractDir = path.join(artifactDir, "extracted");
  fs.mkdirSync(extractDir);
  try {
    execFileSync("tar", ["-xzf", file, "-C", extractDir], { stdio: "pipe" });
  } catch (error) {
    throw new HarnessError(`Das Tarball liess sich nicht mit tar entpacken: ${error.message}`);
  }
  const dir = path.join(extractDir, "package");
  const packed = {
    file,
    name: tarballs[0],
    size: bytes.length,
    // Same digests npm prints as shasum and integrity.
    shasum: crypto.createHash("sha1").update(bytes).digest("hex"),
    integrity: `sha512-${crypto.createHash("sha512").update(bytes).digest("base64")}`,
    dir,
    files: listFiles(dir),
    manifest: readJson(path.join(dir, "package.json")),
  };
  say(`  ${packed.name}: ${packed.size} Bytes, ${packed.files.length} Dateien`);
  say(`  shasum:    ${packed.shasum}`);
  say(`  integrity: ${packed.integrity}`);
  return packed;
}

async function installNodeRed(session, spec) {
  const dir = path.join(session.workDir, "runtime");
  fs.mkdirSync(dir);
  writeJson(path.join(dir, "package.json"), { name: "practice-runtime", version: "0.0.0", private: true });
  say(`npm install node-red@${spec} ...`);
  await npm(session, ["install", "--no-audit", "--no-fund", "--no-update-notifier", `node-red@${spec}`], dir);
  const { version } = readJson(path.join(dir, "node_modules", "node-red", "package.json"));
  say(`  Node-RED ${version}`);
  return { version, redJs: path.join(dir, "node_modules", "node-red", "red.js") };
}

// Installs the package into a fresh user directory the way the palette
// manager does. `overrides` pins a dependency for the control run.
async function installPackage(session, { spec, label, overrides }) {
  const dir = path.join(session.workDir, "userdir");
  fs.mkdirSync(dir);
  writeJson(path.join(dir, "package.json"), {
    name: "node-red-project",
    description: "practice test user directory",
    version: "0.0.1",
    private: true,
    ...(overrides ? { overrides } : {}),
  });
  say(`npm install ${label} ...`);
  await npm(session, ["install", ...PALETTE_INSTALL_FLAGS, "--", spec], dir);
  const installedDir = path.join(dir, "node_modules", ...PACKAGE.name.split("/"));
  const manifest = readJson(path.join(installedDir, "package.json"));
  const nodemailerManifest = [installedDir, dir]
    .map((base) => path.join(base, "node_modules", "nodemailer", "package.json"))
    .find((file) => fs.existsSync(file));
  if (!nodemailerManifest) {
    throw new HarnessError("Nodemailer wurde nicht mit dem Paket installiert");
  }
  return {
    dir,
    installedDir,
    version: manifest.version,
    nodemailerRange: (manifest.dependencies || {}).nodemailer,
    nodemailerVersion: readJson(nodemailerManifest).version,
  };
}

function lockedNodemailerVersion() {
  try {
    return readJson(path.join(REPO_ROOT, "package-lock.json")).packages["node_modules/nodemailer"].version;
  } catch {
    return null;
  }
}

// Builds the whole test environment and returns the context for the scenarios.
async function setUp(session, meta) {
  const { options } = session;
  const workDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "smtp-email-practice-")));
  session.workDir = workDir;
  if (isInside(REPO_ROOT, workDir)) {
    throw new HarnessError(
      `Das temporaere Verzeichnis ${workDir} liegt im Repository. TMPDIR auf ein Verzeichnis ausserhalb setzen.`);
  }
  say(`Praxistest ${PACKAGE.name}`);
  say(`Arbeitsverzeichnis: ${workDir}`);

  let packed = null;
  let install;
  if (options.mode === "control") {
    const spec = `${PACKAGE.name}@${CONTROL.packageVersion}`;
    say(`Kontrolllauf: ${spec} mit Nodemailer ${CONTROL.nodemailerVersion} aus der Registry`);
    install = { spec, label: spec, overrides: { nodemailer: CONTROL.nodemailerVersion } };
  } else {
    packed = await packTarball(session);
    install = { spec: packed.file, label: packed.name };
    meta.tarball = {
      name: packed.name,
      size: packed.size,
      shasum: packed.shasum,
      integrity: packed.integrity,
      files: packed.files.length,
    };
  }

  const nodeRed = await installNodeRed(session, options.nodeRed);
  const installed = await installPackage(session, install);
  const locked = options.mode === "control" ? null : lockedNodemailerVersion();
  say(`  Paket ${installed.version} mit Nodemailer ${installed.nodemailerVersion}`
    + ` (Bereich ${installed.nodemailerRange}${locked ? `, Lockfile des Repositories: ${locked}` : ""})`);
  Object.assign(meta, {
    nodeRedVersion: nodeRed.version,
    packageVersion: installed.version,
    nodemailerVersion: installed.nodemailerVersion,
    nodemailerRange: installed.nodemailerRange,
  });

  if (options.mode === "control") {
    if (installed.version !== CONTROL.packageVersion || installed.nodemailerVersion !== CONTROL.nodemailerVersion) {
      throw new HarnessError("Der Kontrollstand liess sich nicht herstellen: installiert wurden Paket "
        + `${installed.version} und Nodemailer ${installed.nodemailerVersion}`);
    }
  } else if (installed.version !== packed.manifest.version) {
    throw new HarnessError(
      `Installiert wurde Version ${installed.version}, das Tarball enthaelt ${packed.manifest.version}`);
  }

  const fixtures = {};
  const open = async (name, starting) => {
    fixtures[name] = await starting;
    session.fixtures.push(fixtures[name]);
  };
  const certificate = createTestCertificate(workDir);
  await open("auth", startSmtpFixture({ mode: "auth", certificate }));
  await open("relay", startSmtpFixture({ mode: "noauth", certificate }));
  await open("silent", startSilentFixture());
  await open("web", startHttpFixture());
  // A file of this host that attachment entries try to send.
  const hostFile = path.join(workDir, "host-file.txt");
  fs.writeFileSync(hostFile, HOST_FILE_BODY);

  const runtime = await NodeRedRuntime.create({
    redJs: nodeRed.redJs,
    userDir: installed.dir,
    logPath: path.join(workDir, "node-red.log"),
    certPath: certificate.certPath,
    track: (child) => track(session, child),
  });
  session.runtime = runtime;
  // cleanUp() may have run while this was waiting; it could not see the runtime yet.
  if (session.closed) {
    throw new HarnessError("Node-RED nicht mehr gestartet, der Lauf wird beendet");
  }
  const settings = await runtime.start();
  if (settings.version !== nodeRed.version) {
    throw new HarnessError(`Es laeuft Node-RED ${settings.version}, installiert wurde ${nodeRed.version}`);
  }
  await runtime.openComms();
  say(`\nNode-RED ${nodeRed.version} auf Node.js ${process.version} (${meta.platform}), `
    + `Paket ${installed.version}, Nodemailer ${installed.nodemailerVersion}`);

  return {
    runtime,
    probe: createProbe(runtime),
    report: session.report,
    fixtures,
    hostFile,
    pkg: {
      name: PACKAGE.name,
      version: installed.version,
      installedDir: installed.installedDir,
      packedDir: packed && packed.dir,
      packedFiles: packed && packed.files,
    },
  };
}

function withTimeout(promise, ms, message) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new HarnessError(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Keeps runtime and fixtures up for a manual look at the editor.
async function serve(session, stop) {
  const { runtime } = session;
  say(`\nEditor bereit: http://127.0.0.1:${runtime.port}/`);
  say("  Der Flow \"Practice\" ist deployt; seine Inject-Nodes erreichen nur die lokalen Testserver.");
  say(`  Beenden mit Strg+C. Ohne Abbruch endet der Lauf nach ${SERVE_TIMEOUT_MS / 60000} Minuten von selbst.`);
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve("timeout"), SERVE_TIMEOUT_MS);
  });
  const reason = await Promise.race([stop, timeout, runtime.current.exited.then(() => "exit")]);
  clearTimeout(timer);
  if (reason === "exit") {
    throw new HarnessError("Node-RED hat sich unerwartet beendet");
  }
  say(reason === "timeout" ? "\nZeitlimit erreicht." : `\n${reason} empfangen.`);
}

// The run stopped before all scenarios were through: the environment could not
// be built, Node-RED died, or the run was interrupted.
function reportFailure(session, error) {
  say("");
  if (error instanceof HarnessError) {
    say(`ABBRUCH: ${error.message}`);
  } else {
    say(`ABBRUCH: ${error && error.stack ? error.stack : error}`);
  }
  if (session.runtime && session.runtime.log && !(error instanceof Interrupted)) {
    say("--- letzte Zeilen des Node-RED-Logs ---");
    say(session.runtime.log.trimEnd().split("\n").slice(-25).join("\n"));
  }
}

// Prints the totals, writes the optional JSON result and says whether the run passed.
function summarize(session, meta, failure) {
  const { report, options } = session;
  const totals = report.totals();
  if (totals.checks > 0) {
    say(`\n${totals.scenarios} Szenarien, ${totals.checks} Einzelpruefungen, ${totals.failed} fehlgeschlagen`);
    report.scenarios.forEach((scenario, index) => {
      const bad = scenario.checks.filter((check) => !check.pass).length;
      // A run that stopped early did so inside the scenario it had started last.
      const cutShort = Boolean(failure) && index === report.scenarios.length - 1;
      const verdict = [
        bad > 0 ? `${bad} FEHLER` : !cutShort && "bestanden",
        cutShort && "abgebrochen",
      ].filter(Boolean).join(", ");
      say(`  [${scenario.id}] ${verdict} (${scenario.checks.length}) ${scenario.title}`);
    });
    if (failure) {
      say(`  Der Lauf endete vorzeitig in Szenario [${report.scenarios.at(-1).id}].`);
    }
  }
  const passed = !failure && totals.checks > 0 && totals.failed === 0;
  if (options.json) {
    writeJson(options.json, {
      meta,
      passed,
      error: failure ? String(failure.message || failure) : undefined,
      totals,
      scenarios: report.scenarios,
    });
    say(`Ergebnis geschrieben: ${options.json}`);
  }
  return passed;
}

// Stops everything this run started. Returns false if something is left over.
async function cleanUp(session) {
  session.closed = true;
  session.report.close();
  let clean = true;

  if (session.runtime) {
    await session.runtime.dispose().catch(() => {});
  }
  await Promise.all(session.fixtures.map((fixture) => fixture.close()));
  const allGone = () => session.children.size === 0;
  if (!allGone()) {
    for (const child of session.children) {
      child.kill("SIGTERM");
    }
    if (!await waitUntil(allGone, 5000)) {
      for (const child of session.children) {
        child.kill("SIGKILL");
      }
      clean = await waitUntil(allGone, 5000);
    }
  }
  say(clean ? "\nTestdienste beendet." : "\nWARNUNG: Nicht alle gestarteten Prozesse liessen sich beenden.");

  if (session.workDir && session.options.keep) {
    say(`Arbeitsverzeichnis bleibt erhalten: ${session.workDir}`);
  } else if (session.workDir) {
    try {
      fs.rmSync(session.workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      say("Arbeitsverzeichnis entfernt.");
    } catch (error) {
      clean = false;
      say(`WARNUNG: Arbeitsverzeichnis liess sich nicht entfernen: ${session.workDir} (${error.message})`);
    }
  }
  return clean;
}

// Ends the process once stdout is flushed. Abandoned waits of an aborted run
// must not keep it alive.
function exit(code) {
  process.exitCode = code;
  process.stdout.write("", () => process.exit(code));
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    if (!(error instanceof UsageError)) {
      throw error;
    }
    process.stderr.write(`${error.message}\n\n${USAGE}`);
    process.exitCode = 1;
    return;
  }
  if (options.help) {
    say(USAGE.trimEnd());
    return;
  }
  if (typeof WebSocket !== "function" || typeof fetch !== "function") {
    process.stderr.write(`Der Praxistest braucht Node.js 22 oder neuer, es laeuft ${process.version}.\n`);
    process.exitCode = 1;
    return;
  }

  const session = createSession(options);
  const meta = {
    mode: options.mode,
    date: new Date().toISOString(),
    nodeVersion: process.version,
    platform: `${os.platform()} ${os.arch()}`,
    nodeRedRequested: options.nodeRed,
  };

  // Last resort: nothing this run started may outlive it.
  process.on("exit", () => {
    for (const child of session.children) {
      try {
        child.kill("SIGKILL");
      } catch {
        // already gone
      }
    }
  });
  const fatal = async (error) => {
    say(`\nUnerwarteter Fehler: ${error && error.stack ? error.stack : error}`);
    await cleanUp(session).catch(() => {});
    exit(1);
  };
  process.once("uncaughtException", fatal);
  process.once("unhandledRejection", fatal);

  // The first SIGINT or SIGTERM ends the run in order; further ones are ignored.
  let signalSeen = false;
  const stop = new Promise((resolve) => {
    for (const name of ["SIGINT", "SIGTERM"]) {
      process.on(name, () => {
        if (!signalSeen) {
          signalSeen = true;
          resolve(name);
        }
      });
    }
  });
  const interrupted = stop.then((name) => {
    throw new Interrupted(`Abbruch durch ${name}`);
  });
  interrupted.catch(() => {});
  // The losing side of the race keeps running until cleanUp() stops it.
  const abortable = (promise) => {
    promise.catch(() => {});
    return Promise.race([promise, interrupted]);
  };

  let failure = null;
  let passed = false;
  try {
    const context = await abortable(setUp(session, meta));
    if (options.mode === "serve") {
      await abortable(deployPracticeFlow(context));
      await serve(session, stop);
      passed = true;
    } else {
      const run = options.mode === "control" ? runControl : runScenarios;
      await abortable(withTimeout(run(context), SCENARIO_TIMEOUT_MS,
        `Die Szenarien haben das Zeitlimit von ${SCENARIO_TIMEOUT_MS / 60000} Minuten ueberschritten`));
    }
  } catch (error) {
    failure = error;
  }

  session.report.close();
  if (failure) {
    reportFailure(session, failure);
  }
  if (options.mode !== "serve") {
    passed = summarize(session, meta, failure);
  }
  const clean = await cleanUp(session);
  // A run that leaves something behind did not do its job either.
  const ok = passed && clean;
  if (options.mode !== "serve") {
    say(ok ? "ERGEBNIS: bestanden" : "ERGEBNIS: NICHT bestanden");
  }
  exit(ok ? 0 : 1);
}

main();
