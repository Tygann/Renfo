const RUN_ID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const queueFile = new RegExp(`^queue(-details)?-(${RUN_ID})\\.json$`, "i");
const requestFile = new RegExp(`^${RUN_ID}\\.json$`, "i");

function readEntry(raw) {
  if (typeof raw !== "string") return null;
  try { return JSON.parse(raw); }
  catch { return null; }
}

export function summarizeMonitorAudits(files) {
  const active = readEntry(files["active-run.json"]);
  const runs = new Map();
  const makeRun = () => ({ queues: {}, recorded: new Set(), proposals: new Set(), startedAt: null });
  if (active?.mode === "full") runs.set(active.id, makeRun());
  for (const [name, raw] of Object.entries(files)) {
    const match = queueFile.exec(name);
    if (!match) continue;
    const queue = readEntry(raw);
    if (!queue?.fullSweep || !Array.isArray(queue.selected)) continue;
    const [, details, id] = match;
    if (!runs.has(id)) runs.set(id, makeRun());
    runs.get(id).queues[details ? "details" : "schedule"] = new Set(
      queue.selected.map(item => item?.id).filter(Number.isSafeInteger),
    );
  }
  if (!runs.size) return [];
  for (const [name, raw] of Object.entries(files)) {
    if (!requestFile.test(name)) continue;
    const entry = readEntry(raw);
    const run = runs.get(entry?.run);
    if (!run || !entry.body) continue;
    if (Number.isFinite(Date.parse(entry.stagedAt)) &&
        (!run.startedAt || entry.stagedAt < run.startedAt)) run.startedAt = entry.stagedAt;
    if (entry.state !== "completed") continue;
    if (entry.endpoint === "/api/v1/monitoring/checks") {
      run.recorded.add(`${entry.body.scope ?? "schedule"}:${entry.body.festivalId}`);
    }
    if (entry.endpoint === "/api/festival-edits" && typeof entry.response?.id === "string") {
      run.proposals.add(entry.response.id);
    }
  }
  return [...runs].map(([id, { queues, recorded, proposals, startedAt }]) => {
    const open = active?.id === id && active.mode === "full";
    const ready = Boolean(queues.schedule && queues.details);
    const ids = [...new Set([...(queues.schedule ?? []), ...(queues.details ?? [])])];
    const checked = ready ? ids.filter(festivalId =>
      Object.entries(queues).every(([scope, selected]) =>
        !selected.has(festivalId) || recorded.has(`${scope}:${festivalId}`))).length : 0;
    return { id, open, ready, startedAt: open ? active.startedAt : startedAt,
      total: ready ? ids.length : null, checked, proposals: proposals.size };
  }).sort((a, b) => Number(b.open) - Number(a.open) ||
    (Date.parse(b.startedAt) || 0) - (Date.parse(a.startedAt) || 0)).slice(0, 5);
}
