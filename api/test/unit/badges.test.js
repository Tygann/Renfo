import { describe, expect, it } from "vitest";

import {
  formatFestivalBadgeCollection,
  normalizeCheckInRequest,
  validateFestivalCheckInCandidate,
} from "../../domain/badges.js";

const activeFestival = {
  id: 42,
  name: "Mock Faire",
  city: "Austin",
  state: "TX",
  latitude: 30.2672,
  longitude: -97.7431,
  dateBegin: "2026-05-14",
  dateEnd: "2026-05-16",
  logoKey: "festivals/42/logo.webp",
};

describe("festival badge check-in validation", () => {
  it("uses the festival timezone and rejects a closed day in a complete schedule", () => {
    const result = validateFestivalCheckInCandidate({
      festival: { ...activeFestival, season_timezone: "America/Chicago", schedule_completeness: "complete",
        opening_dates: [{ startDate: "2026-05-14", endDate: "2026-05-14" }, { startDate: "2026-05-16", endDate: "2026-05-16" }] },
      latitude: 30.2672, longitude: -97.7431,
      clientCheckedInAt: "2026-05-16T02:00:00Z", timezoneOffsetMinutes: 0,
      now: new Date("2026-05-16T02:00:00Z"),
    });
    expect(result.error).toBe("festival_not_active");
  });
  it("accepts a nearby check-in during the festival date window", () => {
    const result = validateFestivalCheckInCandidate({
      festival: activeFestival,
      latitude: 30.2671,
      longitude: -97.743,
      clientCheckedInAt: "2026-05-14T18:00:00.000Z",
      timezoneOffsetMinutes: 0,
      now: new Date("2026-05-14T18:01:00.000Z"),
    });

    expect(result.error).toBeNull();
    expect(result.value).toMatchObject({
      attendanceYear: 2026,
      localDate: "2026-05-14",
      radiusMiles: 1,
    });
    expect(result.value.distanceMiles).toBeLessThan(0.1);
  });

  it("rejects a check-in outside the one-mile geofence", () => {
    const result = validateFestivalCheckInCandidate({
      festival: activeFestival,
      latitude: 30.5,
      longitude: -97.7431,
      clientCheckedInAt: "2026-05-14T18:00:00.000Z",
      timezoneOffsetMinutes: 0,
      now: new Date("2026-05-14T18:00:30.000Z"),
    });

    expect(result.error).toBe("festival_too_far");
    expect(result.value.distanceMiles).toBeGreaterThan(1);
  });

  it("rejects a check-in outside the festival date window", () => {
    const result = validateFestivalCheckInCandidate({
      festival: activeFestival,
      latitude: 30.2672,
      longitude: -97.7431,
      clientCheckedInAt: "2026-05-13T18:00:00.000Z",
      timezoneOffsetMinutes: 0,
      now: new Date("2026-05-13T18:00:30.000Z"),
    });

    expect(result.error).toBe("festival_not_active");
  });

  it("rejects stale client check-in timestamps", () => {
    const result = validateFestivalCheckInCandidate({
      festival: activeFestival,
      latitude: 30.2672,
      longitude: -97.7431,
      clientCheckedInAt: "2026-05-14T18:00:00.000Z",
      timezoneOffsetMinutes: 0,
      now: new Date("2026-05-14T18:11:00.001Z"),
    });

    expect(result.error).toBe("stale_client_checked_in_at");
  });

  it("rejects festivals without coordinates", () => {
    const result = validateFestivalCheckInCandidate({
      festival: {
        ...activeFestival,
        latitude: null,
        longitude: null,
      },
      latitude: 30.2672,
      longitude: -97.7431,
      clientCheckedInAt: "2026-05-14T18:00:00.000Z",
      timezoneOffsetMinutes: 0,
      now: new Date("2026-05-14T18:00:30.000Z"),
    });

    expect(result.error).toBe("festival_location_unavailable");
  });

  it("normalizes valid client check-in request bodies", () => {
    const result = normalizeCheckInRequest({
      festivalId: "42",
      latitude: "30.2672",
      longitude: "-97.7431",
      accuracyMeters: "18",
      clientCheckedInAt: "2026-05-14T18:00:00.000Z",
      timezoneOffsetMinutes: "300",
    });

    expect(result.error).toBeNull();
    expect(result.value).toMatchObject({
      festivalId: 42,
      latitude: 30.2672,
      longitude: -97.7431,
      accuracyMeters: 18,
      timezoneOffsetMinutes: 300,
    });
  });
});

describe("festival badge response formatting", () => {
  it("uses the attendance season timezone across midnight and handles missing timezone", () => {
    const row = { festival_id: 42, attendance_year: 2025, checked_in_at: "2025-11-15T01:30:00Z",
      festival: { festival_seasons: [{ year: 2025, timezone: "America/Chicago" }, { year: 2020, timezone: null }] } };
    const [badge] = formatFestivalBadgeCollection([row], new Map());
    expect(badge.checkIns[0].checkedInLocalDate).toBe("2025-11-14");
    const [legacy] = formatFestivalBadgeCollection([{ ...row, festival: null }], new Map());
    expect(legacy.checkIns[0].checkedInLocalDate).toBeNull();
    const [historical] = formatFestivalBadgeCollection([{ ...row, attendance_year: 2020 }], new Map());
    expect(historical.checkIns[0].checkedInLocalDate).toBe("2025-11-14");
  });
  it("groups check-ins by festival and sorts earned years newest first", () => {
    const badges = formatFestivalBadgeCollection(
      [
        {
          id: "first",
          user_id: "user-1",
          festival_id: 42,
          attendance_year: 2025,
          checked_in_at: "2025-05-14T18:00:00.000Z",
          distance_miles: 0.2,
          validation_method: "date_location",
          created_at: "2025-05-14T18:00:00.000Z",
        },
        {
          id: "second",
          user_id: "user-1",
          festival_id: 42,
          attendance_year: 2026,
          checked_in_at: "2026-05-14T18:00:00.000Z",
          distance_miles: 0.1,
          validation_method: "date_location",
          created_at: "2026-05-14T18:00:00.000Z",
        },
      ],
      new Map([["42", activeFestival]]),
    );

    expect(badges).toHaveLength(1);
    expect(badges[0]).toMatchObject({
      festivalId: 42,
      earnedCount: 2,
      attendanceYears: [2026, 2025],
      festival: {
        name: "Mock Faire",
        logoKey: "festivals/42/logo.webp",
      },
    });
  });
});
