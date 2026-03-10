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
});
