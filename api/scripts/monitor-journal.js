const fs = require("node:fs");
const path = require("node:path");
const { randomUUID, createHash } = require("node:crypto");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function writeNew(file, value) {
  const fd = fs.openSync(file, "wx", 0o600);
  try { fs.writeFileSync(fd, JSON.stringify(value, null, 2)); fs.fsyncSync(fd); }
  finally { fs.closeSync(fd); }
}
function replace(file, value) {
  const temp = `${file}.${randomUUID()}.tmp`;
  writeNew(temp, value);
  fs.renameSync(temp, file);
}

class MonitorJournal {
  constructor(directory) {
    this.directory = directory;
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    this.lockPath = path.join(directory, "active-run.json");
  }
  begin(mode = "due") {
    if (!["due", "full", "discovery", "assets"].includes(mode)) throw new Error("Invalid monitoring mode.");
    const run = { id: randomUUID(), startedAt: new Date().toISOString(), mode };
    try { writeNew(this.lockPath, run); }
    catch (error) {
      if (error.code === "EEXIST") throw new Error("A monitoring run is already active. Resolve it before starting another.", { cause: error });
      throw error;
    }
    return run;
  }
  requireRun(id) {
    const active = JSON.parse(fs.readFileSync(this.lockPath, "utf8"));
    if (!UUID.test(id || "") || active.id !== id) throw new Error("Invalid monitoring run ID.");
    return active;
  }
  end(id) {
    this.requireRun(id);
    if (fs.existsSync(path.join(this.directory, "sending.lock"))) throw new Error("A write is in progress; do not end this run.");
    fs.unlinkSync(this.lockPath);
  }
  file(key) {
    if (!UUID.test(key || "")) throw new Error("Invalid request key.");
    return path.join(this.directory, `${key}.json`);
  }
  entries() {
    return fs.readdirSync(this.directory).filter(name => UUID.test(name.replace(/\.json$/, "")) && name.endsWith(".json"))
      .map(name => JSON.parse(fs.readFileSync(path.join(this.directory, name), "utf8")));
  }
  stage(run, endpoint, body) {
    this.requireRun(run);
    const serialized = JSON.stringify(body);
    const fingerprint = createHash("sha256").update(endpoint + "\n" + serialized).digest("hex");
    const entries = this.entries();
    const prior = entries.find(entry => entry.fingerprint === fingerprint);
    if (prior) {
      if (endpoint === "/api/v1/monitoring/checks" && prior.run !== run)
        throw new Error("This check matches an older run. Reassess its next check and notes before recording a new check.");
      return prior;
    }
    if (entries.some(entry => entry.state === "pending")) throw new Error("Resolve the pending request before staging another write.");
    const entry = { key: randomUUID(), run, endpoint, body, fingerprint, state: "pending", stagedAt: new Date().toISOString() };
    writeNew(this.file(entry.key), entry);
    return entry;
  }
  async send(run, key, request) {
    this.requireRun(run);
    // Prevent concurrent sends/refresh-token rotation even within one run.
    const sendLock = path.join(this.directory, "sending.lock");
    const fd = fs.openSync(sendLock, "wx", 0o600);
    try {
      const entry = JSON.parse(fs.readFileSync(this.file(key), "utf8"));
      if (entry.state !== "pending") return entry;
      const result = await request(entry.endpoint, entry.body, entry.key);
      if (result.status >= 200 && result.status < 300) {
        entry.state = "completed";
        entry.response = result.body;
      } else if (result.status >= 400 && result.status < 500 && ![401, 408, 429].includes(result.status)) {
        entry.state = "blocked";
        entry.status = result.status;
      } else {
        throw new Error(`Request outcome uncertain (HTTP ${result.status}); retry the same key.`);
      }
      if (entry.endpoint.endsWith("/assets")) delete entry.body.contentBase64;
      entry.settledAt = new Date().toISOString();
      replace(this.file(key), entry);
      return entry;
    } finally { fs.closeSync(fd); fs.unlinkSync(sendLock); }
  }
}
module.exports = { MonitorJournal };
