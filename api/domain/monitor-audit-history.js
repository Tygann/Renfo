const RUN_ID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const queueFile = new RegExp(`^queue(-details)?-(${RUN_ID})\\.json$`, "i");
const requestFile = new RegExp(`^${RUN_ID}\\.json$`, "i");
const auditFile = new RegExp(`^audit-(${RUN_ID})-[1-9][0-9]*\\.json$`, "i");

function noteActivity(run, time) {
  if (Number.isFinite(Date.parse(time)) && (!run.lastActivityAt || time > run.lastActivityAt)) {
    run.lastActivityAt = time;
  }
}

function readEntry(raw) {
  if (typeof raw !== "string") return null;
  try { return JSON.parse(raw); }
  catch { return null; }
}

function verificationGaps(audit) {
  return [["schedule", audit?.schedule], ...Object.entries(audit?.fields ?? {})]
    .filter(([, entry]) => ["unverified", "conflict"].includes(entry?.status));
}

export function readMonitorAuditGaps(files, runId) {
  const names = new Map();
  for (const prefix of ["queue", "queue-details"]) {
    const queue = readEntry(files[`${prefix}-${runId}.json`]);
    if (!queue?.fullSweep || !Array.isArray(queue.selected)) continue;
    for (const item of queue.selected) names.set(item.id, item.name);
  }
  return Object.entries(files).flatMap(([name, raw]) => {
    if (auditFile.exec(name)?.[1] !== runId) return [];
    const audit = readEntry(raw);
    if (!names.has(audit?.festivalId)) return [];
    const fields = verificationGaps(audit).map(([field, entry]) => ({
      field, status: entry.status,
      notes: typeof entry.notes === "string" ? entry.notes : "",
      sources: (Array.isArray(entry.sourceUrls) ? entry.sourceUrls : []).filter(value => {
        try {
          const url = new URL(value);
          return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
        } catch { return false; }
      }),
    }));
    return fields.length ? [{ festivalId: audit.festivalId, name: names.get(audit.festivalId), fields }] : [];
  }).sort((a, b) => String(a.name ?? "").localeCompare(String(b.name ?? "")));
}

export function summarizeMonitorAudits(files) {
  const active = readEntry(files["active-run.json"]);
  const runs = new Map();
  const makeRun = () => ({ queues: {}, recorded: new Set(), proposals: new Set(),
    attention: new Set(), startedAt: null, lastActivityAt: null });
  if (active?.mode === "full") {
    const run = makeRun();
    run.startedAt = active.startedAt;
    noteActivity(run, active.startedAt);
    runs.set(active.id, run);
  }
  for (const [name, raw] of Object.entries(files)) {
    const match = queueFile.exec(name);
    if (!match) continue;
    const queue = readEntry(raw);
    if (!queue?.fullSweep) continue;
    const [, details, id] = match;
    if (!runs.has(id)) runs.set(id, makeRun());
    const run = runs.get(id);
    if (Array.isArray(queue.selected)) run.queues[details ? "details" : "schedule"] = new Set(
      queue.selected.map(item => item?.id).filter(Number.isSafeInteger));
    if (queue.auditRun) {
      run.startedAt = queue.auditRun.startedAt ?? run.startedAt;
      run.outcome = queue.auditRun.outcome;
      noteActivity(run, queue.auditRun.endedAt);
    }
    noteActivity(run, queue.savedAt);
  }
  if (!runs.size) return [];
  for (const [name, raw] of Object.entries(files)) {
    const auditRun = runs.get(auditFile.exec(name)?.[1]);
    if (auditRun) {
      const audit = readEntry(raw);
      noteActivity(auditRun, audit?.recordedAt);
      if (verificationGaps(audit).length) {
        if (Number.isSafeInteger(audit?.festivalId)) auditRun.attention.add(audit.festivalId);
      }
      continue;
    }
    if (!requestFile.test(name)) continue;
    const entry = readEntry(raw);
    const run = runs.get(entry?.run);
    if (!run || !entry.body) continue;
    if (Number.isFinite(Date.parse(entry.stagedAt)) &&
        (!run.startedAt || entry.stagedAt < run.startedAt)) run.startedAt = entry.stagedAt;
    noteActivity(run, entry.settledAt ?? entry.stagedAt);
    if (entry.state !== "completed") continue;
    if (entry.endpoint === "/api/v1/monitoring/checks") {
      run.recorded.add(`${entry.body.scope ?? "schedule"}:${entry.body.festivalId}`);
    }
    if (entry.endpoint === "/api/festival-edits" && typeof entry.response?.id === "string") {
      run.proposals.add(entry.response.id);
    }
  }
  return [...runs].map(([id, { queues, recorded, proposals, startedAt, attention, lastActivityAt, outcome }]) => {
    const open = active?.id === id && active.mode === "full";
    const ready = Boolean(queues.schedule && queues.details);
    const ids = [...new Set([...(queues.schedule ?? []), ...(queues.details ?? [])])];
    const checked = ready ? ids.filter(festivalId =>
      Object.entries(queues).every(([scope, selected]) =>
        !selected.has(festivalId) || recorded.has(`${scope}:${festivalId}`))).length : 0;
    return { id, open, ready, startedAt: open ? active.startedAt : startedAt, lastActivityAt,
      outcome: open ? "open" : ["finished", "ended_early"].includes(outcome) ? outcome :
        ready && checked === ids.length ? "checks_recorded" : "incomplete",
      total: ready ? ids.length : null, checked, attention: attention.size, proposalIds: [...proposals] };
  }).sort((a, b) => Number(b.open) - Number(a.open) ||
    (Date.parse(b.startedAt) || 0) - (Date.parse(a.startedAt) || 0)).slice(0, 5);
}
