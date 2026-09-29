const fs = require("node:fs");
const path = require("node:path");
const BATCH_SIZE = 10;

function sweepProgress(schedule, details, entries, runId, directory) {
  if (!schedule || !details || !Array.isArray(schedule.selected) || !Array.isArray(details.selected))
    throw new Error("Read both queues before checking sweep progress.");
  const scheduleIds = new Set(schedule.selected.map(item => item.id));
  const detailIds = new Set(details.selected.map(item => item.id));
  const completed = new Set(entries.filter(entry =>
    entry.run === runId && entry.state === "completed" && entry.endpoint === "/api/v1/monitoring/checks")
    .map(entry => `${entry.body.scope ?? "schedule"}:${entry.body.festivalId}`));
  const ids = [...new Set([...scheduleIds, ...detailIds])];
  const remaining = ids.filter(id =>
    (scheduleIds.has(id) && !completed.has(`schedule:${id}`)) ||
    (detailIds.has(id) && !completed.has(`details:${id}`)));
  const audits = directory ? ids.map(id => path.join(directory, `audit-${runId}-${id}.json`))
    .filter(file => fs.existsSync(file)).map(file => JSON.parse(fs.readFileSync(file, "utf8"))) : [];
  const fieldGaps = audits.reduce((count, audit) => count + Object.values(audit.fields)
    .filter(entry => ["unverified", "conflict"].includes(entry.status)).length, 0);
  const scheduleGaps = audits.filter(audit => audit.schedule.status !== "checked").length;
  const workItems = schedule.fullSweep === true && details.fullSweep === true ? remaining : remaining.slice(0, BATCH_SIZE);
  return {
    selectedUnique: ids.length,
    completedUnique: ids.length - remaining.length,
    scheduleChecks: [...scheduleIds].filter(id => completed.has(`schedule:${id}`)).length,
    detailChecks: [...detailIds].filter(id => completed.has(`details:${id}`)).length,
    remainingUnique: remaining.length,
    auditsRecorded: directory ? audits.length : null,
    fieldGaps: directory ? fieldGaps : null,
    scheduleGaps: directory ? scheduleGaps : null,
    nextBatch: workItems.map(id => ({
      id,
      schedule: scheduleIds.has(id) && !completed.has(`schedule:${id}`),
      details: detailIds.has(id) && !completed.has(`details:${id}`),
      audited: directory ? fs.existsSync(path.join(directory, `audit-${runId}-${id}.json`)) : false,
    })),
  };
}

module.exports = { BATCH_SIZE, sweepProgress };
