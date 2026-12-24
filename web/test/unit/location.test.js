import { afterEach, describe, expect, it, vi } from "vitest";

import { getCheckInLocation, getCurrentUserLocation } from "../../src/lib/location.js";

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
