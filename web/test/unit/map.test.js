import { describe, expect, it } from "vitest";

import {
  buildFestivalMarkerDisplayCoordinates,
  MARKER_DUPLICATE_OFFSET_RADIUS_METERS,
} from "../../src/features/map.js";

describe("festival marker display coordinates", () => {
  it("keeps unique festival coordinates unchanged", () => {
    const coordinates = buildFestivalMarkerDisplayCoordinates([
      { id: 1, name: "Sherwood", lat: 30.1875, lng: -97.9643 },
      { id: 2, name: "Scarborough", lat: 32.6344, lng: -96.9411 },
    ]);

    expect(coordinates.get("1")).toEqual({
      latitude: 30.1875,
      longitude: -97.9643,
    });
    expect(coordinates.get("2")).toEqual({
      latitude: 32.6344,
      longitude: -96.9411,
    });
  });

  it("fans out festivals that share the same exact coordinates", () => {
    const coordinates = buildFestivalMarkerDisplayCoordinates([
      { id: 1, name: "Hynafol", lat: 30.1875, lng: -97.9643 },
      { id: 2, name: "Sherwood Forest Faire", lat: 30.1875, lng: -97.9643 },
    ]);

    const hynafol = coordinates.get("1");
    const sherwood = coordinates.get("2");

    expect(hynafol).toBeDefined();
    expect(sherwood).toBeDefined();
    expect(hynafol).not.toEqual(sherwood);
    expect(hynafol?.latitude).not.toBe(30.1875);
    expect(sherwood?.latitude).not.toBe(30.1875);
  });

  it("lays out duplicate markers deterministically by name and id", () => {
    const firstPass = buildFestivalMarkerDisplayCoordinates([
      { id: 2, name: "Sherwood Forest Faire", lat: 30.1875, lng: -97.9643 },
      { id: 1, name: "Hynafol", lat: 30.1875, lng: -97.9643 },
      { id: 3, name: "Village Event", lat: 30.1875, lng: -97.9643 },
    ]);
    const secondPass = buildFestivalMarkerDisplayCoordinates([
      { id: 3, name: "Village Event", lat: 30.1875, lng: -97.9643 },
      { id: 2, name: "Sherwood Forest Faire", lat: 30.1875, lng: -97.9643 },
      { id: 1, name: "Hynafol", lat: 30.1875, lng: -97.9643 },
    ]);

    expect(firstPass.get("1")).toEqual(secondPass.get("1"));
    expect(firstPass.get("2")).toEqual(secondPass.get("2"));
    expect(firstPass.get("3")).toEqual(secondPass.get("3"));
    expect(MARKER_DUPLICATE_OFFSET_RADIUS_METERS).toBeGreaterThan(0);
  });
});
