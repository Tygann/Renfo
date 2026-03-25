import {
  getDerivedFestivalStatus,
  mapFestivalRecord,
  readFestivalFeedMetadata,
} from "@/features/festivals/lib/festivalMappers";

describe("festival record mapping", () => {
  it("normalizes coordinates, route keys, and explicit asset keys", () => {
    const festival = mapFestivalRecord(
      {
        id: 9,
        slug: "tx-asset-festival",
        name: "Asset Festival",
        city: "Austin",
        state: "tx",
        latitude: "30.2672",
        longitude: "-97.7431",
        logoKey: "festivals/9/logo.abc123.webp",
      },
      new Date("2026-03-10T12:00:00"),
    );

    expect(festival.stateCode).toBe("TX");
    expect(festival.routeKey).toBe("tx-asset-festival");
    expect(festival.lat).toBe(30.2672);
    expect(festival.lng).toBe(-97.7431);
    expect(festival.logoUrl).toBe(
      "https://assets.renfo.app/festivals/9/logo.abc123.webp",
    );
  });

  it("derives festival status from date ranges and discontinuation", () => {
    expect(
      getDerivedFestivalStatus(
        {
          id: 1,
          dateBegin: "2026-06-06",
          dateEnd: "2026-06-07",
        },
        new Date("2026-03-10T12:00:00"),
      ),
    ).toBe("upcoming");

    expect(
      getDerivedFestivalStatus(
        {
          id: 2,
          dateBegin: "2026-03-06",
          dateEnd: "2026-03-17",
        },
        new Date("2026-03-10T12:00:00"),
      ),
    ).toBe("active");

    expect(
      getDerivedFestivalStatus(
        {
          id: 3,
          discontinued: true,
        },
        new Date("2026-03-10T12:00:00"),
      ),
    ).toBe("discontinued");
  });

  it("reads metadata headers from the public feed response", () => {
    const response = new Response("[]", {
      headers: {
        "X-Renfo-Data-State": "stale",
        "X-Renfo-Data-Source": "kv-snapshot",
        "X-Renfo-Stale-As-Of": "2026-03-10T12:00:00.000Z",
        "Last-Modified": "Tue, 10 Mar 2026 12:00:00 GMT",
        ETag: '"feed"',
      },
    });

    expect(readFestivalFeedMetadata(response)).toEqual({
      dataState: "stale",
      dataSource: "kv-snapshot",
      staleAsOf: "2026-03-10T12:00:00.000Z",
      lastModified: "Tue, 10 Mar 2026 12:00:00 GMT",
      etag: '"feed"',
    });
  });
});
