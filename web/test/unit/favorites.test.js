import { expect, test } from "vitest";
import {
  createFavoriteStore,
  FAVORITES_KEY,
  parseFavorites,
} from "../../src/features/favorites.js";
import { getGroupKey, sortGroupKeys } from "../../src/lib/festival-utils.js";
import { makeFestivalMarker, updateFavoriteMarker } from "../../src/features/map.js";

test("public favorites validate IDs, persist locally, and observe cross-tab state", () => {
  const storage = new Map([
    [FAVORITES_KEY, JSON.stringify([1, "1", 2, 0, -1, null, "bad", 2.4])],
  ]);
  const store = createFavoriteStore(() => ({
    getItem: (key) => storage.get(key),
    setItem: (key, value) => storage.set(key, value),
  }));
  expect(store.count()).toBe(2);
  expect(store.has(1)).toBe(true);
  let notifications = 0;
  store.subscribe(() => notifications++);
  expect(store.toggle(3)).toEqual({ favorite: true, persisted: true });
  expect(JSON.parse(storage.get(FAVORITES_KEY))).toEqual([1, 2, 3]);
  expect(store.toggle("1")).toEqual({ favorite: false, persisted: true });
  expect(store.has(1)).toBe(false);
  expect(notifications).toBe(2);
  store.replace("[4]");
  expect(store.has(4)).toBe(true);
  expect(store.has(2)).toBe(false);
  expect(parseFavorites("bad").size).toBe(0);
  expect(parseFavorites('{"private":"data"}').size).toBe(0);
  const unavailable = createFavoriteStore(() => {
    throw Error("denied");
  });
  expect(unavailable.toggle(1)).toEqual({ favorite: true, persisted: false });
  expect(unavailable.has(1)).toBe(true);
});
test("favorite group preserves other groups and selected markers retain status and position", () => {
  expect(getGroupKey({ id: 1 }, "favorite", true)).toBe("Favorites");
  expect(getGroupKey({ id: 2 }, "favorite", false)).toBe("Others");
  expect(sortGroupKeys(["Others", "Favorites"], "favorite")).toEqual([
    "Favorites",
    "Others",
  ]);
  const mapkit = {
    Coordinate: class {
      constructor(lat, lng) {
        this.latitude = lat;
        this.longitude = lng;
      }
    },
    MarkerAnnotation: class {
      constructor(coordinate, options) {
        this.coordinate = coordinate;
        Object.assign(this, options);
      }
    },
  };
  const m = makeFestivalMarker(
    mapkit,
    { id: 1, name: "Mock", lat: 30, lng: -90, status: "Active" },
    { favorite: true },
  );
  expect(m.glyphImage[1]).toContain("favorite-heart.png");
  expect(m.selectedGlyphImage).toEqual(m.glyphImage);
  expect(m.color).toBe("#34c759");
  updateFavoriteMarker(m, false);
  expect(m.glyphImage[1]).toContain("crown.png");
  expect(m.selectedGlyphImage).toEqual(m.glyphImage);
  expect(m.coordinate).toEqual({ latitude: 30, longitude: -90 });
  expect(m.data.id).toBe(1);
  expect(m.color).toBe("#34c759");
});
