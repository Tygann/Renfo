import { describe, expect, it } from "vitest";

import {
  formatReviewEmptyState,
  formatReviewFieldValue,
  formatReviewSummary,
  formatSubmissionEmptyState,
  formatSubmissionSummary,
  getOrderedReviewEntries,
  normalizeReviewFilter,
  getReviewedSubmissions,
  getReviewCounts,
  normalizeSubmissionsFilter,
} from "../../src/features/review.js";
import {
  getDaysUntilFestivalStart,
  getDerivedFestivalStatus,
} from "../../src/lib/festival-utils.js";

describe("review helpers", () => {
  it("shows only approved and rejected submissions in Reviewed", () => {
    const items = ["pending", "approved", "rejected", "withdrawn"].map((status) => ({
      status,
    }));
    expect(getReviewedSubmissions(items).map((item) => item.status)).toEqual([
      "approved",
      "rejected",
    ]);
    expect(normalizeReviewFilter("reviewed")).toBe("reviewed");
    expect(formatReviewSummary(2, "reviewed")).toBe("2 reviewed submissions.");
    expect(formatReviewEmptyState("reviewed")).toBe("No reviewed submissions yet.");
    expect(getReviewCounts(items)).toEqual({ pending: 1, reviewed: 2, all: 4 });
    expect(getReviewCounts([])).toEqual({ pending: 0, reviewed: 0, all: 0 });
  });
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

    expect(ordered.map(([fieldName]) => fieldName)).toEqual(["city", "website", "zebra"]);
  });

  it("keeps location metadata grouped after the street address fields", () => {
    const ordered = getOrderedReviewEntries({
      latitude: "30.2672",
      zip: "78701",
      address: "123 Main St",
      placeId: "abc123",
      longitude: "-97.7431",
    });

    expect(ordered.map(([fieldName]) => fieldName)).toEqual([
      "address",
      "zip",
      "latitude",
      "longitude",
      "placeId",
    ]);
  });

  it("omits the legacy status field from review entries", () => {
    const ordered = getOrderedReviewEntries({
      status: "Active",
      dateBegin: "2026-03-15",
      city: "Austin",
    });

    expect(ordered.map(([fieldName]) => fieldName)).toEqual(["dateBegin", "city"]);
  });

  it("normalizes submissions filter inputs", () => {
    expect(normalizeSubmissionsFilter("Pending")).toBe("pending");
    expect(normalizeSubmissionsFilter("other")).toBe("all");
  });

  it("formats submission summaries and empty states consistently", () => {
    expect(formatSubmissionSummary(0, "all")).toBe("0 submissions.");
    expect(formatSubmissionSummary(1, "approved")).toBe("1 approved submission.");
    expect(formatSubmissionEmptyState("pending")).toBe("No pending submissions yet.");
  });

  it("formats review summaries and empty states consistently", () => {
    expect(normalizeReviewFilter("all")).toBe("all");
    expect(normalizeReviewFilter("other")).toBe("pending");
    expect(formatReviewSummary(0, "pending")).toBe("0 submissions awaiting review.");
    expect(formatReviewSummary(2, "all")).toBe("2 review submissions.");
    expect(formatReviewEmptyState("all")).toBe("No review submissions yet.");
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
