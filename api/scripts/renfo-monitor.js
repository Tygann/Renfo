// The CLI never prints tokens. The vault subprocess is an internal pipe only.
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { MonitorJournal } = require("./monitor-journal.js");
const { withCloudJournal } = require("./monitor-cloud-journal.js");
const { CREATE_ENDPOINT, prepareDiscoveryProposal } = require("./monitor-discovery.js");
const { buildQueue } = require("./monitor-queue.js");
const { sweepProgress, sweepReport } = require("./monitor-sweep.js");
const { auditTemplate, validateAudit, auditPath, saveAudit } = require("./monitor-audit.js");
const { reviseSchedule } = require("./monitor-schedule-revision.js");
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
    [CREATE_ENDPOINT, "/api/festival-edits", "/api/v1/schedule-submissions", "/api/v1/monitoring/state", "/api/v1/monitoring/checks"].includes(url.pathname);
}
async function main(directory, cloudCredential) {
  const [command, run, argument, file] = process.argv.slice(2);
  if (!command || command === "--help") return {
    usage: "node api/scripts/renfo-monitor.js status | begin | begin-full | begin-discovery | begin-assets | queue RUN | queue-details RUN | progress RUN | report RUN | audit-template RUN ID | audit RUN FILE | read RUN PATH | stage RUN PATH FILE | stage-discovery RUN FILE | stage-asset-edit RUN FILE | stage-asset-upload RUN EDIT_ID FILE | send RUN KEY | end RUN | abort RUN",
    preview: "node api/scripts/renfo-monitor.js preview-schedule FILE reads { edit, recurring?, expiredTicketUrls? }, validates a revised edit and prints JSON without contacting Renfo.",
    revisions: "For a due run reviewing explicit pending edits, queue RUN ID,ID,... freezes only those festival IDs, including festivals that are not due.",
    environment: "Windows LOCALAPPDATA for local runs. Set RENFO_MONITOR_CLOUD_CREDENTIAL to the configured private HTTP secret placeholder for Cloud runs.",
    effects: "status reads local state; begin locks a ten-festival due run; begin-full freezes the live catalog for a resumable full sweep; progress shows every unfinished festival; report summarizes a saved full sweep without a lock; audit records field evidence locally; read performs HTTP GET; stage journals without submitting; send POSTs a saved request; end requires full-sweep completion, while abort explicitly stops an incomplete run.",
    setup: "Interactive only: powershell -NoProfile -File api/scripts/monitor-vault.ps1 -Action connect-email (no password needed), or -Action connect with a known bot password. See docs/operations/local-festival-monitor.md. Never invoke the internal vault read action directly.",
  };
  if (command === "preview-schedule") {
    const { edit, recurring, expiredTicketUrls } = JSON.parse(fs.readFileSync(run, "utf8"));
    const scheduleProposal = reviseSchedule(edit.scheduleProposal, { recurring, expiredTicketUrls });
    const { normalizeScheduleProposal } = await import("../lib/festival-schedules.js");
    if (normalizeScheduleProposal(scheduleProposal).festivalId !== edit.festivalId)
      throw new Error("Schedule festival does not match edit.");
    return { ...edit, scheduleProposal };
  }
  if (!directory) {
    const credential = process.env.RENFO_MONITOR_CLOUD_CREDENTIAL;
    if (credential) return withCloudJournal(ORIGIN, credential, temporary => main(temporary, credential));
    if (process.platform !== "win32" || !process.env.LOCALAPPDATA) throw new Error("Cloud monitor credentials are missing.");
    directory = path.join(process.env.LOCALAPPDATA, "Renfo", "monitor", "journal");
  }
  const journal = new MonitorJournal(directory);
  if (command === "status") return { configured: Boolean(cloudCredential) || fs.existsSync(path.join(process.env.LOCALAPPDATA, "Renfo", "monitor", "session.dpapi")), activeRun: fs.existsSync(journal.lockPath) ? JSON.parse(fs.readFileSync(journal.lockPath, "utf8")) : null, requests: journal.entries().map(({ key, state, endpoint }) => ({ key, state, endpoint })) };
  const apiBase = ORIGIN + (cloudCredential ? "/api/monitor-bot" : "");
  const requestToken = cloudCredential ? async () => cloudCredential : accessToken;
  if (command === "report") {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(run ?? "")) throw new Error("Invalid run ID.");
    const readQueue = name => JSON.parse(fs.readFileSync(path.join(journal.directory, `${name}-${run}.json`), "utf8"));
    return sweepReport(readQueue("queue"), readQueue("queue-details"), journal.entries(), run, journal.directory);
  }
  const modes = { begin: "due", "begin-full": "full", "begin-discovery": "discovery", "begin-assets": "assets" };
  if (Object.hasOwn(modes, command)) {
    const active = journal.begin(modes[command]);
    try {
      if (cloudCredential) await readEndpoint("/api/v1/monitoring/state?limit=1");
      else await accessToken();
      return active;
    }
    catch (error) { journal.end(active.id); throw error; }
  }
  const active = journal.requireRun(run);
  if (command === "end" || command === "abort") {
    if ((cloudCredential || ["discovery", "assets"].includes(active.mode)) && journal.entries().some(entry => entry.state === "pending"))
      throw new Error("Resolve pending journal requests before closing the Cloud run.");
    if (command === "end" && active.mode === "full") {
      const scheduleFile = path.join(journal.directory, `queue-${run}.json`);
      const detailFile = path.join(journal.directory, `queue-details-${run}.json`);
      const schedule = fs.existsSync(scheduleFile) ? JSON.parse(fs.readFileSync(scheduleFile, "utf8")) : null;
      const details = fs.existsSync(detailFile) ? JSON.parse(fs.readFileSync(detailFile, "utf8")) : null;
      if (sweepProgress(schedule, details, journal.entries(), run).remainingUnique > 0)
        throw new Error("Full sweep is incomplete. Resume with progress, or explicitly abort the run.");
      if (journal.entries().some(entry => entry.state === "pending"))
        throw new Error("Resolve pending journal requests before ending the full sweep.");
    }
    if (active.mode === "full") {
      const file = path.join(journal.directory, `queue-${run}.json`);
      const queue = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { fullSweep: true };
      queue.auditRun = { startedAt: active.startedAt, endedAt: new Date().toISOString(),
        outcome: command === "end" ? "finished" : "ended_early" };
      const temp = `${file}.closing`;
      fs.writeFileSync(temp, JSON.stringify(queue), { mode: 0o600 });
      fs.renameSync(temp, file);
    }
    journal.end(run);
    return { ended: run, complete: command === "end" };
  }
  if (command === "stage-discovery") {
    if (active.mode !== "discovery") throw new Error("Use a separate discovery run for new festivals.");
    const raw = fs.readFileSync(argument, "utf8");
    if (Buffer.byteLength(raw) > 256 * 1024) throw new Error("Payload too large.");
    return journal.stage(run, CREATE_ENDPOINT, await prepareDiscoveryProposal(JSON.parse(raw), readEndpoint));
  }
  if (active.mode === "discovery" && !["read", "send"].includes(command))
    throw new Error("Discovery runs accept only read, stage-discovery, send, and end commands.");
  if (command === "stage-asset-edit" || command === "stage-asset-upload") {
    if (active.mode !== "assets") throw new Error("Use a separate asset run for asset replacements.");
    const { prepareAssetEdit, prepareAssetUpload } = require("./monitor-assets.js");
    if (command === "stage-asset-edit") {
      const edit = await prepareAssetEdit(argument, readEndpoint);
      const prior = journal.entries().find(entry => entry.run === run && entry.endpoint === "/api/festival-edits" && entry.body.festivalId === edit.festivalId);
      if (prior && prior.body.submissionNotes !== edit.submissionNotes) throw new Error("An asset proposal already exists for this festival in this run.");
      return journal.stage(run, "/api/festival-edits", edit);
    }
    const proposal = journal.entries().find(entry => entry.run === run && entry.endpoint === "/api/festival-edits" && entry.state === "completed" && entry.response?.id === argument);
    if (!proposal) throw new Error("Stage and send the asset edit before attaching its file.");
    const entry = journal.stage(run, `/api/festival-edits/${proposal.response.id}/assets`, prepareAssetUpload(file, proposal.body.submissionNotes));
    return { key: entry.key, endpoint: entry.endpoint, state: entry.state };
  }
  if (active.mode === "assets" && !["read", "send"].includes(command))
    throw new Error("Asset runs accept only read, stage-asset-edit, stage-asset-upload, send, and end commands.");
  if (command === "progress") {
    const scheduleFile = path.join(journal.directory, `queue-${run}.json`);
    const detailFile = path.join(journal.directory, `queue-details-${run}.json`);
    const schedule = fs.existsSync(scheduleFile) ? JSON.parse(fs.readFileSync(scheduleFile, "utf8")) : null;
    const details = fs.existsSync(detailFile) ? JSON.parse(fs.readFileSync(detailFile, "utf8")) : null;
    return { mode: active.mode ?? "due", ...sweepProgress(schedule, details, journal.entries(), run, journal.directory) };
  }
  if (command === "audit" || command === "audit-template") {
    if (active.mode !== "full") throw new Error("Field audits are for full sweeps.");
    const scheduleFile = path.join(journal.directory, `queue-${run}.json`);
    const detailFile = path.join(journal.directory, `queue-details-${run}.json`);
    if (!fs.existsSync(scheduleFile) || !fs.existsSync(detailFile)) throw new Error("Read both queues before recording an audit.");
    const selected = [...JSON.parse(fs.readFileSync(scheduleFile, "utf8")).selected,
      ...JSON.parse(fs.readFileSync(detailFile, "utf8")).selected];
    const { EDITABLE_FESTIVAL_FIELDS } = await import("../lib/festival-submissions.js");
    if (command === "audit-template") {
      const id = Number(argument);
      if (!festivalId(id) || !selected.some(item => item.id === id)) throw new Error("Festival was not selected.");
      const festivals = await readEndpoint("/api/festivals");
      const festival = festivals.find(item => item.id === id);
      if (!festival) throw new Error("Festival disappeared from the live catalog; stop the sweep.");
      return auditTemplate(festival, EDITABLE_FESTIVAL_FIELDS);
    }
    const raw = fs.readFileSync(argument, "utf8");
    if (Buffer.byteLength(raw) > 256 * 1024) throw new Error("Audit payload too large.");
    const audit = validateAudit(JSON.parse(raw), selected, EDITABLE_FESTIVAL_FIELDS);
    const festivals = await readEndpoint("/api/festivals");
    const festival = festivals.find(item => item.id === audit.festivalId);
    if (!festival) throw new Error("Festival disappeared from the live catalog; stop the sweep.");
    for (const [field, entry] of Object.entries(audit.fields)) {
      if (JSON.stringify(entry.currentValue) !== JSON.stringify(festival[field] ?? null))
        throw new Error(`Saved ${field} changed during research; refresh the audit template.`);
    }
    return saveAudit(journal.directory, run, audit);
  }
  async function readEndpoint(endpoint) {
    if (!permittedRead(endpoint)) throw new Error("Read endpoint not allowed.");
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = await requestToken(attempt > 0);
      const result = await json(apiBase + endpoint, { headers: { Authorization: `Bearer ${token}`, "Cache-Control": "no-cache" } });
      if (result.status === 401 && attempt === 0) continue;
      if (result.status !== 200) throw new Error(`Renfo read failed (HTTP ${result.status}).`);
      return result.body;
    }
  }
  const detailMode = command === "queue-details";
  const queueFile = path.join(journal.directory, `${detailMode ? "queue-details" : "queue"}-${run}.json`);
  if (command === "queue" || detailMode) {
    const targeted = argument === undefined ? [] : argument.split(",").map(Number);
    if (targeted.length && (detailMode || active.mode !== "due" || targeted.length > 10 ||
        targeted.some(id => !festivalId(id)) || new Set(targeted).size !== targeted.length))
      throw new Error("Targeted schedule review requires a due run and up to ten unique festival IDs.");
    if (fs.existsSync(queueFile)) {
      const frozen = JSON.parse(fs.readFileSync(queueFile, "utf8"));
      if (targeted.length && JSON.stringify(frozen.targeted) !== JSON.stringify(targeted))
        throw new Error("This run already has a frozen schedule queue.");
      return frozen;
    }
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
    const catalog = targeted.length ? festivals.filter(festival => targeted.includes(festival.id)) : festivals;
    if (targeted.length && catalog.length !== targeted.length) throw new Error("A targeted festival is absent from the live catalog.");
    const selection = { ...buildQueue(catalog, states, new Date(), { fullSweep: active.mode === "full" || targeted.length > 0 }),
      scope: detailMode ? "details" : "schedule", ...(targeted.length ? { targeted, fullSweep: false } : {}) };
    if (active.mode === "full") selection.savedAt = new Date().toISOString();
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
    if (active.mode === "full" && argument === "/api/v1/monitoring/checks" &&
        !fs.existsSync(auditPath(journal.directory, run, body.festivalId)))
      throw new Error("Record the full field audit before a monitoring check.");
    if (active.mode === "full" && argument === "/api/v1/monitoring/checks") {
      const audit = JSON.parse(fs.readFileSync(auditPath(journal.directory, run, body.festivalId), "utf8"));
      if (body.scope === "details" && body.outcome === "unchanged" &&
          Object.values(audit.fields).some(entry => ["change", "conflict"].includes(entry.status)))
        throw new Error("A listing change or conflict cannot be recorded as unchanged.");
      if (body.scope === "schedule" && body.outcome === "unchanged" && audit.schedule.status === "conflict")
        throw new Error("A schedule conflict cannot be recorded as unchanged.");
    }
    if (active.mode === "full" && argument === "/api/festival-edits") {
      const auditFile = auditPath(journal.directory, run, body.festivalId);
      if (!fs.existsSync(auditFile)) throw new Error("Record the full field audit before a festival edit.");
      const audit = JSON.parse(fs.readFileSync(auditFile, "utf8"));
      const proposed = body.proposedChanges ?? {};
      const changed = Object.entries(audit.fields).filter(([, entry]) => entry.status === "change");
      if (changed.length !== Object.keys(proposed).length || changed.some(([field, entry]) =>
        !Object.hasOwn(proposed, field) || JSON.stringify(entry.proposedValue) !== JSON.stringify(proposed[field])))
        throw new Error("Festival edit must match the field audit's proposed changes.");
      if (body.scheduleProposal && audit.schedule.status !== "checked")
        throw new Error("Verify the schedule in the full field audit before proposing it.");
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
    const isDiscovery = endpoint === CREATE_ENDPOINT && active.mode === "discovery" && body.proposedFestival;
    const isCatalogWrite = ["due", "full", undefined].includes(active.mode) && ["/api/festival-edits", "/api/v1/schedule-submissions", "/api/v1/monitoring/checks"].includes(endpoint) && festivalId(body.festivalId);
    const isAssetEdit = active.mode === "assets" && endpoint === "/api/festival-edits" && body.hasAssetUploads === true && festivalId(body.festivalId);
    const isAssetUpload = active.mode === "assets" && /^\/api\/festival-edits\/[a-f0-9-]{36}\/assets$/i.test(endpoint) && typeof body.contentBase64 === "string";
    if (!isDiscovery && !isCatalogWrite && !isAssetEdit && !isAssetUpload) throw new Error("Journal target not allowed.");
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = await requestToken(attempt > 0);
      const headers = { Authorization: `Bearer ${token}`, "Idempotency-Key": key };
      let payload;
      if (isAssetUpload) {
        payload = new FormData();
        payload.set("assetType", body.assetType);
        payload.set("file", new Blob([Buffer.from(body.contentBase64, "base64")], { type: body.contentType }), body.filename);
      } else {
        headers["Content-Type"] = "application/json";
        payload = JSON.stringify(body);
      }
      const response = await json(apiBase + endpoint, { method: "POST", headers, body: payload });
      if (response.status !== 401 || attempt === 1) return response;
    }
  });
  if (command === "read") return readEndpoint(argument);
  throw new Error("Use status, begin, begin-full, queue RUN, queue-details RUN, progress RUN, report RUN, audit-template RUN ID, audit RUN FILE, read RUN PATH, stage RUN PATH FILE, send RUN KEY, end RUN, or abort RUN.");
}
if (require.main === module) main().then(value => console.log(JSON.stringify(value, null, 2))).catch(error => {
  // Avoid dumping response objects, subprocess output, or stacks containing tokens.
  console.error(error instanceof SyntaxError ? "Invalid local JSON or API response." : error.message);
  process.exitCode = 1;
});
module.exports = { permittedRead };
