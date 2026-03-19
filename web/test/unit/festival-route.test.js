import { describe, expect, it } from "vitest";

import {
  buildFestivalRouteUrl,
  buildFestivalShareUrl,
  FESTIVAL_ROUTE_PATH_PREFIX,
  findFestivalByRouteValue,
  getFestivalRouteValue,
  readFestivalRoutePathValue,
  readFestivalRouteValue,
} from "../../src/features/festival-route.js";

describe("festival route helpers", () => {
  it("reads a normalized festival route value from the current search string", () => {
    expect(
      readFestivalRouteValue({
        search: "?festival=TX-AF&view=map",
      }),
    ).toBe("tx-af");
  });

  it("reads the canonical festival route from the pathname before the legacy query", () => {
    expect(
      readFestivalRoutePathValue({
        pathname: `${FESTIVAL_ROUTE_PATH_PREFIX}/Texas-Ren-Faire/`,
      }),
    ).toBe("texas-ren-faire");
    expect(
      readFestivalRouteValue({
        pathname: `${FESTIVAL_ROUTE_PATH_PREFIX}/wi-mock-festival-one`,
        search: "?festival=legacy-query",
      }),
    ).toBe("wi-mock-festival-one");
  });

  it("builds a route url while preserving unrelated query params and hashes", () => {
    expect(
      buildFestivalRouteUrl("wi-af", {
        pathname: `${FESTIVAL_ROUTE_PATH_PREFIX}/old-route`,
        search: "?view=map&festival=old-route",
        hash: "#section",
      }),
    ).toBe(`${FESTIVAL_ROUTE_PATH_PREFIX}/wi-af?view=map#section`);

    expect(
      buildFestivalRouteUrl(null, {
        pathname: `${FESTIVAL_ROUTE_PATH_PREFIX}/wi-af`,
        search: "?view=map&festival=wi-af",
        hash: "#section",
      }),
    ).toBe("/?view=map#section");
  });

  it("builds an absolute share url without carrying over query params or hashes", () => {
    expect(
      buildFestivalShareUrl(
        {
          id: 42,
          slug: "wi-bristol-renfaire",
        },
        {
          origin: "https://www.renfo.app",
          search: "?view=map",
          hash: "#details",
        },
      ),
    ).toBe("https://www.renfo.app/f/wi-bristol-renfaire");
  });

  it("prefers the public slug and falls back to the festival id", () => {
    expect(
      getFestivalRouteValue({
        id: 42,
        slug: "wi-bristol-renfaire",
      }),
    ).toBe("wi-bristol-renfaire");
    expect(
      getFestivalRouteValue({
        id: 42,
      }),
    ).toBe("42");
  });

  it("finds festivals by slug first and falls back to matching ids", () => {
    const festivals = [
      { id: 7, slug: "wi-mock-festival-one", name: "Mock Festival One" },
      { id: 12, name: "Fallback Id Festival" },
    ];

    expect(findFestivalByRouteValue(festivals, "WI-MOCK-FESTIVAL-ONE")).toMatchObject({
      id: 7,
    });
    expect(findFestivalByRouteValue(festivals, "12")).toMatchObject({
      id: 12,
    });
    expect(findFestivalByRouteValue(festivals, "missing")).toBeNull();
  });
});
