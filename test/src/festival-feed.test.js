import { describe, expect, it } from "vitest";

import { mapFestivalFeedItem } from "../../src/features/festival-feed.js";

describe("festival feed mapping", () => {
  it("normalizes valid string coordinates to numbers", () => {
    const mapped = mapFestivalFeedItem(
      {
        id: 1,
        name: "Test Festival",
        city: "Austin",
        state: "TX",
        latitude: "30.2672",
        longitude: "-97.7431",
        placeID: "  abc123  ",
      },
      new Date("2026-03-10T12:00:00"),
    );

    expect(mapped.latitude).toBe(30.2672);
    expect(mapped.longitude).toBe(-97.7431);
    expect(mapped.lat).toBe(30.2672);
    expect(mapped.lng).toBe(-97.7431);
    expect(mapped.placeId).toBe("abc123");
  });

  it("drops invalid coordinates without dropping the festival", () => {
    const mapped = mapFestivalFeedItem(
      {
        id: 2,
        name: "Address Only Festival",
        city: "Austin",
        state: "TX",
        latitude: "",
        longitude: "999",
      },
      new Date("2026-03-10T12:00:00"),
    );

    expect(mapped.name).toBe("Address Only Festival");
    expect(mapped.latitude).toBeNull();
    expect(mapped.longitude).toBeNull();
    expect(mapped.lat).toBeNull();
    expect(mapped.lng).toBeNull();
  });
});
