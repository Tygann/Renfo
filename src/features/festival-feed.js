// @ts-check

import {
  getDaysUntilFestivalStart,
  getDerivedFestivalStatus,
  getFestivalAssetUrl,
} from "../lib/festival-utils.js";

/** @typedef {import("../types.js").Festival} Festival */

function normalizeApplePlaceId(value) {
  const normalized = String(value ?? "").trim();
  return normalized ? normalized : null;
}

function normalizeFestivalCoordinateValue(value, min, max) {
  if (value == null) return null;
  if (typeof value === "string" && !value.trim()) return null;

  const normalized = Number(value);
  if (!Number.isFinite(normalized) || normalized < min || normalized > max) {
    return null;
  }

  return normalized;
}

function getFestivalsApiUrl(config = globalThis.window?.RENFO_CONFIG) {
  return String(config?.FESTIVALS_API_URL ?? "").trim();
}

async function fetchFestivalFeed(url, fetchImpl = globalThis.fetch) {
  const response = await fetchImpl(url);
  if (!response.ok) {
    throw new Error(`Festival feed request failed with status ${response.status}.`);
  }
  return response.json();
}

/**
 * @param {Festival} festival
 * @param {Date=} now
 */
function mapFestivalFeedItem(festival, now = new Date()) {
  const latitude = normalizeFestivalCoordinateValue(festival?.latitude, -90, 90);
  const longitude = normalizeFestivalCoordinateValue(festival?.longitude, -180, 180);
  const derivedStatus = getDerivedFestivalStatus(festival, now);
  const daysUntilStart = getDaysUntilFestivalStart(festival, now, derivedStatus);

  return {
    ...festival,
    latitude,
    longitude,
    status: derivedStatus,
    daysUntilStart,
    lat: latitude,
    lng: longitude,
    subtitle:
      `${festival?.city ?? ""}${festival?.city && festival?.state ? ", " : ""}${festival?.state ?? ""}`.trim(),
    logoAssetUrl: getFestivalAssetUrl(festival, "logo"),
    mapAssetUrl: getFestivalAssetUrl(festival, "map"),
    campAssetUrl: getFestivalAssetUrl(festival, "camp"),
    placeId: normalizeApplePlaceId(festival?.placeId ?? festival?.placeID),
  };
}

/** @returns {Promise<Festival[]>} */
async function loadFestivals(options = {}) {
  const {
    apiUrl = getFestivalsApiUrl(),
    fetchFeed = fetchFestivalFeed,
    now = new Date(),
  } = options;

  if (!apiUrl) {
    throw new Error("Missing FESTIVALS_API_URL in config.js.");
  }

  const data = await fetchFeed(apiUrl);
  return (data ?? []).map((festival) => mapFestivalFeedItem(festival, now));
}

export {
  fetchFestivalFeed,
  getFestivalsApiUrl,
  loadFestivals,
  mapFestivalFeedItem,
  normalizeApplePlaceId,
  normalizeFestivalCoordinateValue,
};
