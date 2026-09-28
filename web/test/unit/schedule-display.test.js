import { describe, it, expect } from "vitest";
import {
  calendarLabel,
  compactRangeLabel,
  rangeLabel,
  hoursLabel,
  groupOpenings,
  selectVisibleSeason,
  hasUsefulSchedule,
} from "../../src/features/schedule-display.js";
describe("public schedule formatting", () => {
  it("groups consecutive themed days without hiding differing hours or cancellations", () => {
    const day = (date, extra = {}) => ({
      start_date: date,
      end_date: date,
      theme: "Theme",
      event_status: "scheduled",
      closing_time: "20:00",
      ...extra,
    });
    const rows = [
      day("2026-10-10"),
      day("2026-10-11"),
      day("2026-10-17"),
      day("2026-10-18", { closing_time: "17:00" }),
      day("2026-10-19", { event_status: "cancelled" }),
    ];
    expect(groupOpenings(rows).map((group) => group.length)).toEqual([2, 1, 1, 1]);
    expect(rows).toHaveLength(5);
  });
  it("groups consecutive ordinary days only when their details match", () => {
    const day = (date, extra = {}) => ({
      start_date: date,
      end_date: date,
      theme: null,
      event_type: "general_admission",
      event_status: "scheduled",
      opening_time: "11:00",
      closing_time: "18:00",
      ...extra,
    });
    expect(
      groupOpenings([
        day("2024-10-05"),
        day("2024-10-06"),
        day("2024-10-12"),
        day("2024-10-13", { closing_time: "17:00" }),
      ]).map((group) => group.length),
    ).toEqual([2, 1, 1]);
  });
  it("keeps calendar days stable and labels partial ranges", () => {
    expect(calendarLabel("2027-10-02")).toBe("Oct 2, 2027");
    expect(rangeLabel("2027-10-02", null)).toBe("Oct 2, 2027 – TBD");
  });
  it("does not invent unknown hours", () => {
    expect(hoursLabel("10:00:00", null)).toBe(
      "Opens 10:00 AM · Closing time not announced",
    );
    expect(hoursLabel(null, null)).toBe("Hours not announced");
  });
});

it("prefers ongoing over future seasons and excludes history", () => {
  const season = (start, end) => ({
    start_date: start,
    end_date: end,
    event_status: "scheduled",
    timezone: "America/Chicago",
  });
  const ongoing = season("2026-09-01", "2026-10-01");
  expect(
    selectVisibleSeason(
      [season("2027-09-01", "2027-10-01"), season("2025-09-01", "2025-10-01"), ongoing],
      new Date("2026-09-27T12:00:00Z"),
    ),
  ).toBe(ongoing);
});
it("shows only reviewed history when there is no current or future season", () => {
  const past = (end_date, origin) => ({
    start_date: "2024-10-05",
    end_date,
    event_status: "scheduled",
    timezone: "America/New_York",
    origin,
  });
  const imported = past("2025-10-20", "legacy");
  const reviewed = past("2024-10-20", "reviewed");
  expect(
    selectVisibleSeason([imported, reviewed], new Date("2026-09-28T12:00:00Z")),
  ).toBe(reviewed);
  expect(selectVisibleSeason([imported], new Date("2026-09-28T12:00:00Z"))).toBeNull();
});
it("hides plain continuous schedules but exposes themes and separated weekends", () => {
  const day = (date) => ({
    start_date: date,
    end_date: date,
    event_type: "general_admission",
    event_status: "scheduled",
    opening_time: "09:00",
    closing_time: "20:00",
  });
  expect(hasUsefulSchedule([])).toBe(false);
  expect(hasUsefulSchedule([day("2026-10-10"), day("2026-10-11")])).toBe(false);
  expect(hasUsefulSchedule([day("2026-10-10"), day("2026-10-17")])).toBe(true);
  expect(hasUsefulSchedule([{ ...day("2026-10-10"), theme: "Oktoberfest" }])).toBe(true);
});

it("compacts dates without losing month or year boundaries", () => {
  expect(compactRangeLabel("2026-10-10", "2026-10-11")).toBe("Oct 10–11");
  expect(compactRangeLabel("2026-10-31", "2026-11-01")).toBe("Oct 31 – Nov 1");
  expect(compactRangeLabel("2026-12-31", "2027-01-01")).toBe(
    "Dec 31, 2026 – Jan 1, 2027",
  );
});
