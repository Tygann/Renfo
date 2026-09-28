import { describe, expect, it } from "vitest";
import { formatTimeRange } from "../../src/lib/festival-utils.js";

describe("festival hour summary", () => {
  it("labels a lone opening or closing time", () => {
    expect(formatTimeRange({ timeBegin: "10:00", timeEnd: null })).toBe(
      "Opens at 10:00 AM",
    );
    expect(formatTimeRange({ timeBegin: null, timeEnd: "17:00" })).toBe(
      "Closes at 5:00 PM",
    );
  });
});
