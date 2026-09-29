import { describe, expect, it, vi, afterEach } from "vitest";
import { isCalendarDate, normalizeScheduleProposal, festivalLocalDate } from "../../lib/festival-schedules.js";
import { handleScheduleRequest } from "../../routes/schedules.js";
import { listScheduleSubmissions } from "../../domain/festival-schedules.js";
import { mapReviewWorkflowErrorResponse } from "../../domain/submissions.js";

const body = () => ({ festivalId: 1, expectedVersion: 0, season: { label: "2027", startDate: "2027-10-02", endDate: "2027-10-10", timezone: "America/Chicago", dateStatus: "confirmed", eventStatus: "scheduled", scheduleCompleteness: "unknown" }, dates: [], evidence: [{ url: "https://example.org", sourceType: "festival_website", excerpt: "Announced dates" }] });
afterEach(() => vi.unstubAllGlobals());
describe("schedule contract", () => {
  it("explains why an ambiguous legacy edit cannot be approved", async () => {
    const response = mapReviewWorkflowErrorResponse(new Error('Supabase approval failed: schedule_api_required'), {});
    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe("schedule_api_required");
  });
  it("rejects impossible calendar dates and mismatched statuses", () => {
    expect(isCalendarDate("2027-02-29")).toBe(false);
    expect(isCalendarDate("2028-02-29")).toBe(true);
    const value = body(); value.season.dateStatus = "tbd";
    expect(() => normalizeScheduleProposal(value)).toThrow("invalid_season_range");
  });
  it("requires evidence and rejects unrelated identity changes", () => {
    expect(() => normalizeScheduleProposal({ ...body(), evidence: [] })).toThrow("evidence_required");
    expect(() => normalizeScheduleProposal({ ...body(), website: "https://example.org" })).toThrow("invalid_schedule_fields");
  });
  it("uses the festival's calendar date around local midnight", () => {
    expect(festivalLocalDate(new Date("2026-10-11T02:00:00Z"), "America/Chicago")).toBe("2026-10-10");
    expect(festivalLocalDate(new Date("2026-10-11T06:00:00Z"), "America/Chicago")).toBe("2026-10-11");
  });
  it("requires authentication before accepting proposals", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    const result = await handleScheduleRequest(new Request("https://www.renfo.app/api/v1/schedule-submissions", { method: "POST", body: JSON.stringify(body()) }), {}, {}, {});
    expect(result.status).toBe(401); expect(fetch).not.toHaveBeenCalled();
  });
  it("rejects invalid pagination before calling Supabase", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    const result = await handleScheduleRequest(new Request("https://www.renfo.app/api/v1/festivals/1/seasons?limit=1000"), {}, {}, {});
    expect(result.status).toBe(400); expect(fetch).not.toHaveBeenCalled();
  });
  it("reports dependency failures without returning raw SQL or credentials", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("secret internal details")));
    const result = await handleScheduleRequest(new Request("https://www.renfo.app/api/v1/festivals/1/seasons"), { SUPABASE_URL: "https://example.supabase.co", SUPABASE_API_KEY: "sb_publishable_test" }, {}, {});
    expect(result.status).toBe(503); expect(await result.json()).toEqual({ error: "schedule_service_unavailable" });
  });
  it("hides internal schedule rows linked to a unified edit", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response("[]", { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    await listScheduleSubmissions({ SUPABASE_URL: "https://example.supabase.co", SUPABASE_API_KEY: "sb_publishable_test" }, "token", { offset: 0, limit: 50, status: "approved", userId: null });
    expect(new URL(fetch.mock.calls[0][0]).searchParams.get("parent_edit_submission_id")).toBe("is.null");
  });
});
