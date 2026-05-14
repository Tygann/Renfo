import { describe, expect, it } from "vitest";

import {
  findFestivalBadgeByFestivalId,
  formatFestivalBadgeYears,
  normalizeFestivalBadges,
  sortFestivalBadges,
} from "../../src/features/badges.js";

describe("festival badge helpers", () => {
  it("normalizes and filters badge payloads", () => {
    const badges = normalizeFestivalBadges([
      {
        festivalId: 42,
        festival: {
          id: 42,
          name: "Mock Faire",
          logoKey: "festivals/42/logo.webp",
        },
        attendanceYears: ["2026", 2025, "nope"],
        lastEarnedAt: "2026-05-14T18:00:00.000Z",
      },
      {
        festivalId: "",
        attendanceYears: [2026],
      },
      {
        festivalId: 7,
        attendanceYears: [],
      },
    ]);

    expect(badges).toHaveLength(1);
    expect(badges[0]).toMatchObject({
      festivalId: "42",
      attendanceYears: [2026, 2025],
      earnedCount: 2,
      festival: {
        id: "42",
        name: "Mock Faire",
      },
    });
  });

  it("formats earned year summaries compactly", () => {
    expect(formatFestivalBadgeYears([2026])).toBe("2026");
    expect(formatFestivalBadgeYears([2024, 2026, 2025])).toBe("2026, 2025, 2024");
    expect(formatFestivalBadgeYears([2022, 2023, 2024, 2025, 2026])).toBe(
      "2026, 2025, 2024 +2",
    );
  });

  it("sorts badges by most recent earned date then festival name", () => {
    const badges = sortFestivalBadges([
      {
        festivalId: "2",
        festival: { name: "Beta Faire" },
        attendanceYears: [2024],
        lastEarnedAt: "2024-05-14T18:00:00.000Z",
      },
      {
        festivalId: "1",
        festival: { name: "Alpha Faire" },
        attendanceYears: [2026],
        lastEarnedAt: "2026-05-14T18:00:00.000Z",
      },
      {
        festivalId: "3",
        festival: { name: "Aardvark Faire" },
        attendanceYears: [2023],
        lastEarnedAt: "",
      },
    ]);

    expect(badges.map((badge) => badge.festivalId)).toEqual(["1", "2", "3"]);
  });

  it("finds a badge by festival id", () => {
    const badge = findFestivalBadgeByFestivalId([{ festivalId: "42" }], 42);
    expect(badge).toEqual({ festivalId: "42" });
  });
});
