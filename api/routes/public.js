import {
  cloneResponseWithHeaders,
  jsonResponse,
  parseCoordinate,
} from "../lib/http.js";
import {
  buildSupabaseFestivalsUrl,
  buildSupabaseRequestHeaders,
  getSupabaseApiKey,
} from "../lib/supabase.js";
import { normalizeFestivalBoolean } from "../lib/festival-submissions.js";
import { getUsStateDisplayName, normalizeUsStateCode } from "../lib/us-states.js";
import { buildWeatherKitUrl, getWeatherKitToken } from "../lib/weatherkit.js";

const DEFAULT_FESTIVALS_CACHE_TTL_SECONDS = 900;
const DEFAULT_FESTIVAL_SNAPSHOT_TTL_SECONDS = 60 * 60 * 24 * 30;
const FESTIVALS_CACHE_TAG = "renfo-festivals-feed";
const FESTIVAL_FEED_STATE_HEADER = "X-Renfo-Data-State";
const FESTIVAL_FEED_SOURCE_HEADER = "X-Renfo-Data-Source";
const FESTIVAL_FEED_STALE_AS_OF_HEADER = "X-Renfo-Stale-As-Of";
const FESTIVAL_SNAPSHOT_KV_KEY = "festival-feed-snapshot:v1";
const FESTIVAL_EDGE_SNAPSHOT_PATH = "/__renfo/internal/festival-feed-snapshot";
const FESTIVAL_SNAPSHOT_VERSION = 1;

function getEnvString(env, key) {
  return String(env?.[key] ?? "").trim();
}

function getFestivalCacheTtlSeconds(env) {
  const raw = Number(
    getEnvString(env, "FESTIVALS_CACHE_TTL_SECONDS") ||
      DEFAULT_FESTIVALS_CACHE_TTL_SECONDS,
  );
  if (!Number.isFinite(raw) || raw <= 0) {
    return DEFAULT_FESTIVALS_CACHE_TTL_SECONDS;
  }
  return Math.max(60, Math.min(3600, Math.floor(raw)));
}

function buildFestivalCacheControl(env) {
  const edgeTtl = getFestivalCacheTtlSeconds(env);
  const browserTtl = Math.min(60, edgeTtl);
  return `public, max-age=${browserTtl}, s-maxage=${edgeTtl}`;
}

function buildFestivalSnapshotCacheControl() {
  return `public, max-age=${DEFAULT_FESTIVAL_SNAPSHOT_TTL_SECONDS}, s-maxage=${DEFAULT_FESTIVAL_SNAPSHOT_TTL_SECONDS}`;
}

function getFestivalSnapshotStore(env) {
  const store = env?.FESTIVAL_SNAPSHOT_KV;
  if (store && typeof store.get === "function" && typeof store.put === "function") {
    return store;
  }
  return null;
}

function buildFestivalSnapshotCacheRequest(request) {
  const requestUrl = new URL(request.url);
  return new Request(new URL(FESTIVAL_EDGE_SNAPSHOT_PATH, requestUrl.origin).toString(), {
    method: "GET",
  });
}

function buildFestivalFeedExtraHeaders({
  dataState = "live",
  dataSource = "supabase",
  etag = "",
  lastModified = "",
  staleAsOf = "",
} = {}) {
  return {
    ...(etag ? { etag } : {}),
    ...(lastModified ? { "last-modified": lastModified } : {}),
    [FESTIVAL_FEED_STATE_HEADER]: dataState,
    [FESTIVAL_FEED_SOURCE_HEADER]: dataSource,
    ...(staleAsOf ? { [FESTIVAL_FEED_STALE_AS_OF_HEADER]: staleAsOf } : {}),
  };
}

function isFestivalSnapshotPayload(value) {
  return (
    value != null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Array.isArray(value.festivals)
  );
}

function buildFestivalSnapshotPayload(festivals, { etag = "", lastModified = "" } = {}) {
  return {
    version: FESTIVAL_SNAPSHOT_VERSION,
    festivals,
    etag,
    lastModified,
    cachedAt: new Date().toISOString(),
  };
}

async function writeFestivalSnapshotToKv(env, snapshot) {
  const store = getFestivalSnapshotStore(env);
  if (!store) return;

  await store.put(FESTIVAL_SNAPSHOT_KV_KEY, JSON.stringify(snapshot), {
    expirationTtl: DEFAULT_FESTIVAL_SNAPSHOT_TTL_SECONDS,
  });
}

async function writeFestivalSnapshotToEdgeCache(request, snapshot) {
  const cache = caches.default;
  await cache.put(
    buildFestivalSnapshotCacheRequest(request),
    jsonResponse(200, snapshot, {}, buildFestivalSnapshotCacheControl()),
  );
}

