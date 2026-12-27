import { describe, expect, it, vi } from "vitest";

import {
  fetchFestivalFeed,
  loadFestivals,
  mapFestivalFeedItem,
} from "../../src/features/festival-feed.js";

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

  it("derives a consistent state name from the state code", () => {
    const mapped = mapFestivalFeedItem(
      {
        id: 11,
        name: "State Festival",
        city: "Albany",
        state: "ny",
      },
      new Date("2026-03-10T12:00:00"),
    );

    expect(mapped.state).toBe("NY");
    expect(mapped.subtitle).toBe("Albany, NY");
  });

  it("prefers explicit asset keys over legacy derived asset filenames", () => {
    const mapped = mapFestivalFeedItem(
      {
        id: 9,
        name: "Asset Festival",
        city: "Austin",
        state: "TX",
        abbreviation: "AF",
        logoKey: "festivals/9/logo.abc123.webp",
        mapKey: "festivals/9/map.def456.png",
        campKey: "https://assets.renfo.app/festivals/9/camp.ghi789.png",
      },
      new Date("2026-03-10T12:00:00"),
    );

    expect(mapped.logoAssetUrl).toBe(
      "https://assets.renfo.app/festivals/9/logo.abc123.webp",
    );
    expect(mapped.mapAssetUrl).toBe(
      "https://assets.renfo.app/festivals/9/map.def456.png",
    );
    expect(mapped.campAssetUrl).toBe(
      "https://assets.renfo.app/festivals/9/camp.ghi789.png",
    );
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

  it("falls back to the legacy derived asset filename when no explicit key is present", () => {
    const mapped = mapFestivalFeedItem(
      {
        id: 4,
        name: "Legacy Asset Festival",
        city: "Austin",
        state: "TX",
        abbreviation: "AF",
      },
      new Date("2026-03-10T12:00:00"),
    );

    expect(mapped.logoAssetUrl).toBe("https://assets.renfo.app/tx-af-logo.png");
    expect(mapped.mapAssetUrl).toBe("https://assets.renfo.app/tx-af-map.png");
    expect(mapped.campAssetUrl).toBe("https://assets.renfo.app/tx-af-camp.png");
  });

  it("reads feed metadata headers from the API response", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify([{ id: 1, name: "Test Festival" }]), {
        status: 200,
        headers: {
          "X-Renfo-Data-State": "stale",
          "X-Renfo-Data-Source": "service-worker-cache",
          "X-Renfo-Stale-As-Of": "2026-03-10T12:00:00.000Z",
          "Last-Modified": "Tue, 10 Mar 2026 12:00:00 GMT",
          ETag: '"festival-feed"',
        },
      }),
    );

    const result = await fetchFestivalFeed("/api/festivals", fetchImpl);

    expect(fetchImpl).toHaveBeenCalledWith("/api/festivals");
    expect(result).toEqual({
      festivals: [{ id: 1, name: "Test Festival" }],
      metadata: {
        dataState: "stale",
        dataSource: "service-worker-cache",
        staleAsOf: "2026-03-10T12:00:00.000Z",
        lastModified: "Tue, 10 Mar 2026 12:00:00 GMT",
        etag: '"festival-feed"',
      },
    });
  });

  it("returns mapped festivals and metadata from loadFestivals", async () => {
    const result = await loadFestivals({
      apiUrl: "/api/festivals",
      fetchFeed: vi.fn().mockResolvedValue({
        festivals: [
          {
            id: 3,
            name: "Offline Festival",
            city: "Austin",
            state: "TX",
            latitude: "30.2672",
            longitude: "-97.7431",
          },
        ],
        metadata: {
          dataState: "stale",
          dataSource: "service-worker-cache",
          staleAsOf: "2026-03-10T12:00:00.000Z",
        },
      }),
      now: new Date("2026-03-10T12:00:00"),
    });

    expect(result.metadata).toMatchObject({
      dataState: "stale",
      dataSource: "service-worker-cache",
      staleAsOf: "2026-03-10T12:00:00.000Z",
    });
    expect(result.festivals).toHaveLength(1);
    expect(result.festivals[0]).toMatchObject({
      id: 3,
      name: "Offline Festival",
      lat: 30.2672,
      lng: -97.7431,
    });
  });
  it("distinguishes an empty catalog from a malformed successful response", async () => {
    await expect(
      loadFestivals({
        apiUrl: "/api/festivals",
        fetchFeed: async () => ({ festivals: [] }),
      }),
    ).resolves.toMatchObject({ festivals: [] });
    await expect(
      loadFestivals({
        apiUrl: "/api/festivals",
        fetchFeed: async () => ({ festivals: { error: "Offline" } }),
      }),
    ).rejects.toThrow(/invalid festival feed/i);
  });
});
