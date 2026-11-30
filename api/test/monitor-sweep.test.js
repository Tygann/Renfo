import { expect, test } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import auditModule from "../scripts/monitor-audit.js";
import sweepModule from "../scripts/monitor-sweep.js";
import { EDITABLE_FESTIVAL_FIELDS } from "../lib/festival-submissions.js";

test("progress counts both scopes once per festival and offers ten at a time", () => {
  const selected = Array.from({ length: 13 }, (_, index) => ({ id: index + 1 }));
  const entries = [
    { run: "run-1", state: "completed", endpoint: "/api/v1/monitoring/checks", body: { festivalId: 1, scope: "schedule" } },
    { run: "run-1", state: "completed", endpoint: "/api/v1/monitoring/checks", body: { festivalId: 1, scope: "details" } },
    { run: "old", state: "completed", endpoint: "/api/v1/monitoring/checks", body: { festivalId: 2, scope: "details" } },
  ];
  const result = sweepModule.sweepProgress({ selected }, { selected }, entries, "run-1");
  expect(result).toMatchObject({ selectedUnique: 13, completedUnique: 1, scheduleChecks: 1, detailChecks: 1, remainingUnique: 12 });
  expect(result.nextBatch).toHaveLength(10);
  expect(result.nextBatch[0]).toMatchObject({ id: 2, schedule: true, details: true });
});

test("a full sweep exposes every unfinished festival in one progress result", () => {
  const selected = Array.from({ length: 13 }, (_, index) => ({ id: index + 1 }));
  const result = sweepModule.sweepProgress(
    { selected, fullSweep: true }, { selected, fullSweep: true }, [], "run-1",
  );
  expect(result.selectedUnique).toBe(13);
  expect(result.nextBatch.map(item => item.id)).toEqual(selected.map(item => item.id));
});

test("full audit requires every editable field and direct evidence for confirmed claims", () => {
  const fields = new Set(["name", "phone", "dateBegin"]);
  const audit = { festivalId: 1, fields: {
    name: { currentValue: "Faire", proposedValue: null, status: "confirmed", sourceUrls: ["https://organizer.example/name"], notes: "The organizer uses Faire as the event name." },
    phone: { currentValue: null, proposedValue: null, status: "unverified", sourceUrls: [] },
  }, schedule: { status: "unverified", sourceUrls: [] } };
  expect(auditModule.validateAudit(audit, [{ id: 1 }], fields)).toBe(audit);
  expect(() => auditModule.validateAudit({ ...audit, fields: { name: audit.fields.name } }, [{ id: 1 }], fields)).toThrow("every editable");
  expect(() => auditModule.validateAudit({ ...audit, fields: { ...audit.fields, name: { ...audit.fields.name, sourceUrls: [] } } }, [{ id: 1 }], fields)).toThrow("Evidence URL");
  expect(() => auditModule.validateAudit({ ...audit, fields: { ...audit.fields, name: { ...audit.fields.name, notes: "" } } }, [{ id: 1 }], fields)).toThrow("Record what the source confirms");
});

test("changed audit fields need a specific source claim", () => {
  const audit = { festivalId: 1, fields: { tickets: { currentValue: "old", proposedValue: "new", status: "change",
    sourceUrls: ["https://organizer.example/tickets"], notes: "Direct organizer page supports update." } },
  schedule: { status: "unverified", sourceUrls: [] } };
  expect(() => auditModule.validateAudit(audit, [{ id: 1 }], new Set(["tickets"]))).toThrow("Specific evidence claim");
  audit.fields.tickets.notes = "Organizer Buy Tickets button links to the current ticket hub.";
  expect(auditModule.validateAudit(audit, [{ id: 1 }], new Set(["tickets"]))).toBe(audit);
});

test("saved sweep report separates field evidence and identifies review-first edits", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "renfo-report-"));
  try {
    const run = "run-1";
    fs.writeFileSync(path.join(directory, `audit-${run}-1.json`), JSON.stringify({ festivalId: 1,
      fields: { tickets: { status: "change" }, phone: { status: "unverified" }, name: { status: "confirmed" } },
      schedule: { status: "conflict" } }));
    const queue = { fullSweep: true, selected: [{ id: 1, name: "Faire" }] };
    const entries = [
      { run, state: "completed", endpoint: "/api/festival-edits", body: { festivalId: 1 }, response: { id: "proposal-1" } },
      { run, state: "completed", endpoint: "/api/v1/monitoring/checks", body: { festivalId: 1, scope: "details", outcome: "submitted" } },
    ];
    const report = sweepModule.sweepReport(queue, queue, entries, run, directory);
    expect(report).toMatchObject({ festivals: 1, proposals: 1, scheduleGaps: 1,
      fieldCounts: { confirmed: 1, change: 1, conflict: 0, unverified: 1 } });
    expect(report.reviewFirst[0]).toMatchObject({ festivalId: 1, proposalId: "proposal-1", changedFields: ["tickets"] });
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test("audit template covers abbreviations and excludes legacy schedule projections", () => {
  const template = auditModule.auditTemplate({ id: 8, name: "Example", abbreviation: "EX" }, EDITABLE_FESTIVAL_FIELDS);
  expect(template.fields.name.currentValue).toBe("Example");
  expect(template.fields.abbreviation.currentValue).toBe("EX");
  expect(template.fields.dateBegin).toBeUndefined();
  expect(Object.keys(template.fields)).toHaveLength(EDITABLE_FESTIVAL_FIELDS.size - 4);
});
