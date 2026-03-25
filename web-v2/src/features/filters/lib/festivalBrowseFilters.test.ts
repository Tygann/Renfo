import {
  applyFestivalBrowseFilters,
  buildFestivalBrowseSearchParams,
  parseFestivalBrowseFilters,
} from "@/features/filters/lib/festivalBrowseFilters";
import type { Festival } from "@/features/festivals/types/festival";

const FESTIVALS: Festival[] = [
  {
    id: "1",
    numericId: 1,
    slug: "wi-festival-one",
    routeKey: "wi-festival-one",
    name: "Festival One",
    city: "Bristol",
    stateCode: "WI",
    stateName: "Wisconsin",
    subtitle: "Bristol, WI",
    status: "upcoming",
    statusLabel: "Upcoming",
    address: "",
    zip: "",
    description: "",
    website: "",
    tickets: "",
    lostAndFound: "",
    email: "",
    phone: "",
    facebook: "",
    instagram: "",
    x: "",
    youtube: "",
    attendance: null,
    established: null,
    abbreviation: "",
    logoUrl: null,
    mapUrl: null,
    campUrl: null,
    placeId: null,
    lat: 42.5,
    lng: -88.0,
    hasCoordinates: true,
    dateBegin: "2026-06-06",
    dateEnd: "2026-06-07",
    timeBegin: "",
    timeEnd: "",
    daysUntilStart: 5,
    startMonth: 6,
    modified: "2026-03-01T00:00:00.000Z",
    searchableText: "festival one bristol wisconsin upcoming",
    discontinued: false,
  },
  {
    id: "2",
    numericId: 2,
    slug: "tx-festival-two",
    routeKey: "tx-festival-two",
    name: "Festival Two",
    city: "Todd Mission",
    stateCode: "TX",
    stateName: "Texas",
    subtitle: "Todd Mission, TX",
    status: "discontinued",
    statusLabel: "Discontinued",
    address: "",
    zip: "",
    description: "",
    website: "",
    tickets: "",
    lostAndFound: "",
    email: "",
    phone: "",
    facebook: "",
    instagram: "",
    x: "",
    youtube: "",
    attendance: null,
    established: null,
    abbreviation: "",
    logoUrl: null,
    mapUrl: null,
    campUrl: null,
    placeId: null,
    lat: null,
    lng: null,
    hasCoordinates: false,
    dateBegin: "2026-10-02",
    dateEnd: "2026-10-31",
    timeBegin: "",
    timeEnd: "",
    daysUntilStart: 80,
    startMonth: 10,
    modified: "2026-02-01T00:00:00.000Z",
    searchableText: "festival two todd mission texas discontinued",
    discontinued: true,
  },
];

describe("festival browse filters", () => {
  it("parses and rebuilds url-backed filter state", () => {
    const filters = parseFestivalBrowseFilters(
      new URLSearchParams(
        "q=bristol&state=wi&status=upcoming&month=6&discontinued=1&sort=updated",
      ),
    );

    expect(filters).toEqual({
      search: "bristol",
      stateCode: "WI",
      status: "upcoming",
      month: "6",
      includeDiscontinued: true,
      sort: "updated",
    });

    expect(buildFestivalBrowseSearchParams(filters).toString()).toBe(
      "q=bristol&state=WI&status=upcoming&month=6&discontinued=1&sort=updated",
    );
  });

  it("hides discontinued festivals by default and respects search/state filters", () => {
    const results = applyFestivalBrowseFilters(FESTIVALS, {
      search: "bristol",
      stateCode: "WI",
      status: "all",
      month: "",
      includeDiscontinued: false,
      sort: "calendar",
    });

    expect(results).toHaveLength(1);
    expect(results[0].id).toBe("1");
  });

  it("can explicitly filter to discontinued festivals", () => {
    const results = applyFestivalBrowseFilters(FESTIVALS, {
      search: "",
      stateCode: "",
      status: "discontinued",
      month: "",
      includeDiscontinued: false,
      sort: "calendar",
    });

    expect(results).toHaveLength(1);
    expect(results[0].id).toBe("2");
  });
});
