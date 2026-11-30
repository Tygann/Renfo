import { afterEach, expect, test, vi } from "vitest";
import { proposeMonitorSchedule } from "../../domain/monitor-schedule-proposals.js";
import { normalizeScheduleProposal } from "../../lib/festival-schedules.js";
import { normalizeSubmissionId } from "../../lib/festival-submissions.js";

const source = { festivalId: 7, scope: "schedule", url: "https://rennfest.com/" };
const env = { SUPABASE_URL: "https://database.example", SUPABASE_ANON_KEY: "test-key" };
const year = new Date().getUTCFullYear() + 1;
const announcement = `<strong>August 28, 29; September 4, 5, 6, 11, 12, 18,\n19, 25, 26; October 2, 3, 9, 10, 16, 17, 23, &amp; 24, ${year}</strong><br />10am to 7pm</span>`;

afterEach(() => vi.restoreAllMocks());

function upstream(html, seasons = []) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async url => {
    if (url === source.url) return new Response(html);
    return Response.json(new URL(url).pathname.endsWith("/festivals") ? [{ id: 7, schedule_version: 4 }] : seasons);
  });
}

test("Maryland creates a moderation proposal with all 19 opening days and a stable accepted key", async () => {
  upstream(announcement.repeat(2));
  const submit = vi.fn(async () => Response.json({ id: "proposal" }));
  expect(await proposeMonitorSchedule(env, source, submit)).toEqual({ outcome: "schedule_proposal_recorded", proposalId: "proposal" });
  await proposeMonitorSchedule(env, source, submit);
  const [endpoint, { key, proposal }] = submit.mock.calls[0];
  expect(endpoint).toBe("/api/festival-edits");
  expect(normalizeSubmissionId(key)).toBe(key);
  expect(submit.mock.calls[1]).toEqual(submit.mock.calls[0]);
  const validated = normalizeScheduleProposal(proposal.scheduleProposal);
  expect(validated.expectedVersion).toBe(4);
  expect(validated.dates).toHaveLength(19);
  expect(validated.dates.at(-1).startDate).toBe(`${year}-10-24`);
});

test("an existing season or an ambiguous announcement is withheld from automatic submission", async () => {
  const fetcher = upstream(announcement, [{ year }]);
  const submit = vi.fn();
  expect(await proposeMonitorSchedule(env, source, submit)).toEqual({ outcome: "schedule_requires_comparison" });
  fetcher.mockResolvedValueOnce(new Response(announcement + announcement.replace("August 28", "August 27")));
  expect(await proposeMonitorSchedule(env, source, submit)).toEqual({ outcome: "schedule_needs_review" });
  expect(submit).not.toHaveBeenCalled();
});

test("a published season with the same days and hours leaves the review queue alone", async () => {
  const shortAnnouncement = `<strong>August 28, 29, ${year}</strong><br />10am to 7pm</span>`;
  const season = { id: "f21b1ebd-03a3-4f13-81c2-67591c9bca91", year, date_status: "confirmed", event_status: "scheduled",
    schedule_completeness: "complete", timezone: "America/New_York", start_date: `${year}-08-28`, end_date: `${year}-08-29` };
  const fetcher = upstream(shortAnnouncement, [season]);
  fetcher.mockImplementation(async url => {
    if (url === source.url) return new Response(shortAnnouncement);
    const table = new URL(url).pathname.split("/").at(-1);
    if (table === "festivals") return Response.json([{ id: 7, schedule_version: 4 }]);
    if (table === "festival_seasons") return Response.json([season]);
    return Response.json([season.start_date, season.end_date].map((date, index) => ({ id: index + 1, start_date: date, end_date: date,
      event_status: "scheduled", event_type: "general_admission", opening_time: "10:00:00", closing_time: "19:00:00",
      theme: "Royal court", admission_type: "included" })));
  });
  const submit = vi.fn();
  expect(await proposeMonitorSchedule(env, source, submit)).toEqual({ outcome: "schedule_matches_catalog" });
  expect(submit).not.toHaveBeenCalled();
  fetcher.mockResolvedValueOnce(new Response(shortAnnouncement.replace("7pm", "6:30pm")));
  submit.mockImplementation(async () => Response.json({ id: "hours-update" }));
  expect(await proposeMonitorSchedule(env, source, submit)).toEqual({ outcome: "schedule_proposal_recorded", proposalId: "hours-update" });
  const validated = normalizeScheduleProposal(submit.mock.calls[0][1].proposal.scheduleProposal);
  expect(validated.dates[0]).toMatchObject({ id: 1, theme: "Royal court", closingTime: "18:30:00" });
});
