import { describe, expect, it } from "vitest";

import {
  sanitizeProposedChanges,
  sanitizeProposedFestivalForCreate,
} from "../../lib/festival-submissions.js";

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

  it("accepts a reviewed abbreviation change", () => {
    expect(sanitizeProposedChanges({ abbreviation: "  NEW  " })).toEqual({
      value: { abbreviation: "NEW" }, error: null,
    });
  });

  it("normalizes valid states to codes and derived names", () => {
    const editResult = sanitizeProposedChanges({
      state: "new york",
    });
    const createResult = sanitizeProposedFestivalForCreate({
      name: "Test Festival",
      address: "123 Main St",
      city: "Albany",
      state: "ny",
      zip: "12207",
    });

    expect(editResult.error).toBeNull();
    expect(editResult.value).toMatchObject({ state: "NY" });
    expect(createResult.error).toBeNull();
    expect(createResult.value).toMatchObject({ state: "NY" });
  });

  it("rejects invalid states for edit and create submissions", () => {
    const editResult = sanitizeProposedChanges({
      state: "ZZ",
    });
    const createResult = sanitizeProposedFestivalForCreate({
      name: "Test Festival",
      address: "123 Main St",
      city: "Austin",
      state: "ZZ",
      zip: "78701",
    });

    expect(editResult.value).toBeNull();
    expect(editResult.error).toMatch(/invalid value/i);
    expect(createResult.value).toBeNull();
    expect(createResult.error).toMatch(/invalid value/i);
  });
});
