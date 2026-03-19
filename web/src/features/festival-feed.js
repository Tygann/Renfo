// @ts-check

import {
  getDaysUntilFestivalStart,
  getDerivedFestivalStatus,
  getFestivalAssetUrl,
} from "../lib/festival-utils.js";
import { getUsStateDisplayName, normalizeUsStateCode } from "../lib/us-states.js";

/** @typedef {import("../types.js").Festival} Festival */

function buildDefaultFestivalFeedMetadata() {
  return {
    dataState: "live",
    dataSource: "",
    staleAsOf: "",
    lastModified: "",
    etag: "",
  };
}

function normalizeFestivalFeedDataState(value) {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  return normalized === "stale" ? "stale" : "live";
}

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

  return {
    festivals: await response.json(),
    metadata: {
      dataState: normalizeFestivalFeedDataState(
        response.headers.get("X-Renfo-Data-State"),
      ),
      dataSource: String(response.headers.get("X-Renfo-Data-Source") ?? "").trim(),
      staleAsOf: String(response.headers.get("X-Renfo-Stale-As-Of") ?? "").trim(),
      lastModified: String(response.headers.get("Last-Modified") ?? "").trim(),
      etag: String(response.headers.get("ETag") ?? "").trim(),
    },
  };
}

function normalizeFestivalFeedResult(result) {
  if (Array.isArray(result)) {
    return {
      festivals: result,
      metadata: buildDefaultFestivalFeedMetadata(),
    };
  }

  const festivals = Array.isArray(result?.festivals) ? result.festivals : [];
  const metadata = {
    ...buildDefaultFestivalFeedMetadata(),
    ...(result?.metadata && typeof result.metadata === "object" ? result.metadata : {}),
  };
  metadata.dataState = normalizeFestivalFeedDataState(metadata.dataState);
  return { festivals, metadata };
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
  const normalizedStateCode = normalizeUsStateCode(festival?.state ?? festival?.stateName);
  const normalizedStateName = getUsStateDisplayName(
    normalizedStateCode,
    festival?.stateName ?? festival?.state,
  );

  return {
    ...festival,
    latitude,
    longitude,
    state: normalizedStateCode || String(festival?.state ?? "").trim(),
    stateName: normalizedStateName,
    status: derivedStatus,
    daysUntilStart,
    lat: latitude,
    lng: longitude,
    subtitle:
      `${festival?.city ?? ""}${festival?.city && normalizedStateCode ? ", " : ""}${normalizedStateCode ?? ""}`.trim(),
    logoAssetUrl: getFestivalAssetUrl(festival, "logo"),
    mapAssetUrl: getFestivalAssetUrl(festival, "map"),
    campAssetUrl: getFestivalAssetUrl(festival, "camp"),
    placeId: normalizeApplePlaceId(festival?.placeId ?? festival?.placeID),
  };
}

/** @returns {Promise<{ festivals: Festival[], metadata: Record<string, string> }>} */
async function loadFestivals(options = {}) {
  const {
    apiUrl = getFestivalsApiUrl(),
    fetchFeed = fetchFestivalFeed,
    now = new Date(),
  } = options;

  if (!apiUrl) {
    throw new Error("Missing FESTIVALS_API_URL in config.js.");
  }

  const result = normalizeFestivalFeedResult(await fetchFeed(apiUrl));
  return {
    festivals: result.festivals.map((festival) => mapFestivalFeedItem(festival, now)),
    metadata: result.metadata,
  };
}

export {
  fetchFestivalFeed,
  getFestivalsApiUrl,
  loadFestivals,
  mapFestivalFeedItem,
  normalizeApplePlaceId,
  normalizeFestivalCoordinateValue,
  normalizeFestivalFeedDataState,
};
