import { describe, it, expect } from "vitest";
import {
  calendarLabel,
  rangeLabel,
  hoursLabel,
} from "../../src/features/schedule-display.js";
describe("public schedule formatting", () => {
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
