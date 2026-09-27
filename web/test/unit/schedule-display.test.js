import { describe, it, expect } from "vitest";
import {
  calendarLabel,
  rangeLabel,
  hoursLabel,
  groupOpenings,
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
