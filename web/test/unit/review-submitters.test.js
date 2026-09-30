import { expect, it } from "vitest";
import { BOT_USER_ID } from "../../src/features/bulk-review.js";
import { reviewSubmitters } from "../../src/features/review-submitters.js";

it("deduplicates users while keeping identical names separate", () => {
  expect(
    reviewSubmitters([
      { submittedBy: "a", submitter: { username: "Alex" } },
      { submittedBy: "b", submitter: { username: "Alex" } },
      { submittedBy: "a", submitter: { username: "Alex" } },
      { submittedBy: BOT_USER_ID },
    ]),
  ).toEqual([
    { id: "a", name: "Alex" },
    { id: "b", name: "Alex (2)" },
    { id: BOT_USER_ID, name: "Renfo Bot" },
  ]);
});

it("offers only submitters with submissions", () => {
  expect(reviewSubmitters([])).toEqual([]);
  expect(reviewSubmitters([{ submittedBy: BOT_USER_ID }])).toEqual([
    { id: BOT_USER_ID, name: "Renfo Bot" },
  ]);
});
