import { describe, expect, it } from "vitest";

import {
  SUBMISSION_MODES,
  getSubmissionSections,
} from "../../src/features/festival-submission-schema.js";

describe("festival submission schema", () => {
  it("keeps review sections aligned around location and resources", () => {
    const sections = getSubmissionSections(SUBMISSION_MODES.review);
    const byId = new Map(sections.map((section) => [section.id, section]));

    expect(byId.get("contact")?.fields).toEqual(["phone", "email"]);
    expect(byId.get("location")?.fields).toEqual([
      "address",
      "city",
      "state",
      "zip",
      "latitude",
      "longitude",
      "placeId",
    ]);
    expect(byId.get("resources")?.fields).toEqual(["website", "tickets", "lostAndFound"]);
  });
});
