import { describe, expect, it } from "vitest";

import {
  DEFAULT_FESTIVAL_SELECTION_REGION,
  getFestivalSelectionCameraDecision,
  isCoordinateWithinRegion,
} from "../../src/lib/map-selection.js";

describe("map selection camera decisions", () => {
  it("keeps the current camera when the festival is already comfortably visible", () => {
    const decision = getFestivalSelectionCameraDecision(
      { latitude: 30.2672, longitude: -97.7431 },
      {
        center: { latitude: 30.2672, longitude: -97.7431 },
        span: { latitudeDelta: 0.12, longitudeDelta: 0.12 },
      },
    );

    expect(decision).toEqual({ type: "none" });
  });

  it("recenters without changing zoom when the current view is already local", () => {
    const decision = getFestivalSelectionCameraDecision(
      { latitude: 30.6, longitude: -97.3 },
      {
        center: { latitude: 30.2672, longitude: -97.7431 },
        span: { latitudeDelta: 0.12, longitudeDelta: 0.12 },
      },
    );

    expect(decision).toEqual({
      type: "center",
      center: { latitude: 30.6, longitude: -97.3 },
    });
  });

  it("clamps to a bounded local region when the current zoom is too broad", () => {
    const decision = getFestivalSelectionCameraDecision(
      { latitude: 30.2672, longitude: -97.7431 },
      {
        center: { latitude: 37.0902, longitude: -95.7129 },
        span: { latitudeDelta: 18, longitudeDelta: 24 },
      },
    );

    expect(decision).toEqual({
      type: "region",
      region: {
        center: { latitude: 30.2672, longitude: -97.7431 },
        span: DEFAULT_FESTIVAL_SELECTION_REGION,
      },
    });
  });

  it("falls back to a bounded region when there is no current map region", () => {
    const decision = getFestivalSelectionCameraDecision(
      { latitude: 44.9778, longitude: -93.265 },
      null,
    );

    expect(decision).toEqual({
      type: "region",
      region: {
        center: { latitude: 44.9778, longitude: -93.265 },
        span: DEFAULT_FESTIVAL_SELECTION_REGION,
      },
    });
  });
});

describe("isCoordinateWithinRegion", () => {
  it("handles longitudes that cross the antimeridian", () => {
    const visible = isCoordinateWithinRegion(
      { latitude: 21.3, longitude: -179.8 },
      {
        center: { latitude: 21.3, longitude: 179.9 },
        span: { latitudeDelta: 1.2, longitudeDelta: 1.2 },
      },
    );

    expect(visible).toBe(true);
  });
});
