import { describe, expect, it } from "vitest";

import {
  formatReviewFieldValue,
  getOrderedReviewEntries,
  normalizeSubmissionsFilter,
} from "../../src/features/review.js";
import {
  getDaysUntilFestivalStart,
  getDerivedFestivalStatus,
} from "../../src/lib/festival-utils.js";

describe("review helpers", () => {
  it("renders cleared values distinctly from missing values", () => {
    expect(formatReviewFieldValue(null)).toBe("Cleared");
    expect(formatReviewFieldValue("")).toBe("Not provided");
  });

  it("orders known review fields ahead of unknown ones", () => {
    const ordered = getOrderedReviewEntries({
      website: "https://example.com",
      city: "Austin",
      zebra: "last",
    });

    expect(ordered.map(([fieldName]) => fieldName)).toEqual(["website", "city", "zebra"]);
  });

  it("normalizes submissions filter inputs", () => {
    expect(normalizeSubmissionsFilter("Pending")).toBe("pending");
    expect(normalizeSubmissionsFilter("other")).toBe("all");
  });
});

describe("festival status helpers", () => {
  it("derives upcoming status and countdown from start/end dates", () => {
    const festival = {
      dateBegin: "2026-03-15",
      dateEnd: "2026-03-20",
    };
    const now = new Date("2026-03-10T12:00:00");

    expect(getDerivedFestivalStatus(festival, now)).toBe("Upcoming");
    expect(getDaysUntilFestivalStart(festival, now)).toBe(5);
  });
});
