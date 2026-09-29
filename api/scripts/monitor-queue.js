const MAX_SEARCHES = 10;

function urgency(festival, today) {
  if (festival.discontinued === true || String(festival.status).toLowerCase() === "discontinued") return 4;
  const start = String(festival.dateBegin || "");
  const end = String(festival.dateEnd || "");
  if (start <= today && end >= today) return 0;
  if (start > today && start <= new Date(Date.parse(`${today}T12:00:00Z`) + 90 * 86400000).toISOString().slice(0, 10)) return 1;
  if (!end || end < today) return 2;
  return 3;
}

function buildQueue(festivals, states, now = new Date(), options = {}) {
  if (!Array.isArray(festivals) || !Array.isArray(states) || !Number.isFinite(now.getTime())) {
    throw new Error("A current festival feed and monitoring state are required.");
  }
  const catalog = new Map();
  for (const festival of festivals) {
    if (!Number.isSafeInteger(festival?.id) || festival.id <= 0 || catalog.has(festival.id)) {
      throw new Error("Festival feed contains an invalid or duplicate ID.");
    }
    catalog.set(festival.id, festival);
  }
  const latest = new Map();
  for (const state of states) {
    if (!Number.isSafeInteger(state?.festival_id)) {
      throw new Error("Monitoring state does not match the current festival feed.");
    }
    if (!catalog.has(state.festival_id)) continue;
    if (latest.has(state.festival_id)) throw new Error("Duplicate monitoring state for a festival.");
    const next = Date.parse(state.next_check_at);
    if (!Number.isFinite(next)) throw new Error("Monitoring state has an invalid next check time.");
    latest.set(state.festival_id, next);
  }
  if (options.fullSweep !== undefined && typeof options.fullSweep !== "boolean") throw new Error("Invalid queue mode.");
  const eligible = [...catalog.values()].filter(festival => {
    const next = latest.get(festival.id);
    return options.fullSweep || next === undefined || next <= now.getTime();
  });
  const today = now.toISOString().slice(0, 10);
  eligible.sort((left, right) => {
    const leftNext = latest.get(left.id) ?? -Infinity;
    const rightNext = latest.get(right.id) ?? -Infinity;
    if (leftNext !== rightNext) return leftNext < rightNext ? -1 : 1;
    return urgency(left, today) - urgency(right, today) || left.id - right.id;
  });
  return {
    catalogCount: catalog.size,
    eligibleCount: eligible.length,
    notDueCount: catalog.size - eligible.length,
    neverCheckedCount: [...catalog.keys()].filter(id => !latest.has(id)).length,
    maxSearches: options.fullSweep ? catalog.size : MAX_SEARCHES,
    batchSize: MAX_SEARCHES,
    fullSweep: options.fullSweep === true,
    selected: (options.fullSweep ? eligible : eligible.slice(0, MAX_SEARCHES)).map(festival => ({
      id: festival.id,
      name: festival.name,
      website: festival.website,
      dateBegin: festival.dateBegin,
      dateEnd: festival.dateEnd,
      discontinued: festival.discontinued === true || String(festival.status).toLowerCase() === "discontinued",
      nextCheckAt: latest.has(festival.id) ? new Date(latest.get(festival.id)).toISOString() : null,
    })),
  };
}

module.exports = { MAX_SEARCHES, buildQueue };
