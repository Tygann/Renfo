import { describe, expect, it } from "vitest";

import {
  sanitizeProposedChanges,
  sanitizeProposedFestivalForCreate,
} from "../../cloudflare/lib/festival-submissions.js";

describe("festival submission sanitization", () => {
  it("preserves explicit nulls for clearable edit fields", () => {
    const result = sanitizeProposedChanges({
      website: null,
      lostAndFound: "mailto:lost@example.com",
    });

    expect(result.error).toBeNull();
    expect(result.value).toEqual({
      website: null,
      lostAndFound: "mailto:lost@example.com",
    });
  });

  it("rejects clearing non-clearable edit fields", () => {
    const result = sanitizeProposedChanges({
      city: null,
    });

    expect(result.value).toBeNull();
    expect(result.error).toMatch(/invalid value/i);
  });

  it("allows empty proposed changes when an asset upload will accompany the edit", () => {
    const result = sanitizeProposedChanges({}, { allowEmpty: true });

    expect(result.error).toBeNull();
    expect(result.value).toEqual({});
  });

  it("accepts coordinate and Apple Place ID edits", () => {
    const result = sanitizeProposedChanges({
      name: "Updated Festival Name",
      latitude: "30.2672",
      longitude: "-97.7431",
      placeId: "abc123",
    });

    expect(result.error).toBeNull();
    expect(result.value).toEqual({
      name: "Updated Festival Name",
      latitude: 30.2672,
      longitude: -97.7431,
      placeId: "abc123",
    });
  });

  it("requires latitude and longitude together for create submissions", () => {
    const result = sanitizeProposedFestivalForCreate({
      name: "Test Festival",
      address: "123 Main St",
      city: "Austin",
      state: "TX",
      zip: "78701",
      latitude: "30.2672",
    });

    expect(result.value).toBeNull();
    expect(result.error).toMatch(/both latitude and longitude together/i);
  });

  it("does not inject the legacy status field into create submissions", () => {
    const result = sanitizeProposedFestivalForCreate({
      name: "Test Festival",
      address: "123 Main St",
      city: "Austin",
      state: "TX",
      zip: "78701",
    });

    expect(result.error).toBeNull();
    expect(result.value).not.toHaveProperty("status");
  });
});
