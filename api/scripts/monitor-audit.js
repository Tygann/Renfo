const fs = require("node:fs");
const path = require("node:path");

const LEGACY_PROJECTIONS = new Set(["dateBegin", "dateEnd", "timeBegin", "timeEnd"]);
const FIELD_STATUSES = new Set(["confirmed", "change", "unverified", "conflict"]);
const SCHEDULE_STATUSES = new Set(["checked", "unverified", "conflict"]);

function auditTemplate(festival, editableFields) {
  return {
    festivalId: festival.id,
    fields: Object.fromEntries([...editableFields].filter(field => !LEGACY_PROJECTIONS.has(field))
      .map(field => [field, { currentValue: festival[field] ?? null, proposedValue: null,
        status: "unverified", sourceUrls: [], notes: "" }])),
    schedule: { status: "unverified", sourceUrls: [], notes: "" },
  };
}

function validateSources(sources) {
  if (!Array.isArray(sources) || sources.length > 20 || sources.some(url => {
    try { return typeof url !== "string" || !["http:", "https:"].includes(new URL(url).protocol); }
    catch { return true; }
  })) throw new Error("Audit sourceUrls must contain at most 20 HTTP(S) URLs.");
}

function validateAudit(audit, selected, editableFields) {
  if (!audit || !Number.isSafeInteger(audit.festivalId) || audit.festivalId <= 0 ||
      !selected.some(item => item.id === audit.festivalId)) throw new Error("Audit festival was not selected.");
  if (!audit.fields || typeof audit.fields !== "object" || Array.isArray(audit.fields)) throw new Error("Audit fields are required.");
  const fields = [...editableFields].filter(field => !LEGACY_PROJECTIONS.has(field));
  if (Object.keys(audit.fields).length !== fields.length || fields.some(field => !Object.hasOwn(audit.fields, field)))
    throw new Error("Audit must assess every editable listing field.");
  for (const field of fields) {
    const entry = audit.fields[field];
    if (!entry || !FIELD_STATUSES.has(entry.status)) throw new Error(`Invalid audit status for ${field}.`);
    if (!Object.hasOwn(entry, "currentValue") || !Object.hasOwn(entry, "proposedValue"))
      throw new Error(`Current and proposed values required for ${field}.`);
    validateSources(entry.sourceUrls);
    if (entry.status !== "unverified" && entry.sourceUrls.length === 0) throw new Error(`Evidence URL required for ${field}.`);
    if (entry.status === "confirmed" && (entry.currentValue == null || entry.currentValue === "" ||
        typeof entry.notes !== "string" || !entry.notes.trim()))
      throw new Error(`Record what the source confirms for ${field}; use unverified when the saved value is blank.`);
    if (entry.status === "change" && (!String(entry.notes ?? "").trim() ||
        /^(direct )?organizer (page|site|source|evidence) supports (update|proposed value|change)\.?$/i.test(String(entry.notes).trim())))
      throw new Error(`Specific evidence claim required for changed ${field}.`);
    if (entry.status === "conflict" && !String(entry.notes ?? "").trim()) throw new Error(`Conflict notes required for ${field}.`);
    if (entry.status === "change" && entry.proposedValue === null && !String(entry.notes ?? "").trim())
      throw new Error(`Explain clearing ${field}.`);
    if (entry.status === "change" && JSON.stringify(entry.currentValue) === JSON.stringify(entry.proposedValue))
      throw new Error(`The proposed value for ${field} matches the saved value.`);
  }
  if (!audit.schedule || !SCHEDULE_STATUSES.has(audit.schedule.status)) throw new Error("Schedule audit is required.");
  validateSources(audit.schedule.sourceUrls);
  if (audit.schedule.status === "checked" && audit.schedule.sourceUrls.length === 0) throw new Error("Schedule evidence URL required.");
  if (audit.schedule.status === "conflict" && !String(audit.schedule.notes ?? "").trim()) throw new Error("Schedule conflict notes required.");
  return audit;
}

function auditPath(directory, run, festivalId) {
  return path.join(directory, `audit-${run}-${festivalId}.json`);
}

function saveAudit(directory, run, audit) {
  const file = auditPath(directory, run, audit.festivalId);
  const serialized = JSON.stringify(audit);
  if (fs.existsSync(file)) {
    const priorAudit = JSON.parse(fs.readFileSync(file, "utf8"));
    delete priorAudit.recordedAt;
    const prior = JSON.stringify(priorAudit);
    if (prior !== serialized) throw new Error("Audit already recorded; preserve the original and review the conflict.");
    return { festivalId: audit.festivalId, recorded: true, replay: true };
  }
  const fd = fs.openSync(file, "wx", 0o600);
  try { fs.writeFileSync(fd, JSON.stringify({ ...audit, recordedAt: new Date().toISOString() }, null, 2)); fs.fsyncSync(fd); }
  finally { fs.closeSync(fd); }
  return { festivalId: audit.festivalId, recorded: true, replay: false };
}

module.exports = { auditTemplate, validateAudit, auditPath, saveAudit };