async function persistFestivalSnapshot(request, env, snapshot) {
  const tasks = [
    writeFestivalSnapshotToEdgeCache(request, snapshot).catch((error) => {
      console.error("Festival snapshot edge-cache write failed.", error);
    }),
  ];

  if (getFestivalSnapshotStore(env)) {
    tasks.push(
      writeFestivalSnapshotToKv(env, snapshot).catch((error) => {
        console.error("Festival snapshot KV write failed.", error);
      }),
    );
  }

  await Promise.all(tasks);
}

async function readFestivalSnapshotFromKv(env) {
  const store = getFestivalSnapshotStore(env);
  if (!store) return null;

  const raw = await store.get(FESTIVAL_SNAPSHOT_KV_KEY);
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw);
    return isFestivalSnapshotPayload(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function readFestivalSnapshotFromEdgeCache(request) {
  const cache = caches.default;
  const response = await cache.match(buildFestivalSnapshotCacheRequest(request));
  if (!response || !response.ok) return null;

  try {
    const parsed = await response.json();
    return isFestivalSnapshotPayload(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function readFestivalSnapshot(request, env) {
  const kvSnapshot = await readFestivalSnapshotFromKv(env);
  if (kvSnapshot) {
    return { snapshot: kvSnapshot, source: "kv-snapshot" };
  }

  const edgeSnapshot = await readFestivalSnapshotFromEdgeCache(request);
  if (edgeSnapshot) {
    return { snapshot: edgeSnapshot, source: "edge-snapshot" };
  }

  return { snapshot: null, source: "" };
}

function buildFestivalSnapshotResponse(
  snapshot,
  corsHeaders,
  cacheControl,
  dataSource = "edge-snapshot",
) {
  return jsonResponse(200, snapshot.festivals, corsHeaders, cacheControl, {
    ...buildFestivalFeedExtraHeaders({
      dataState: "stale",
      dataSource,
      etag: snapshot.etag,
      lastModified: snapshot.lastModified,
      staleAsOf: snapshot.cachedAt,
    }),
  });
}

function getRecordValue(record, ...keys) {
  for (const key of keys) {
    if (record == null || typeof record !== "object") continue;
    if (!(key in record)) continue;
    const value = record[key];
    if (value !== undefined) return value;
  }
  return undefined;
}

function normalizeFestivalNumber(value) {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeFestivalSlugSegment(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function deriveFestivalSlug(row) {
  const explicitSlug = String(getRecordValue(row, "slug", "festival_slug") ?? "").trim();
  if (explicitSlug) return explicitSlug;

  const name = normalizeFestivalSlugSegment(getRecordValue(row, "name"));
  const city = normalizeFestivalSlugSegment(getRecordValue(row, "city"));
  const state = normalizeFestivalSlugSegment(getRecordValue(row, "state", "state_code"));
  const handle = normalizeFestivalSlugSegment(getRecordValue(row, "x"));
  const id = normalizeFestivalSlugSegment(getRecordValue(row, "id"));
  const nameState = [name, state].filter(Boolean).join("-");
  const nameCityState = [name, city, state].filter(Boolean).join("-");
  const cityState = [city, state].filter(Boolean).join("-");
  const baseSlug =
    nameState ||
    nameCityState ||
    name ||
    cityState ||
    city ||
    state ||
    handle ||
    "festival";

  if (id) return `${baseSlug}-${id}`;
  return baseSlug || null;
}

function setFestivalField(target, key, value) {
  if (value !== undefined) {
    target[key] = value;
  }
}

function sanitizeFestivalRow(row) {
  const festival = {};
  const rawState = getRecordValue(row, "state");
  const rawStateName = getRecordValue(row, "stateName", "state_name");
  const normalizedStateCode = normalizeUsStateCode(rawState ?? rawStateName);
  const normalizedStateName = getUsStateDisplayName(normalizedStateCode, rawStateName);

  setFestivalField(festival, "id", getRecordValue(row, "id"));
  setFestivalField(festival, "slug", deriveFestivalSlug(row));
  setFestivalField(festival, "x", getRecordValue(row, "x"));
  setFestivalField(festival, "zip", getRecordValue(row, "zip"));
  setFestivalField(festival, "city", getRecordValue(row, "city"));
  setFestivalField(festival, "name", getRecordValue(row, "name"));
  setFestivalField(festival, "email", getRecordValue(row, "email"));
  setFestivalField(festival, "phone", getRecordValue(row, "phone"));
  setFestivalField(festival, "state", normalizedStateCode || rawState);
  setFestivalField(festival, "status", getRecordValue(row, "status"));
  setFestivalField(festival, "address", getRecordValue(row, "address"));
  setFestivalField(festival, "dateEnd", getRecordValue(row, "dateEnd", "date_end"));
  setFestivalField(
    festival,
    "placeId",
    getRecordValue(row, "placeId", "placeID", "place_id"),
  );
  setFestivalField(festival, "tickets", getRecordValue(row, "tickets"));
  setFestivalField(festival, "timeEnd", getRecordValue(row, "timeEnd", "time_end"));
  setFestivalField(festival, "website", getRecordValue(row, "website"));
  setFestivalField(festival, "youtube", getRecordValue(row, "youtube"));
  setFestivalField(festival, "facebook", getRecordValue(row, "facebook"));
  setFestivalField(
    festival,
    "latitude",
    normalizeFestivalNumber(getRecordValue(row, "latitude", "lat")),
  );
  setFestivalField(festival, "modified", getRecordValue(row, "modified"));
  setFestivalField(festival, "dateBegin", getRecordValue(row, "dateBegin", "date_begin"));
  setFestivalField(festival, "instagram", getRecordValue(row, "instagram"));
  setFestivalField(
    festival,
    "longitude",
    normalizeFestivalNumber(getRecordValue(row, "longitude", "lng", "lon")),
  );
  setFestivalField(festival, "stateName", normalizedStateName);
  setFestivalField(festival, "timeBegin", getRecordValue(row, "timeBegin", "time_begin"));
  setFestivalField(festival, "attendance", getRecordValue(row, "attendance"));
  setFestivalField(festival, "description", getRecordValue(row, "description"));
  setFestivalField(festival, "established", getRecordValue(row, "established"));
  setFestivalField(festival, "abbreviation", getRecordValue(row, "abbreviation"));
  setFestivalField(festival, "logoKey", getRecordValue(row, "logoKey", "logo_key"));
  setFestivalField(festival, "mapKey", getRecordValue(row, "mapKey", "map_key"));
  setFestivalField(festival, "campKey", getRecordValue(row, "campKey", "camp_key"));
  setFestivalField(
    festival,
    "discontinued",
    normalizeFestivalBoolean(getRecordValue(row, "discontinued")),
  );
  setFestivalField(
    festival,
    "lostAndFound",
    getRecordValue(row, "lostAndFound", "lost_and_found"),
  );

  return festival;
}

function compareFestivals(a, b) {
  const stateA = getUsStateDisplayName(a?.state, a?.stateName).toLowerCase();
  const stateB = getUsStateDisplayName(b?.state, b?.stateName).toLowerCase();
  if (stateA !== stateB) return stateA.localeCompare(stateB);

  const nameA = String(a.name ?? "").toLowerCase();
  const nameB = String(b.name ?? "").toLowerCase();
  return nameA.localeCompare(nameB);
}

function getFestivalsLastModified(festivals) {
  let latestUnix = 0;

  for (const festival of festivals) {
    const value = Date.parse(String(festival?.modified ?? ""));
    if (!Number.isFinite(value)) continue;
    latestUnix = Math.max(latestUnix, value);
  }

  if (!latestUnix) return null;
  return new Date(latestUnix).toUTCString();
}

function updateHashWithString(hash, value) {
  const normalized = String(value ?? "");
  let nextHash = hash >>> 0;

  for (let i = 0; i < normalized.length; i += 1) {
    nextHash ^= normalized.charCodeAt(i);
    nextHash = Math.imul(nextHash, 0x01000193);
  }

  return nextHash >>> 0;
}

function buildFestivalsEtag(festivals, lastModified = null) {
  let hash = 0x811c9dc5;
  hash = updateHashWithString(hash, lastModified ?? "");

  for (const festival of festivals) {
    hash = updateHashWithString(hash, "|");
    hash = updateHashWithString(hash, festival?.id);
    hash = updateHashWithString(hash, ":");
    hash = updateHashWithString(hash, festival?.modified);
    hash = updateHashWithString(hash, ":");
    hash = updateHashWithString(hash, festival?.slug);
  }

  return `W/"${(hash >>> 0).toString(16)}-${festivals.length}"`;
}

function doesIfNoneMatchHeaderMatch(ifNoneMatchHeader, etag) {
  const normalizedEtag = String(etag ?? "").trim();
  if (!normalizedEtag) return false;

  const normalizedHeader = String(ifNoneMatchHeader ?? "").trim();
  if (!normalizedHeader) return false;

  return normalizedHeader
    .split(",")
    .map((token) => token.trim())
    .some((token) => token === "*" || token === normalizedEtag);
}

function buildNotModifiedResponse(
  corsHeaders,
  { etag = "", lastModified = "", cacheControl = "no-store" } = {},
) {
  return new Response(null, {
    status: 304,
    headers: {
      "cache-control": cacheControl,
      ...(etag ? { etag } : {}),
      ...(lastModified ? { "last-modified": lastModified } : {}),
      ...corsHeaders,
    },
  });
}

async function fetchPublicFestivals(env) {
  const response = await fetch(buildSupabaseFestivalsUrl(env), {
    headers: buildSupabaseRequestHeaders(getSupabaseApiKey(env)),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `Supabase festivals request failed with status ${response.status}: ${errorText.slice(0, 300)}`,
    );
  }

  const payload = await response.json();
  if (!Array.isArray(payload)) {
    throw new Error("Supabase festivals response must be an array.");
  }

  return payload
    .map((row) => sanitizeFestivalRow(row))
    .filter((festival) => festival.id != null)
    .sort(compareFestivals);
}

export async function handleWeatherRequest(request, env, corsHeaders) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== "GET") {
    return jsonResponse(405, { error: "method_not_allowed" }, corsHeaders);
  }

  const url = new URL(request.url);
  const lat = parseCoordinate(url.searchParams.get("lat"), -90, 90);
  const lng = parseCoordinate(url.searchParams.get("lng"), -180, 180);
  if (lat == null || lng == null) {
    return jsonResponse(400, { error: "invalid_coordinates" }, corsHeaders);
  }

  try {
    const token = await getWeatherKitToken(env);
    const weatherResponse = await fetch(buildWeatherKitUrl(lat, lng), {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!weatherResponse.ok) {
      return jsonResponse(
        weatherResponse.status,
        { error: "weatherkit_error", status: weatherResponse.status },
        corsHeaders,
      );
    }

    const weatherPayload = await weatherResponse.json();
    return jsonResponse(
      200,
      {
        currentWeather: weatherPayload?.currentWeather ?? null,
        forecastDaily: weatherPayload?.forecastDaily ?? null,
      },
      corsHeaders,
      "public, max-age=600",
    );
  } catch (error) {
    return jsonResponse(
      500,
      {
        error: "proxy_error",
        message: String(error?.message ?? "Unknown error."),
      },
      corsHeaders,
    );
  }
}

export async function handleFestivalsRequest(request, env, corsHeaders, ctx) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== "GET") {
    return jsonResponse(405, { error: "method_not_allowed" }, corsHeaders);
  }

  const requestedEtag = request.headers.get("If-None-Match");
  const cacheControl = buildFestivalCacheControl(env);
  const cache = caches.default;
  const cachedResponse = await cache.match(request);
  if (cachedResponse) {
    const cachedEtag = String(cachedResponse.headers.get("etag") ?? "").trim();
    if (doesIfNoneMatchHeaderMatch(requestedEtag, cachedEtag)) {
      return buildNotModifiedResponse(corsHeaders, {
        etag: cachedEtag,
        lastModified: String(cachedResponse.headers.get("last-modified") ?? "").trim(),
        cacheControl:
          String(cachedResponse.headers.get("cache-control") ?? "").trim() ||
          cacheControl,
      });
    }
    return cloneResponseWithHeaders(cachedResponse, {
      ...corsHeaders,
      [FESTIVAL_FEED_STATE_HEADER]:
        String(cachedResponse.headers.get(FESTIVAL_FEED_STATE_HEADER) ?? "").trim() ||
        "live",
      [FESTIVAL_FEED_SOURCE_HEADER]: "edge-cache",
    });
  }

  try {
    const festivals = await fetchPublicFestivals(env);
    const lastModified = getFestivalsLastModified(festivals);
    const etag = buildFestivalsEtag(festivals, lastModified);
    const snapshot = buildFestivalSnapshotPayload(festivals, { etag, lastModified });
    const response = jsonResponse(200, festivals, {}, cacheControl, {
      "Cache-Tag": FESTIVALS_CACHE_TAG,
      ...buildFestivalFeedExtraHeaders({
        dataState: "live",
        dataSource: "supabase",
        etag,
        lastModified,
      }),
    });

    ctx.waitUntil(
      Promise.all([
        cache.put(request, response.clone()),
        persistFestivalSnapshot(request, env, snapshot),
      ]),
    );

    if (doesIfNoneMatchHeaderMatch(requestedEtag, etag)) {
      return buildNotModifiedResponse(corsHeaders, {
        etag,
        lastModified: lastModified ?? "",
        cacheControl,
      });
    }

    return cloneResponseWithHeaders(response, corsHeaders);
  } catch (error) {
    const { snapshot, source } = await readFestivalSnapshot(request, env);
    if (snapshot) {
      return buildFestivalSnapshotResponse(snapshot, corsHeaders, cacheControl, source);
    }

    return jsonResponse(
      500,
      {
        error: "festival_feed_error",
        message: String(error?.message ?? "Unknown error."),
      },
      corsHeaders,
    );
  }
}
