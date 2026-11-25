import { expect, test } from "vitest";
import { reviseSchedule } from "../scripts/monitor-schedule-revision.js";

const proposal = (startDate, endDate) => ({ season: { startDate, endDate, scheduleCompleteness: "unknown" }, dates: [] });

test("Carolina expands 16 weekend openings and replays without duplicates", () => {
  const hours = { openingTime: "09:30", closingTime: "17:30" };
  const options = { recurring: { weekdays: { 0: hours, 6: hours } } };
  const revised = reviseSchedule(proposal("2027-10-02", "2027-11-21"), options);
  expect(revised.dates).toHaveLength(16);
  expect(revised.dates.every(date => date.openingTime === "09:30" && date.closingTime === "17:30")).toBe(true);
  expect(reviseSchedule(revised, options)).toEqual(revised);
});

test("Tennessee includes Memorial Day with unverified hours blank", () => {
  const revised = reviseSchedule(proposal("2027-05-01", "2027-05-31"), {
    recurring: { weekdays: { 0: null, 6: null }, extraDates: { "2027-05-31": null } },
  });
  expect(revised.dates).toHaveLength(11);
  expect(revised.dates.at(-1)).toMatchObject({ startDate: "2027-05-31", openingTime: null, closingTime: null });
});

test("Cavern City retains historical openings and evidence while clearing the checkout", () => {
  const original = proposal("2026-09-25", "2026-09-26");
  const url = "https://www.simpletix.com/e/5th-annual-cavern-city-renaissance-festiva-tickets-277281";
  original.season.ticketUrl = url;
  original.dates = [{ id: 5, startDate: "2026-09-25", openingTime: "16:00", ticketUrl: url },
    { id: 6, startDate: "2026-09-26", openingTime: "10:00" }];
  original.evidence = [{ url }];
  const revised = reviseSchedule(original, { expiredTicketUrls: [url] });
  expect(revised.season.ticketUrl).toBeNull();
  expect(revised.dates).toEqual([{ ...original.dates[0], ticketUrl: null }, original.dates[1]]);
  expect(revised.evidence).toEqual(original.evidence);
});
