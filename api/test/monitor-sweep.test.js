import { expect, test } from "vitest";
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
    name: { currentValue: "Faire", proposedValue: null, status: "confirmed", sourceUrls: ["https://organizer.example/name"] },
    phone: { currentValue: null, proposedValue: null, status: "unverified", sourceUrls: [] },
  }, schedule: { status: "unverified", sourceUrls: [] } };
  expect(auditModule.validateAudit(audit, [{ id: 1 }], fields)).toBe(audit);
  expect(() => auditModule.validateAudit({ ...audit, fields: { name: audit.fields.name } }, [{ id: 1 }], fields)).toThrow("every editable");
  expect(() => auditModule.validateAudit({ ...audit, fields: { ...audit.fields, name: { ...audit.fields.name, sourceUrls: [] } } }, [{ id: 1 }], fields)).toThrow("Evidence URL");
});

test("audit template covers abbreviations and excludes legacy schedule projections", () => {
  const template = auditModule.auditTemplate({ id: 8, name: "Example", abbreviation: "EX" }, EDITABLE_FESTIVAL_FIELDS);
  expect(template.fields.name.currentValue).toBe("Example");
  expect(template.fields.abbreviation.currentValue).toBe("EX");
  expect(template.fields.dateBegin).toBeUndefined();
  expect(Object.keys(template.fields)).toHaveLength(EDITABLE_FESTIVAL_FIELDS.size - 4);
});
