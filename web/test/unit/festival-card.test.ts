import { expect, it } from "vitest";
import {
  approvedCardAssetUrl,
  festivalCardModel,
  wrapCardText,
  FESTIVAL_CARD_WIDTH,
  FESTIVAL_CARD_HEIGHT,
} from "../../src/features/festival-card";

it("uses known public festival details and approximate anniversary age without an invented date", () => {
  const input = {
    id: 1,
    name: "Fictional Faire",
    slug: "fictional-faire",
    city: "Bristol",
    state: "WI",
    established: 1990,
    dateBegin: "2026-06-06",
    dateEnd: "2026-06-07",
    description: "A fictional festival.",
    logoUrl: "https://assets.renfo.app/festivals/1/logo.fixture.png",
    bannerUrl: "https://assets.renfo.app/wi-fictional-banner.png",
  };
  const before = festivalCardModel(input, new Date(2026, 5, 5));
  const after = festivalCardModel(input, new Date(2026, 5, 6));
  expect(before).toMatchObject({
    name: "Fictional Faire",
    location: "Bristol, WI",
    year: 1990,
    age: 35,
    description: "A fictional festival.",
    dates: "Jun 6, 2026 – Jun 7, 2026",
    filename: "renfo-fictional-faire-card.png",
  });
  expect(after.age).toBe(36);
  expect(after.logoUrl).toBe(input.logoUrl);
  expect(after.bannerUrl).toBe(input.bannerUrl);
  expect([FESTIVAL_CARD_WIDTH, FESTIVAL_CARD_HEIGHT]).toEqual([750, 1050]);
});

it("omits unknown and invalid dates and age; filenames contain no unsafe characters", () => {
  const result = festivalCardModel(
    {
      id: 9,
      name: "  Fête / Faire!  ",
      established: 2099,
      dateBegin: "2026-02-30",
      dateEnd: "2026-03-01",
      logoUrl: "https://other.example/logo.png",
    },
    new Date(2026, 1, 1),
  );
  expect(result).toMatchObject({
    name: "Fête / Faire!",
    filename: "renfo-fete-faire-card.png",
    year: null,
    age: null,
    dates: "",
    description: "",
    location: "",
    logoUrl: null,
    bannerUrl: null,
  });
  expect(
    festivalCardModel({ id: 1, established: 1990 }, new Date(2026, 5, 6)),
  ).toMatchObject({ year: 1990, age: null });
});

it("only accepts existing origin-cleanable HTTPS festival artwork paths", () => {
  expect(approvedCardAssetUrl("https://assets.renfo.app/festivals/1/logo.abc.webp")).toBe(
    "https://assets.renfo.app/festivals/1/logo.abc.webp",
  );
  for (const value of [
    "https://assets.renfo.app.evil.example/logo.png",
    "https://assets.renfo.app@evil.example/logo.png",
    "https://user@assets.renfo.app/logo.png",
    "http://assets.renfo.app/logo.png",
    "https://assets.renfo.app/logo.png?secret=bad",
    "https://assets.renfo.app/logo.svg",
    "data:image/png;base64,AAA",
  ])
    expect(approvedCardAssetUrl(value)).toBeNull();
});

it("wraps long and unbroken text and signals truncation rather than silently clipping", () => {
  const measure = {
    measureText: (value: string) =>
      ({ width: Array.from(value).length * 10 }) as TextMetrics,
  };
  expect(wrapCardText(measure, "a b c", 30, 2)).toEqual(["a b", "c"]);
  const clipped = wrapCardText(measure, "abcdefghijklmnop", 50, 2);
  expect(clipped).toEqual(["abcde", "fghi…"]);
  expect(clipped.every((line) => measure.measureText(line).width <= 50)).toBe(true);
});
