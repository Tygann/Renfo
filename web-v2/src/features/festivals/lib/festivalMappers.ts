import { appEnv } from "@/app/config/env";
import { normalizeFestivalRouteKey } from "@/features/festivals/lib/festivalRouting";
import type {
  Festival,
  FestivalApiRecord,
  FestivalFeedMetadata,
  FestivalFeedState,
  FestivalStatus,
} from "@/features/festivals/types/festival";
import { getUsStateDisplayName, normalizeUsStateCode } from "@/lib/usStates";

const DEFAULT_FESTIVAL_FEED_METADATA: FestivalFeedMetadata = Object.freeze({
  dataState: "live",
  dataSource: "",
  staleAsOf: "",
  lastModified: "",
  etag: "",
});

function normalizeString(value: string | number | null | undefined) {
  return String(value ?? "").trim();
}

function normalizeNullableString(value: string | number | null | undefined) {
  const normalized = normalizeString(value);
  return normalized || null;
}

function normalizeNumber(
  value: string | number | null | undefined,
  min: number,
  max: number,
) {
  if (value == null || value === "") {
    return null;
  }

  const normalized = Number(value);
  if (!Number.isFinite(normalized) || normalized < min || normalized > max) {
    return null;
  }

  return normalized;
}

function normalizeBoolean(value: boolean | string | number | null | undefined) {
  if (value === true || value === false) {
    return value;
  }

  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();

  return normalized === "true" || normalized === "1" || normalized === "yes";
}

function normalizeAssetKey(value: string | undefined) {
  const normalized = normalizeString(value);
  if (!normalized) {
    return null;
  }

  if (/^https?:\/\//i.test(normalized)) {
    return normalized;
  }

  return normalized.replace(/^\/+/, "");
}

function sanitizeAssetPart(value: string | undefined) {
  return normalizeString(value)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function getLegacyFestivalAssetKey(record: FestivalApiRecord, type: string) {
  const state = sanitizeAssetPart(record.state);
  const abbreviation = sanitizeAssetPart(record.abbreviation);
  const assetType = sanitizeAssetPart(type);

  if (!state || !abbreviation || !assetType) {
    return null;
  }

  return `${state}-${abbreviation}-${assetType}.png`;
}

function buildAssetUrl(assetKey: string | null) {
  if (!assetKey) {
    return null;
  }

  if (/^https?:\/\//i.test(assetKey)) {
    return assetKey;
  }

  return `${appEnv.assetsBaseUrl}/${assetKey}`;
}

function getFestivalAssetUrl(record: FestivalApiRecord, type: "logo" | "map" | "camp") {
  const explicitAssetKey = normalizeAssetKey(
    type === "logo" ? record.logoKey : type === "map" ? record.mapKey : record.campKey,
  );

  return buildAssetUrl(explicitAssetKey ?? getLegacyFestivalAssetKey(record, type));
}

function parseFestivalDate(value: string | undefined) {
  const normalized = normalizeString(value);
  if (!normalized) {
    return null;
  }

  const dateOnlyMatch = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const monthIndex = Number(dateOnlyMatch[2]) - 1;
    const day = Number(dateOnlyMatch[3]);
    const date = new Date(year, monthIndex, day);
    return Number.isFinite(date.getTime()) ? date : null;
  }

  const date = new Date(normalized);
  return Number.isFinite(date.getTime()) ? date : null;
}

function startOfLocalDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function capitalizeFestivalStatus(status: FestivalStatus) {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export function getDerivedFestivalStatus(
  record: FestivalApiRecord,
  now = new Date(),
): FestivalStatus {
  const explicitStatus = normalizeString(record.status).toLowerCase();
  if (normalizeBoolean(record.discontinued) || explicitStatus === "discontinued") {
    return "discontinued";
  }

  const start = parseFestivalDate(record.dateBegin);
  const end = parseFestivalDate(record.dateEnd);
  const today = startOfLocalDay(now);
  const startDay = start ? startOfLocalDay(start) : null;
  const endDay = end ? startOfLocalDay(end) : null;

  if (startDay && endDay) {
    if (today < startDay) return "upcoming";
    if (today > endDay) return "inactive";
    return "active";
  }

  if (startDay) {
    return today < startDay ? "upcoming" : "active";
  }

  if (endDay) {
    return today > endDay ? "inactive" : "active";
  }

  return explicitStatus === "active" ||
    explicitStatus === "upcoming" ||
    explicitStatus === "inactive"
    ? (explicitStatus as FestivalStatus)
    : "unknown";
}

export function getDaysUntilFestivalStart(record: FestivalApiRecord, now = new Date()) {
  if (getDerivedFestivalStatus(record, now) !== "upcoming") {
    return null;
  }

  const start = parseFestivalDate(record.dateBegin);
  if (!start) {
    return null;
  }

  const diffMs = startOfLocalDay(start).getTime() - startOfLocalDay(now).getTime();
  if (diffMs < 0) {
    return null;
  }

  return Math.floor(diffMs / (24 * 60 * 60 * 1000));
}

export function mapFestivalRecord(record: FestivalApiRecord, now = new Date()): Festival {
  const stateCode = normalizeUsStateCode(record.state);
  const stateName = getUsStateDisplayName(stateCode || record.state);
  const status = getDerivedFestivalStatus(record, now);
  const lat = normalizeNumber(record.latitude, -90, 90);
  const lng = normalizeNumber(record.longitude, -180, 180);
  const id = normalizeString(record.id);
  const slug = normalizeFestivalRouteKey(record.slug);
  const routeKey = normalizeFestivalRouteKey(slug ?? id) ?? id;
  const subtitle = [normalizeString(record.city), stateCode].filter(Boolean).join(", ");
  const dateBegin = normalizeString(record.dateBegin);
  const startDate = parseFestivalDate(record.dateBegin);
  const startMonth = startDate ? startDate.getMonth() + 1 : null;

  const festival: Festival = {
    id,
    numericId: Number.isFinite(Number(record.id)) ? Number(record.id) : null,
    slug,
    routeKey,
    name: normalizeString(record.name) || "Unnamed Festival",
    city: normalizeString(record.city),
    stateCode,
    stateName,
    subtitle,
    status,
    statusLabel: capitalizeFestivalStatus(status),
    address: normalizeString(record.address),
    zip: normalizeString(record.zip),
    description: normalizeString(record.description),
    website: normalizeString(record.website),
    tickets: normalizeString(record.tickets),
    lostAndFound: normalizeString(record.lostAndFound),
    email: normalizeString(record.email),
    phone: normalizeString(record.phone),
    facebook: normalizeString(record.facebook),
    instagram: normalizeString(record.instagram),
    x: normalizeString(record.x),
    youtube: normalizeString(record.youtube),
    attendance:
      record.attendance == null || normalizeString(record.attendance) === ""
        ? null
        : record.attendance,
    established:
      record.established == null || normalizeString(record.established) === ""
        ? null
        : record.established,
    abbreviation: normalizeString(record.abbreviation),
    logoUrl: getFestivalAssetUrl(record, "logo"),
    mapUrl: getFestivalAssetUrl(record, "map"),
    campUrl: getFestivalAssetUrl(record, "camp"),
    placeId: normalizeNullableString(record.placeId),
    lat,
    lng,
    hasCoordinates: lat != null && lng != null,
    dateBegin,
    dateEnd: normalizeString(record.dateEnd),
    timeBegin: normalizeString(record.timeBegin),
    timeEnd: normalizeString(record.timeEnd),
    daysUntilStart: getDaysUntilFestivalStart(record, now),
    startMonth,
    modified: normalizeString(record.modified),
    searchableText: "",
    discontinued: normalizeBoolean(record.discontinued) || status === "discontinued",
  };

  festival.searchableText = [
    festival.name,
    festival.city,
    festival.stateCode,
    festival.stateName,
    festival.statusLabel,
    festival.description,
    festival.address,
  ]
    .join(" ")
    .toLowerCase();

  return festival;
}

function normalizeFeedState(value: string | null): FestivalFeedState {
  return String(value ?? "")
    .trim()
    .toLowerCase() === "stale"
    ? "stale"
    : "live";
}

export function readFestivalFeedMetadata(response: Response): FestivalFeedMetadata {
  return {
    ...DEFAULT_FESTIVAL_FEED_METADATA,
    dataState: normalizeFeedState(response.headers.get("X-Renfo-Data-State")),
    dataSource: normalizeString(response.headers.get("X-Renfo-Data-Source")),
    staleAsOf: normalizeString(response.headers.get("X-Renfo-Stale-As-Of")),
    lastModified: normalizeString(response.headers.get("Last-Modified")),
    etag: normalizeString(response.headers.get("ETag")),
  };
}

export function compareFestivalsByName(a: Festival, b: Festival) {
  return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
}

export function compareFestivalsByStartDate(a: Festival, b: Festival) {
  const dateA = parseFestivalDate(a.dateBegin);
  const dateB = parseFestivalDate(b.dateBegin);

  if (!dateA && !dateB) return compareFestivalsByName(a, b);
  if (!dateA) return 1;
  if (!dateB) return -1;

  const diff = dateA.getTime() - dateB.getTime();
  return diff === 0 ? compareFestivalsByName(a, b) : diff;
}

export function compareFestivalsByUpdatedAt(a: Festival, b: Festival) {
  const dateA = Date.parse(a.modified);
  const dateB = Date.parse(b.modified);

  if (!Number.isFinite(dateA) && !Number.isFinite(dateB))
    return compareFestivalsByName(a, b);
  if (!Number.isFinite(dateA)) return 1;
  if (!Number.isFinite(dateB)) return -1;

  const diff = dateB - dateA;
  return diff === 0 ? compareFestivalsByName(a, b) : diff;
}
