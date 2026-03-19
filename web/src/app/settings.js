export const SETTINGS_STORAGE_KEYS = {
  group: "renfo.group",
  sort: "renfo.sort",
  showStatusIndicators: "renfo.showStatusIndicators",
  hideDiscontinuedFestivals: "renfo.hideDiscontinuedFestivals",
  showUpcomingDaysInListLegacy: "renfo.showUpcomingDaysInList",
  theme: "renfo.theme",
  mapStyle: "renfo.mapStyle",
};

export function readStoredSetting(key) {
  try {
    return window.localStorage?.getItem(key) ?? null;
  } catch (_) {
    return null;
  }
}

export function writeStoredSetting(key, value) {
  try {
    window.localStorage?.setItem(key, String(value));
  } catch (_) {}
}

export function normalizeThemePreference(value) {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  return normalized === "light" || normalized === "dark" ? normalized : "system";
}

export function normalizeMapStylePreference(value) {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  return normalized === "hybrid" || normalized === "satellite" ? normalized : "standard";
}
