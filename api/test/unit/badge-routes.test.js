import { describe, expect, it, vi } from "vitest";

import { jsonResponse } from "../../lib/http.js";
import { createBadgeRouteHandlers } from "../../routes/badges.js";

function createHandlers({ authResult, badgeService }) {
  return createBadgeRouteHandlers({
    authService: {
      requireAuthenticatedUser: vi.fn().mockResolvedValue(authResult),
    },
    badgeService,
  });
}

describe("festival badge routes", () => {
  it("adds artwork metadata without changing attendance or unknown festivals", async () => {
    const badges = [
      {
        festivalId: 1,
        festival: { id: 1, name: "Texas Renaissance Festival" },
        attendanceYears: [2025, 2024],
      },
      {
        festivalId: 999999,
        festival: { id: 999999, name: "Other Faire" },
        attendanceYears: [2026],
      },
    ];
    const handlers = createHandlers({
      authResult: { user: { id: "user-1" }, errorResponse: null },
      badgeService: { fetchUserFestivalBadges: vi.fn().mockResolvedValue(badges) },
    });
    const response = await handlers.handleFestivalBadgesListRequest(
      new Request("https://api.example.com/api/festival-badges"),
      {},
      {},
    );
    expect(await response.json()).toEqual([
      {
        ...badges[0],
        festival: { ...badges[0].festival, badgeKey: "badges/texas-enamel-v1.png" },
      },
      badges[1],
    ]);
    expect(badges[0].festival).not.toHaveProperty("badgeKey");
  });

  it.each([true, false])(
    "includes artwork for successful check-ins (created=%s)",
    async (created) => {
      const handlers = createHandlers({
        authResult: { user: { id: "user-1" }, errorResponse: null },
        badgeService: {
          createFestivalCheckIn: vi.fn().mockResolvedValue({
            error: null,
            value: {
              created,
              badge: { festivalId: 2, festival: { id: 2 }, attendanceYears: [2026] },
            },
          }),
        },
      });
      const response = await handlers.handleFestivalCheckInRequest(
        new Request("https://api.example.com/api/festival-check-ins", {
          method: "POST",
          body: JSON.stringify({ festivalId: 2 }),
        }),
        {},
        {},
      );
      expect(response.status).toBe(created ? 201 : 200);
      expect(await response.json()).toMatchObject({
        created,
        badge: {
          festival: { badgeKey: "badges/sherwood-enamel-v1.png" },
          attendanceYears: [2026],
        },
      });
    },
  );

  it("requires authentication before listing private festival badges", async () => {
    const handlers = createHandlers({
      authResult: {
        errorResponse: jsonResponse(401, { error: "missing_auth_token" }),
      },
      badgeService: {
        fetchUserFestivalBadges: vi.fn(),
        createFestivalCheckIn: vi.fn(),
      },
    });

    const response = await handlers.handleFestivalBadgesListRequest(
      new Request("https://api.example.com/api/festival-badges"),
      {},
      {},
    );

    expect(response.status).toBe(401);
  });

  it("returns user badge collections from the badge service", async () => {
    const badgeService = {
      fetchUserFestivalBadges: vi.fn().mockResolvedValue([{ festivalId: 42 }]),
      createFestivalCheckIn: vi.fn(),
    };
    const handlers = createHandlers({
      authResult: {
        user: { id: "user-1" },
        errorResponse: null,
      },
      badgeService,
    });

    const response = await handlers.handleFestivalBadgesListRequest(
      new Request("https://api.example.com/api/festival-badges"),
      {},
      {},
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([{ festivalId: 42 }]);
    expect(badgeService.fetchUserFestivalBadges).toHaveBeenCalledWith({}, "user-1");
  });

  it("returns duplicate check-ins as existing badges", async () => {
    const badgeService = {
      fetchUserFestivalBadges: vi.fn(),
      createFestivalCheckIn: vi.fn().mockResolvedValue({
        error: null,
        value: {
          created: false,
          checkIn: { festivalId: 42, attendanceYear: 2026 },
        },
      }),
    };
    const handlers = createHandlers({
      authResult: {
        user: { id: "user-1" },
        errorResponse: null,
      },
      badgeService,
    });

    const response = await handlers.handleFestivalCheckInRequest(
      new Request("https://api.example.com/api/festival-check-ins", {
        method: "POST",
        body: JSON.stringify({
          festivalId: 42,
          latitude: 30,
          longitude: -97,
          clientCheckedInAt: "2026-05-14T18:00:00.000Z",
          timezoneOffsetMinutes: 0,
        }),
      }),
      {},
      {},
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      created: false,
      checkIn: { festivalId: 42, attendanceYear: 2026 },
    });
  });

  it("maps too-far check-ins to a forbidden response", async () => {
    const handlers = createHandlers({
      authResult: {
        user: { id: "user-1" },
        errorResponse: null,
      },
      badgeService: {
        fetchUserFestivalBadges: vi.fn(),
        createFestivalCheckIn: vi.fn().mockResolvedValue({
          value: { distanceMiles: 12.4, radiusMiles: 1 },
          error: "festival_too_far",
        }),
      },
    });

    const response = await handlers.handleFestivalCheckInRequest(
      new Request("https://api.example.com/api/festival-check-ins", {
        method: "POST",
        body: JSON.stringify({ festivalId: 42 }),
      }),
      {},
      {},
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      error: "festival_too_far",
      details: { distanceMiles: 12.4, radiusMiles: 1 },
    });
  });
});
