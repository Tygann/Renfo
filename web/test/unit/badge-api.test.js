import { afterEach, describe, expect, it, vi } from "vitest";

import {
  buildFestivalCheckInPayload,
  fetchFestivalBadges,
  submitFestivalCheckIn,
} from "../../src/features/badge-api.js";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("festival badge API helpers", () => {
  it("fetches authenticated festival badges", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify([
          {
            festivalId: 42,
            festival: { id: 42, name: "Mock Faire" },
            attendanceYears: [2026],
          },
        ]),
        { status: 200 },
      ),
    );
    globalThis.fetch = fetchMock;

    const badges = await fetchFestivalBadges(async () => "token-123");

    expect(fetchMock).toHaveBeenCalledWith("/api/festival-badges", {
      method: "GET",
      headers: {
        Authorization: "Bearer token-123",
      },
      body: undefined,
      signal: expect.any(AbortSignal),
    });
    expect(badges).toHaveLength(1);
    expect(badges[0]).toMatchObject({ festivalId: "42" });
  });

  it("throws before making badge requests when the token is missing", async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock;

    await expect(fetchFestivalBadges(async () => "")).rejects.toThrow(/sign in/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("builds check-in payloads from festival and geolocation data", () => {
    const payload = buildFestivalCheckInPayload(
      { id: 42 },
      {
        latitude: 30.2672,
        longitude: -97.7431,
        accuracy: 18,
      },
      new Date("2026-05-14T18:00:00.000Z"),
    );

    expect(payload).toMatchObject({
      festivalId: 42,
      latitude: 30.2672,
      longitude: -97.7431,
      accuracyMeters: 18,
      clientCheckedInAt: "2026-05-14T18:00:00.000Z",
    });
    expect(Number.isInteger(payload.timezoneOffsetMinutes)).toBe(true);
  });

  it("submits authenticated check-ins", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          created: true,
          checkIn: { festivalId: 42, attendanceYear: 2026 },
          badge: {
            festivalId: 42,
            festival: { id: 42, name: "Mock Faire" },
            attendanceYears: [2026],
          },
        }),
        { status: 201 },
      ),
    );
    globalThis.fetch = fetchMock;

    const result = await submitFestivalCheckIn(async () => "token-123", {
      festivalId: 42,
      latitude: 30.2672,
      longitude: -97.7431,
      clientCheckedInAt: "2026-05-14T18:00:00.000Z",
      timezoneOffsetMinutes: 0,
    });

    expect(result).toMatchObject({
      created: true,
      checkIn: { festivalId: 42, attendanceYear: 2026 },
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/festival-check-ins", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-123",
        "Content-Type": "application/json; charset=utf-8",
      },
      body: expect.stringContaining('"festivalId":42'),
    });
  });
  it("rejects successful HTTP responses without a confirmed check-in receipt", async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ created: true }), { status: 201 }),
      );
    await expect(
      submitFestivalCheckIn(async () => "token-123", { festivalId: 42 }),
    ).rejects.toThrow(/could not confirm/i);
  });

  it("rejects malformed badge lists instead of reporting no badges", async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ error: "Not a badge list" }), { status: 200 }),
      );
    await expect(fetchFestivalBadges(async () => "token-123")).rejects.toThrow(
      /invalid response/i,
    );
  });
});
