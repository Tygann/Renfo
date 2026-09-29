import { describe, expect, it } from "vitest";
import { normalizeMonitoringCheck } from "../../lib/festival-monitoring.js";
import { handleScheduleRequest } from "../../routes/schedules.js";

const check = { festivalId: 1, outcome: "unchanged", sourceUrls: ["https://example.org/2027"], nextCheckAt: "2026-10-10T10:00:00Z" };
describe("monitoring boundary", () => {
  it("rejects arbitrary actor identities, unsafe sources and invented submission references", () => {
    expect(() => normalizeMonitoringCheck({ ...check, actorId: "admin" })).toThrow("invalid_monitoring_fields");
    expect(() => normalizeMonitoringCheck({ ...check, sourceUrls: ["javascript:alert(1)"] })).toThrow("invalid_source_url");
    expect(() => normalizeMonitoringCheck({ ...check, outcome: "submitted" })).toThrow("invalid_submission_reference");
    expect(normalizeMonitoringCheck(check).submissionId).toBeNull();
  });
  it("requires authentication for state, history and recording", async () => {
    for (const [path, method] of [["state", "GET"], ["checks", "GET"], ["checks", "POST"]]) {
      const response = await handleScheduleRequest(new Request(`https://www.renfo.app/api/v1/monitoring/${path}`, { method }), {}, {}, {});
      expect(response.status).toBe(401);
    }
  });
  it("allows a unified edit to link both scopes while rejecting conflicting references", () => {
    const id = "10000000-0000-4000-8000-000000000003";
    expect(normalizeMonitoringCheck({ ...check, scope: "details", outcome: "submitted", editSubmissionId: id }).editSubmissionId).toBe(id);
    expect(() => normalizeMonitoringCheck({ ...check, scope: "details", outcome: "submitted", submissionId: id })).toThrow("invalid_submission_reference");
    expect(normalizeMonitoringCheck({ ...check, scope: "schedule", outcome: "submitted", editSubmissionId: id }).editSubmissionId).toBe(id);
    expect(() => normalizeMonitoringCheck({ ...check, scope: "schedule", submissionId: id, editSubmissionId: id })).toThrow("invalid_submission_reference");
  });
});
