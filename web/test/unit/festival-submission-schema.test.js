import { describe, expect, it } from "vitest";

import {
  CREATE_SUBMISSION_PLACEMENTS,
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

  it("splits create fields between default and advanced sections", () => {
    const basicSections = getSubmissionSections(SUBMISSION_MODES.create, {
      createPlacement: CREATE_SUBMISSION_PLACEMENTS.basic,
    });
    const advancedSections = getSubmissionSections(SUBMISSION_MODES.create, {
      createPlacement: CREATE_SUBMISSION_PLACEMENTS.advanced,
    });
    const basicById = new Map(basicSections.map((section) => [section.id, section]));
    const advancedById = new Map(
      advancedSections.map((section) => [section.id, section]),
    );

    expect(basicById.get("festival")?.fields).toEqual(["name"]);
    expect(basicById.get("location")?.fields).toEqual([
      "address",
      "city",
      "state",
      "zip",
    ]);
    expect(advancedById.get("location")?.fields).toEqual([
      "latitude",
      "longitude",
      "placeId",
    ]);
    expect(advancedById.get("resources")?.fields).toEqual([
      "website",
      "tickets",
      "lostAndFound",
    ]);
  });
});
