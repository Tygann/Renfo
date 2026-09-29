// The CLI never prints tokens. The vault subprocess is an internal pipe only.
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { MonitorJournal } = require("./monitor-journal.js");
const { buildQueue } = require("./monitor-queue.js");
const ORIGIN = "https://www.renfo.app";
const AUTH = "https://wtfywbnkrfqnktljvfcj.supabase.co";
const KEY = "sb_publishable_coQVz8AvMw3K9JYc8TvytQ_AUMCmOcl";
const BOT = "d1be6ffb-c3d6-47a9-b0aa-dcb9bd90798d";
const festivalId = value => Number.isSafeInteger(value) && value > 0;

function vault(action, value) {
  const result = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-File", path.join(__dirname, "monitor-vault.ps1"), "-Action", action], {
    input: value ? JSON.stringify(value) : undefined, encoding: "utf8", windowsHide: true,
  });
  if (result.status !== 0) throw new Error("Bot credentials unavailable. Interactive setup is required; monitoring stays paused.");
  return action === "read" ? JSON.parse(result.stdout) : null;
}
async function json(url, options = {}) {
  const response = await fetch(url, { ...options, redirect: "error", signal: AbortSignal.timeout(20000) });
  if (response.headers.get("X-Renfo-Data-State") === "stale") throw new Error("Renfo returned a stale feed. Stop this run.");
  const body = await response.json();
  return { status: response.status, body };
}
async function loadAccessToken(forceRefresh = false) {
  let session = vault("read");
  if (forceRefresh || session.expires_at * 1000 < Date.now() + 60000) {
    const result = await json(`${AUTH}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: session.refresh_token }),
    });
    if (result.status !== 200 || result.body.user?.id !== BOT) throw new Error("Bot authentication refresh failed.");
    session = { access_token: result.body.access_token, refresh_token: result.body.refresh_token, expires_at: Math.floor(Date.now() / 1000) + result.body.expires_in };
    vault("write", session); // Persist rotation before making any application request.
  }
  const headers = { apikey: KEY, Authorization: `Bearer ${session.access_token}` };
  const user = await json(`${AUTH}/auth/v1/user`, { headers });
  const profile = await json(`${AUTH}/rest/v1/profiles?select=role&id=eq.${BOT}`, { headers });
  if (!forceRefresh && (user.status === 401 || profile.status === 401)) return loadAccessToken(true);
  if (user.status !== 200 || user.body.id !== BOT || profile.status !== 200 || profile.body.length !== 1 || profile.body[0].role !== "user") {
    throw new Error("Verified regular-user Renfo Bot identity required.");
  }
  return session.access_token;
}
async function accessToken(forceRefresh = false) {
  const lock = path.join(process.env.LOCALAPPDATA, "Renfo", "monitor", "auth.lock");
  const fd = fs.openSync(lock, "wx", 0o600);
  try { return await loadAccessToken(forceRefresh); }
  finally { fs.closeSync(fd); fs.unlinkSync(lock); }
}
function permittedRead(endpoint) {
  const url = new URL(endpoint, ORIGIN);
  if (url.origin !== ORIGIN || !endpoint.startsWith("/api/") || url.hash || url.username || url.password) return false;
  return url.pathname === "/api/festivals" || /^\/api\/v1\/festivals\/[1-9]\d*\/seasons$/.test(url.pathname) ||
    /^\/api\/v1\/seasons\/[0-9a-f-]{36}(\/dates)?$/i.test(url.pathname) ||
    ["/api/festival-edits", "/api/v1/schedule-submissions", "/api/v1/monitoring/state", "/api/v1/monitoring/checks"].includes(url.pathname);
}
async function main() {
  const [command, run, argument, file] = process.argv.slice(2);
  if (!command || command === "--help") return {
    usage: "node api/scripts/renfo-monitor.js status | begin | queue RUN | queue-details RUN | read RUN PATH | stage RUN PATH FILE | send RUN KEY | end RUN",
    environment: "Windows LOCALAPPDATA (normally set by Windows); no token environment variables or paid API keys.",
    effects: "status reads local state; begin verifies/refreshes bot auth and locks the run; queue saves up to ten due festivals from the live catalog; read performs HTTP GET; stage validates and journals locally without submitting; send POSTs a saved request; end releases the run lock.",
    setup: "Interactive only: powershell -NoProfile -File api/scripts/monitor-vault.ps1 -Action connect-email (no password needed), or -Action connect with a known bot password. See docs/operations/local-festival-monitor.md. Never invoke the internal vault read action directly.",
  };
  if (process.platform !== "win32" || !process.env.LOCALAPPDATA) throw new Error("This credential helper requires Windows.");
  const journal = new MonitorJournal(path.join(process.env.LOCALAPPDATA, "Renfo", "monitor", "journal"));
  if (command === "status") return { configured: fs.existsSync(path.join(process.env.LOCALAPPDATA, "Renfo", "monitor", "session.dpapi")), activeRun: fs.existsSync(journal.lockPath) ? JSON.parse(fs.readFileSync(journal.lockPath, "utf8")) : null, requests: journal.entries().map(({ key, state, endpoint }) => ({ key, state, endpoint })) };
  if (command === "begin") {
    const active = journal.begin();
    try { await accessToken(); return active; }
    catch (error) { journal.end(active.id); throw error; }
  }
  journal.requireRun(run);
  if (command === "end") { journal.end(run); return { ended: run }; }
  async function readEndpoint(endpoint) {
    if (!permittedRead(endpoint)) throw new Error("Read endpoint not allowed.");
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = await accessToken(attempt > 0);
      const result = await json(ORIGIN + endpoint, { headers: { Authorization: `Bearer ${token}`, "Cache-Control": "no-cache" } });
      if (result.status === 401 && attempt === 0) continue;
      if (result.status !== 200) throw new Error(`Renfo read failed (HTTP ${result.status}).`);
      return result.body;
    }
  }
  const detailMode = command === "queue-details";
  const queueFile = path.join(journal.directory, `${detailMode ? "queue-details" : "queue"}-${run}.json`);
  if (command === "queue" || detailMode) {
    if (fs.existsSync(queueFile)) return JSON.parse(fs.readFileSync(queueFile, "utf8"));
    const festivals = await readEndpoint("/api/festivals");
    const states = [];
    let offset = 0;
    while (true) {
      const page = await readEndpoint(`/api/v1/monitoring/state?scope=${detailMode ? "details" : "schedule"}&limit=100&offset=${offset}`);
      if (!Array.isArray(page.items)) throw new Error("Invalid monitoring state response.");
      if (detailMode && page.items.some(item => item.scope !== "details")) throw new Error("Detail monitoring API is not deployed; stop before selecting a batch.");
      states.push(...page.items);
      if (page.nextOffset == null) break;
      if (!Number.isSafeInteger(page.nextOffset) || page.nextOffset <= offset) throw new Error("Invalid monitoring state pagination.");
      offset = page.nextOffset;
    }
    const selection = { ...buildQueue(festivals, states), scope: detailMode ? "details" : "schedule" };
    const fd = fs.openSync(queueFile, "wx", 0o600);
    try { fs.writeFileSync(fd, JSON.stringify(selection, null, 2)); fs.fsyncSync(fd); }
    finally { fs.closeSync(fd); }
    return selection;
  }
  if (command === "stage") {
    if (!["/api/festival-edits", "/api/v1/schedule-submissions", "/api/v1/monitoring/checks"].includes(argument)) throw new Error("Write endpoint not allowed.");
    const raw = fs.readFileSync(file, "utf8");
    if (Buffer.byteLength(raw) > 256 * 1024) throw new Error("Payload too large.");
    const body = JSON.parse(raw);
    const scope = argument === "/api/festival-edits" ? (body.scheduleProposal ? "schedule" : "details") : argument === "/api/v1/monitoring/checks" ? body.scope ?? "schedule" : "schedule";
    if (!["schedule", "details"].includes(scope)) throw new Error("Invalid monitoring scope.");
    const selectedFile = path.join(journal.directory, `${scope === "details" ? "queue-details" : "queue"}-${run}.json`);
    if (!festivalId(body.festivalId) || !fs.existsSync(selectedFile) ||
        !JSON.parse(fs.readFileSync(selectedFile, "utf8")).selected.some(item => item.id === body.festivalId)) {
      throw new Error("Festival was not selected for this run. Use queue first.");
    }
    if (argument === "/api/festival-edits") {
      if (Object.keys(body).some(key => !["festivalId", "proposedChanges", "scheduleProposal", "submissionNotes"].includes(key))) throw new Error("Invalid festival edit fields.");
      const { sanitizeProposedChanges } = await import("../lib/festival-submissions.js");
      const { error } = sanitizeProposedChanges(body.proposedChanges, { allowEmpty: Boolean(body.scheduleProposal) });
      if (error) throw new Error(error);
      if (Object.keys(body.proposedChanges).some(key => ["dateBegin", "dateEnd", "timeBegin", "timeEnd"].includes(key))) throw new Error("Use schedule submissions for dates and hours.");
      if (body.scheduleProposal) {
        const { normalizeScheduleProposal } = await import("../lib/festival-schedules.js");
        const proposal = normalizeScheduleProposal(body.scheduleProposal);
        if (proposal.festivalId !== body.festivalId) throw new Error("Schedule festival does not match edit.");
        if (Object.keys(body.proposedChanges).length) {
          const detailFile = path.join(journal.directory, `queue-details-${run}.json`);
          if (!fs.existsSync(detailFile) || !JSON.parse(fs.readFileSync(detailFile, "utf8")).selected.some(item => item.id === body.festivalId))
            throw new Error("Festival details were not selected for this run.");
        }
      }
      if (typeof body.submissionNotes !== "string" || !body.submissionNotes.trim() || body.submissionNotes.length > 2000 || !/https?:\/\//.test(body.submissionNotes)) throw new Error("Evidence URLs are required in submission notes.");
    } else if (argument === "/api/v1/schedule-submissions") {
      const { normalizeScheduleProposal } = await import("../lib/festival-schedules.js");
      normalizeScheduleProposal(body);
    } else {
      const { normalizeMonitoringCheck } = await import("../lib/festival-monitoring.js");
      normalizeMonitoringCheck(body);
    }
    return journal.stage(run, argument, body);
  }
  if (command === "send") return journal.send(run, argument, async (endpoint, body, key) => {
    if (!["/api/festival-edits", "/api/v1/schedule-submissions", "/api/v1/monitoring/checks"].includes(endpoint) || !festivalId(body.festivalId)) throw new Error("Journal target not allowed.");
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = await accessToken(attempt > 0);
      const response = await json(ORIGIN + endpoint, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "Idempotency-Key": key }, body: JSON.stringify(body) });
      if (response.status !== 401 || attempt === 1) return response;
    }
  });
  if (command === "read") return readEndpoint(argument);
  throw new Error("Use status, begin, queue RUN, queue-details RUN, read RUN PATH, stage RUN PATH FILE, send RUN KEY, or end RUN.");
}
if (require.main === module) main().then(value => console.log(JSON.stringify(value, null, 2))).catch(error => {
  // Avoid dumping response objects, subprocess output, or stacks containing tokens.
  console.error(error instanceof SyntaxError ? "Invalid local JSON or API response." : error.message);
  process.exitCode = 1;
});
module.exports = { permittedRead };
