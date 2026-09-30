import { expect, it } from "vitest";
import { submissionStatusCounts } from "../../src/features/submission-status-picker.js";
import {
  sortReviewSubmissions,
  readReviewSort,
  saveReviewSort,
} from "../../src/features/review-sort.js";
it("remembers valid sort choices and tolerates unavailable storage", () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key),
    setItem: (key, value) => values.set(key, value),
  };
  saveReviewSort("oldest", storage);
  expect(readReviewSort(storage)).toBe("oldest");
  saveReviewSort("invalid", storage);
  expect(readReviewSort(storage)).toBe("newest");
  const blocked = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("blocked");
    },
  };
  expect(readReviewSort(blocked)).toBe("newest");
  expect(() => saveReviewSort("oldest", blocked)).not.toThrow();
});
it("counts all statuses without losing withdrawn submissions from All", () => {
  expect(
    submissionStatusCounts(
      ["pending", "approved", "rejected", "withdrawn"].map((status) => ({ status })),
    ),
  ).toEqual({ all: 4, pending: 1, approved: 1, rejected: 1 });
});
it("sorts without mutating the queue and uses review time when requested", () => {
  const rows = [
    { id: "a", createdAt: "2026-01-01", reviewedAt: "2026-03-01" },
    { id: "b", createdAt: "2026-02-01", reviewedAt: "2026-02-01" },
  ];
  expect(sortReviewSubmissions(rows).map((row) => row.id)).toEqual(["b", "a"]);
  expect(sortReviewSubmissions(rows, "oldest").map((row) => row.id)).toEqual(["a", "b"]);
  expect(sortReviewSubmissions(rows, "reviewed").map((row) => row.id)).toEqual([
    "a",
    "b",
  ]);
  expect(rows[0].id).toBe("a");
});
