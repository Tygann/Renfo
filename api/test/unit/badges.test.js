import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createFestivalCheckIn,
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

describe("festival check-in insertion receipts", () => {
  const env = {
    SUPABASE_URL: "https://database.invalid",
    SUPABASE_API_KEY: "sb_publishable_fixture",
    SUPABASE_SERVICE_ROLE_KEY: "fixture-admin-key",
  };
  const body = {
    festivalId: 42,
    latitude: 30.2672,
    longitude: -97.7431,
    clientCheckedInAt: "2026-05-14T18:00:00.000Z",
    timezoneOffsetMinutes: 0,
  };
  const existing = {
    id: "one-confirmed-visit",
    user_id: "fixture-user",
    festival_id: 42,
    attendance_year: 2026,
    checked_in_at: "2026-05-14T18:00:00.000Z",
    distance_miles: 0,
    validation_method: "date_location",
  };

  afterEach(() => vi.unstubAllGlobals());

  it.each([201, 409])("reports a new visit only for a confirmed insertion (POST %s)", async (status) => {
    const calls = [];
    const fetch = vi.fn(async (input, options = {}) => {
      const url = new URL(input);
      expect(url.hostname).toBe("database.invalid");
      calls.push(options.method ?? "GET");
      if (calls.length === 1) return Response.json([activeFestival]);
      if (calls.length === 2) return Response.json([]);
      if (calls.length === 3) {
        expect(url.pathname.endsWith("/festival_checkins")).toBe(true);
        expect(JSON.parse(options.body)).toMatchObject({
          user_id: "fixture-user", festival_id: 42, attendance_year: 2026,
        });
        return status === 201
          ? Response.json([existing], { status })
          : Response.json({ code: "23505" }, { status });
      }
      if (status === 409 && calls.length === 4) {
        expect(url.searchParams.get("user_id")).toBe("eq.fixture-user");
        expect(url.searchParams.get("attendance_year")).toBe("eq.2026");
        return Response.json([existing]);
      }
      throw new Error("Unexpected fixture request");
    });
    vi.stubGlobal("fetch", fetch);
    const result = await createFestivalCheckIn(env, "fixture-user", body, {
      now: new Date("2026-05-14T18:00:30Z"),
    });
    expect(result).toMatchObject({
      error: null,
      value: { created: status === 201, checkIn: { id: existing.id, attendanceYear: 2026 } },
    });
    expect(result.value.badge.attendanceYears).toEqual([2026]);
    expect(calls).toEqual(status === 201 ? ["GET", "GET", "POST"] : ["GET", "GET", "POST", "GET"]);
  });
});
