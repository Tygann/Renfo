import { afterEach, describe, expect, it, vi } from "vitest";

import {
  calculateDistanceMiles,
  formatCatalogDistance,
  getCheckInLocation,
  getCurrentUserLocation,
} from "../../src/lib/location.js";
import { sortFestivals } from "../../src/lib/festival-utils.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

function fixtureLocation({ permission = "granted", age = 0, accuracy = 18 } = {}) {
  const coordinates = { latitude: 30.2672, longitude: -97.7431, accuracy };
  const request = vi.fn((success) =>
    success({ coords: coordinates, timestamp: Date.now() - age }),
  );
  const state = { permission };
  vi.stubGlobal("navigator", {
    permissions: { query: async () => ({ state: state.permission }) },
    geolocation: { getCurrentPosition: request },
  });
  return { request, state };
}

describe("check-in location", () => {
  it("requests fresh precise coordinates independently of a cached map location", async () => {
    const { request } = fixtureLocation();
    await getCurrentUserLocation({ allowPrompt: true });
    const location = await getCheckInLocation();
    expect(request).toHaveBeenLastCalledWith(expect.any(Function), expect.any(Function), {
      enableHighAccuracy: true,
      maximumAge: 0,
      timeout: 12000,
    });
    expect(location).toMatchObject({
      latitude: 30.2672,
      longitude: -97.7431,
      accuracy: 18,
    });
  });

  it("does not use a cached map location after permission is revoked", async () => {
    const { request, state } = fixtureLocation();
    await getCurrentUserLocation({ allowPrompt: true });
    state.permission = "denied";
    const previousCount = request.mock.calls.length;
    await expect(getCheckInLocation()).rejects.toThrow(/allow location access/i);
    expect(request).toHaveBeenCalledTimes(previousCount);
  });

  it.each([{ age: 60000 }, { accuracy: NaN }, { accuracy: -1 }])(
    "rejects stale or invalid precise fixes: %j",
    async (options) => {
      fixtureLocation(options);
      await expect(getCheckInLocation()).rejects.toThrow(/fresh location/i);
    },
  );
});

describe("catalog distance", () => {
  const origin = { latitude: 0, longitude: 0 };
  const items = [
    { id: 5, name: "A Missing", lat: null, lng: 0 },
    { id: 4, name: "Far", lat: 1, lng: 0 },
    { id: 3, name: "Same", lat: 0, lng: 0 },
    { id: 2, name: "Same", lat: 0, lng: 0 },
    { id: 1, name: "Invalid", lat: 91, lng: 0 },
  ];
  it("is accurate, accepts zero, and stays finite at the antipode", () => {
    expect(calculateDistanceMiles(0, 0, 0, 0)).toBe(0);
    expect(calculateDistanceMiles(0, 0, 1, 0)).toBeCloseTo(69.0934, 3);
    expect(calculateDistanceMiles(45, 0, -45, 180)).toBeGreaterThan(12400);
    expect(calculateDistanceMiles(null, 0, 0, 0)).toBeNaN();
    expect(calculateDistanceMiles(0, 0, 91, 0)).toBeNaN();
  });
  it("sorts known nearest first, unknown last, ties by name and ID; never mutates feed", () => {
    expect(sortFestivals(items, "distance", origin).map((item) => item.id)).toEqual([
      2, 3, 4, 5, 1,
    ]);
    expect(sortFestivals(items, "distance", null).map((item) => item.id)).toEqual([
      5, 4, 1, 2, 3,
    ]);
    expect(items.map((item) => item.id)).toEqual([5, 4, 3, 2, 1]);
    expect(sortFestivals(items, "name").map((item) => item.id)).toEqual([5, 4, 1, 3, 2]);
  });
  it("uses locale units and precision without inventing an unavailable value", () => {
    expect(formatCatalogDistance(0, "en-US")).toBe("<0.1 mi");
    expect(formatCatalogDistance(1, "en-US")).toBe("1.0 mi");
    expect(formatCatalogDistance(1, "en-GB")).toBe("1.0 mi");
    expect(formatCatalogDistance(1, "fr-FR")).toBe("1,6 km");
    expect(formatCatalogDistance(69.0934, "en-CA")).toBe("111 km");
    expect(formatCatalogDistance(NaN, "en-US")).toBe("");
  });
  it("does not automatically prompt or return a cached fix after explicit revocation", async () => {
    const { request, state } = fixtureLocation();
    await getCurrentUserLocation({ allowPrompt: true });
    request.mockClear();
    state.permission = "denied";
    expect(await getCurrentUserLocation()).toBeNull();
    expect(request).not.toHaveBeenCalled();
    state.permission = "prompt";
    expect(await getCurrentUserLocation()).toBeNull();
    expect(request).not.toHaveBeenCalled();
    expect(await getCurrentUserLocation({ allowPrompt: true })).not.toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
    await getCurrentUserLocation({ allowPrompt: true, forceRefresh: true });
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenLastCalledWith(expect.any(Function), expect.any(Function), {
      enableHighAccuracy: false,
      maximumAge: 0,
      timeout: 12000,
    });
  });
});
