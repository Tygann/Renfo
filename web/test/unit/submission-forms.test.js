import { describe, expect, it } from "vitest";

import {
  buildFestivalCreatePayload,
  buildFestivalEditPayload,
} from "../../src/features/submission-forms.js";

function createField({ key, label, readInputValue, serializeValue, required = false }) {
  return {
    key,
    label,
    required,
    readInputValue,
    serializeValue,
  };
}

describe("submission form payload builders", () => {
  it("marks cleared optional edit fields as null", () => {
    const result = buildFestivalEditPayload({
      fields: [
        createField({
          key: "website",
          label: "website",
          readInputValue: () => "",
          serializeValue: () => "",
        }),
      ],
      originalValues: { website: "https://example.com" },
      selectedFestivalId: 42,
      submissionNotes: "Please remove this",
    });

    expect(result.error).toBeUndefined();
    expect(result.payload).toEqual({
      festivalId: 42,
      proposedChanges: {
        website: null,
      },
      submissionNotes: "Please remove this",
    });
  });

  it("rejects clearing non-clearable edit fields", () => {
    const result = buildFestivalEditPayload({
      fields: [
        createField({
          key: "city",
          label: "city",
          readInputValue: () => "",
          serializeValue: () => "",
        }),
      ],
      originalValues: { city: "Austin" },
      selectedFestivalId: 42,
      submissionNotes: "",
    });

    expect(result.payload).toBeUndefined();
    expect(result.error).toMatch(/clearing the city is not supported/i);
  });

  it("allows asset-only edit submissions when explicitly enabled", () => {
    const result = buildFestivalEditPayload({
      fields: [
        createField({
          key: "city",
          label: "city",
          readInputValue: () => "Austin",
          serializeValue: () => "Austin",
        }),
      ],
      originalValues: { city: "Austin" },
      selectedFestivalId: 42,
      submissionNotes: "Map update only",
      allowEmptyChanges: true,
      hasAssetUploads: true,
    });

    expect(result.error).toBeUndefined();
    expect(result.payload).toEqual({
      festivalId: 42,
      proposedChanges: {},
      submissionNotes: "Map update only",
      hasAssetUploads: true,
    });
  });

  it("includes updated coordinate and Apple Place ID values in edit payloads", () => {
    const result = buildFestivalEditPayload({
      fields: [
        createField({
          key: "name",
          label: "festival name",
          readInputValue: () => "Updated Festival Name",
          serializeValue: () => "Updated Festival Name",
        }),
        createField({
          key: "latitude",
          label: "latitude",
          readInputValue: () => "30.2672",
          serializeValue: () => "30.2672",
        }),
        createField({
          key: "longitude",
          label: "longitude",
          readInputValue: () => "-97.7431",
          serializeValue: () => "-97.7431",
        }),
        createField({
          key: "placeId",
          label: "apple place id",
          readInputValue: () => "abc123",
          serializeValue: () => "abc123",
        }),
      ],
      originalValues: {
        name: "Original Festival Name",
        latitude: "30.2000",
        longitude: "-97.7000",
        placeId: "",
      },
      selectedFestivalId: 42,
      submissionNotes: "Updated location metadata",
    });

    expect(result.error).toBeUndefined();
    expect(result.payload).toEqual({
      festivalId: 42,
      proposedChanges: {
        name: "Updated Festival Name",
        latitude: "30.2672",
        longitude: "-97.7431",
        placeId: "abc123",
      },
      submissionNotes: "Updated location metadata",
    });
  });

  it("requires latitude and longitude together for new festivals", () => {
    const result = buildFestivalCreatePayload({
      fields: [
        createField({
          key: "name",
          label: "festival name",
          required: true,
          readInputValue: () => "Test Festival",
          serializeValue: () => "Test Festival",
        }),
        createField({
          key: "address",
          label: "street address",
          required: true,
          readInputValue: () => "123 Main St",
          serializeValue: () => "123 Main St",
        }),
        createField({
          key: "city",
          label: "city",
          required: true,
          readInputValue: () => "Austin",
          serializeValue: () => "Austin",
        }),
        createField({
          key: "state",
          label: "state",
          required: true,
          readInputValue: () => "TX",
          serializeValue: () => "TX",
        }),
        createField({
          key: "zip",
          label: "zip code",
          required: true,
          readInputValue: () => "78701",
          serializeValue: () => "78701",
        }),
        createField({
          key: "latitude",
          label: "latitude",
          readInputValue: () => "30.2672",
          serializeValue: () => "30.2672",
        }),
      ],
      submissionNotes: "",
    });

    expect(result.payload).toBeUndefined();
    expect(result.error).toMatch(/both latitude and longitude/i);
  });

  it("rejects invalid create state codes", () => {
    const result = buildFestivalCreatePayload({
      fields: [
        createField({
          key: "name",
          label: "festival name",
          required: true,
          readInputValue: () => "Test Festival",
          serializeValue: () => "Test Festival",
        }),
        createField({
          key: "address",
          label: "street address",
          required: true,
          readInputValue: () => "123 Main St",
          serializeValue: () => "123 Main St",
        }),
        createField({
          key: "city",
          label: "city",
          required: true,
          readInputValue: () => "Austin",
          serializeValue: () => "Austin",
        }),
        createField({
          key: "state",
          label: "state",
          required: true,
          readInputValue: () => "ZZ",
          serializeValue: () => "ZZ",
        }),
        createField({
          key: "zip",
          label: "zip code",
          required: true,
          readInputValue: () => "78701",
          serializeValue: () => "78701",
        }),
      ],
      submissionNotes: "",
    });

    expect(result.payload).toBeUndefined();
    expect(result.error).toMatch(/select a valid state/i);
  });
});
