import { normalizeFestivalBoolean } from "../lib/festival-submissions.js";
import { festivalLocalDate, isTimezone } from "../lib/festival-schedules.js";
import {
  buildSupabaseAdminHeaders,
  buildSupabaseFestivalCheckinByUserFestivalYearUrl,
  buildSupabaseFestivalCheckinsByUserUrl,
  buildSupabaseFestivalCheckinsUrl,
  buildSupabasePublicFestivalByIdUrl,
  buildSupabasePublicFestivalsByIdsUrl,
  buildSupabaseRequestHeaders,
  fetchSupabaseJson,
  fetchSupabaseSingle,
  getSupabaseApiKey,
} from "../lib/supabase.js";

const FESTIVAL_CHECK_IN_RADIUS_MILES = 1;
const FESTIVAL_CHECK_IN_CLIENT_SKEW_MS = 10 * 60 * 1000;
const FESTIVAL_CHECK_IN_VALIDATION_METHOD = "date_location";

function getRecordValue(record, ...keys) {
  for (const key of keys) {
    if (record == null || typeof record !== "object") continue;
    if (!(key in record)) continue;
    const value = record[key];
    if (value !== undefined) return value;
  }
  return undefined;
}

function normalizePositiveInteger(value) {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;
  const integer = Math.trunc(parsed);
  return integer > 0 && integer === parsed ? integer : null;
}

function normalizeCoordinate(value, min, max) {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return null;
  return parsed;
}

function normalizeTimezoneOffsetMinutes(value) {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;
  const rounded = Math.round(parsed);
  if (Math.abs(parsed - rounded) > 0.001) return null;
  if (rounded < -14 * 60 || rounded > 14 * 60) return null;
  return rounded;
}

function toRadians(degrees) {
  return (degrees * Math.PI) / 180;
}

function calculateDistanceMiles(fromLat, fromLng, toLat, toLng) {
  const earthRadiusMiles = 3958.7613;
  const deltaLat = toRadians(toLat - fromLat);
  const deltaLng = toRadians(toLng - fromLng);
  const fromLatRadians = toRadians(fromLat);
  const toLatRadians = toRadians(toLat);
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(fromLatRadians) * Math.cos(toLatRadians) * Math.sin(deltaLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadiusMiles * c;
}

function parseDateOnly(value) {
  const raw = String(value ?? "").trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return raw;
}

function getClientLocalDateString(clientCheckedInAt, timezoneOffsetMinutes) {
  const timestamp = Date.parse(String(clientCheckedInAt ?? ""));
  if (!Number.isFinite(timestamp)) return null;
  const localTimestamp = timestamp - timezoneOffsetMinutes * 60 * 1000;
  return new Date(localTimestamp).toISOString().slice(0, 10);
}

function isDateWithinRange(date, startDate, endDate) {
  if (!date || !startDate || !endDate) return false;
  return date >= startDate && date <= endDate;
}

function isFestivalDiscontinued(festival) {
  if (normalizeFestivalBoolean(getRecordValue(festival, "discontinued")) === true) {
    return true;
  }

  return (
    String(getRecordValue(festival, "status") ?? "")
      .trim()
      .toLowerCase() === "discontinued"
  );
}

function normalizeCheckInRequest(body) {
  const festivalId = normalizePositiveInteger(body?.festivalId);
  if (festivalId == null) {
    return { value: null, error: "invalid_festival_id" };
  }

  const latitude = normalizeCoordinate(body?.latitude, -90, 90);
  const longitude = normalizeCoordinate(body?.longitude, -180, 180);
  if (latitude == null || longitude == null) {
    return { value: null, error: "invalid_coordinates" };
  }

  const clientCheckedInAt = String(body?.clientCheckedInAt ?? "").trim();
  const clientCheckedInAtMs = Date.parse(clientCheckedInAt);
  if (!clientCheckedInAt || !Number.isFinite(clientCheckedInAtMs)) {
    return { value: null, error: "invalid_client_checked_in_at" };
  }

  const timezoneOffsetMinutes = normalizeTimezoneOffsetMinutes(
    body?.timezoneOffsetMinutes,
  );
  if (timezoneOffsetMinutes == null) {
    return { value: null, error: "invalid_timezone_offset" };
  }

  const accuracyMeters =
    body?.accuracyMeters == null || body?.accuracyMeters === ""
      ? null
      : Number(body.accuracyMeters);
  if (
    accuracyMeters != null &&
    (!Number.isFinite(accuracyMeters) || accuracyMeters < 0)
  ) {
    return { value: null, error: "invalid_accuracy_meters" };
  }

  return {
    value: {
      festivalId,
      latitude,
      longitude,
      accuracyMeters,
      clientCheckedInAt,
      clientCheckedInAtMs,
      timezoneOffsetMinutes,
    },
    error: null,
  };
}

function validateFestivalCheckInCandidate({
  festival,
  latitude,
  longitude,
  clientCheckedInAt,
  timezoneOffsetMinutes,
  now = new Date(),
  radiusMiles = FESTIVAL_CHECK_IN_RADIUS_MILES,
}) {
  if (!festival) {
    return { value: null, error: "festival_not_found" };
  }

  if (isFestivalDiscontinued(festival)) {
    return { value: null, error: "festival_unavailable" };
  }

  const festivalLatitude = normalizeCoordinate(
    getRecordValue(festival, "latitude", "lat"),
    -90,
    90,
  );
  const festivalLongitude = normalizeCoordinate(
    getRecordValue(festival, "longitude", "lng", "lon"),
    -180,
    180,
  );
  if (festivalLatitude == null || festivalLongitude == null) {
    return { value: null, error: "festival_location_unavailable" };
  }

  const dateBegin = parseDateOnly(getRecordValue(festival, "dateBegin", "date_begin"));
  const dateEnd = parseDateOnly(getRecordValue(festival, "dateEnd", "date_end"));
  if (!dateBegin || !dateEnd) {
    return { value: null, error: "festival_dates_unavailable" };
  }

  const clientCheckedInAtMs = Date.parse(String(clientCheckedInAt ?? ""));
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(String(now ?? ""));
  if (!Number.isFinite(clientCheckedInAtMs) || !Number.isFinite(nowMs)) {
    return { value: null, error: "invalid_client_checked_in_at" };
  }
  if (Math.abs(nowMs - clientCheckedInAtMs) > FESTIVAL_CHECK_IN_CLIENT_SKEW_MS) {
    return { value: null, error: "stale_client_checked_in_at" };
  }

  const localDate = festival.season_timezone
    ? festivalLocalDate(new Date(nowMs), festival.season_timezone)
    : getClientLocalDateString(clientCheckedInAt, timezoneOffsetMinutes);
  if (!isDateWithinRange(localDate, dateBegin, dateEnd)) {
    return { value: null, error: "festival_not_active" };
  }
  if (festival.schedule_completeness === "complete" &&
      (!Array.isArray(festival.opening_dates) || !festival.opening_dates.some((entry) =>
        isDateWithinRange(localDate, entry.startDate, entry.endDate)))) {
    return { value: null, error: "festival_not_active" };
  }

  const distanceMiles = calculateDistanceMiles(
    latitude,
    longitude,
    festivalLatitude,
    festivalLongitude,
  );
  if (!Number.isFinite(distanceMiles) || distanceMiles > radiusMiles) {
    return {
      value: {
        distanceMiles: Number.isFinite(distanceMiles) ? distanceMiles : null,
        radiusMiles,
      },
      error: "festival_too_far",
    };
  }

  return {
    value: {
      attendanceYear: Number(localDate.slice(0, 4)),
      localDate,
      distanceMiles,
      festivalLatitude,
      festivalLongitude,
      radiusMiles,
    },
    error: null,
  };
}

function normalizeCheckInRow(row) {
  const festivalId = normalizePositiveInteger(getRecordValue(row, "festival_id"));
  const attendanceYear = normalizePositiveInteger(getRecordValue(row, "attendance_year"));
  const seasons = (row?.festival?.festival_seasons ?? []).filter((season) => isTimezone(season.timezone));
  const yearTimezones = [...new Set(seasons.filter((season) => season.year === attendanceYear).map((season) => season.timezone))];
  const allTimezones = [...new Set(seasons.map((season) => season.timezone))];
  const timezone = yearTimezones.length === 1 ? yearTimezones[0] : allTimezones.length === 1 ? allTimezones[0] : null;
  const checkedInAt = String(getRecordValue(row, "checked_in_at") ?? "").trim();
  const timestamp = new Date(checkedInAt);
  return {
    id: String(getRecordValue(row, "id") ?? "").trim(),
    userId: String(getRecordValue(row, "user_id") ?? "").trim(),
    festivalId,
    attendanceYear,
    checkedInAt,
    checkedInLocalDate: Number.isFinite(timestamp.getTime()) && timezone ? festivalLocalDate(timestamp, timezone) : null,
    distanceMiles: Number(getRecordValue(row, "distance_miles")),
    validationMethod: String(getRecordValue(row, "validation_method") ?? "").trim(),
    createdAt: String(getRecordValue(row, "created_at") ?? "").trim(),
  };
}

function normalizeBadgeFestival(row) {
  const festivalId = normalizePositiveInteger(getRecordValue(row, "id"));
  return {
    id: festivalId,
    slug: String(getRecordValue(row, "slug") ?? "").trim(),
    name: String(getRecordValue(row, "name") ?? "").trim(),
    city: String(getRecordValue(row, "city") ?? "").trim(),
    state: String(getRecordValue(row, "state") ?? "").trim(),
    abbreviation: String(getRecordValue(row, "abbreviation") ?? "").trim(),
    logoKey: String(getRecordValue(row, "logoKey", "logo_key") ?? "").trim(),
  };
}

function formatFestivalBadgeCollection(checkIns, festivalsById) {
  const groups = new Map();

  for (const rawCheckIn of Array.isArray(checkIns) ? checkIns : []) {
    const checkIn = normalizeCheckInRow(rawCheckIn);
    if (!checkIn.festivalId || !checkIn.attendanceYear || !checkIn.checkedInAt) {
      continue;
    }

    const key = String(checkIn.festivalId);
    if (!groups.has(key)) {
      groups.set(key, {
        festivalId: checkIn.festivalId,
        festival: normalizeBadgeFestival(
          festivalsById.get(key) ?? { id: checkIn.festivalId },
        ),
        checkIns: [],
      });
    }
    groups.get(key).checkIns.push(checkIn);
  }

  return [...groups.values()]
    .map((group) => {
      const sortedCheckIns = group.checkIns.sort(
        (a, b) =>
          b.attendanceYear - a.attendanceYear ||
          Date.parse(b.checkedInAt) - Date.parse(a.checkedInAt),
      );
      const attendanceYears = [
        ...new Set(sortedCheckIns.map((checkIn) => checkIn.attendanceYear)),
      ].sort((a, b) => b - a);
      const earnedTimes = sortedCheckIns
        .map((checkIn) => Date.parse(checkIn.checkedInAt))
        .filter(Number.isFinite);
      const firstEarnedAt = earnedTimes.length
        ? new Date(Math.min(...earnedTimes)).toISOString()
        : "";
      const lastEarnedAt = earnedTimes.length
        ? new Date(Math.max(...earnedTimes)).toISOString()
        : "";

      return {
        festivalId: group.festivalId,
        festival: group.festival,
        attendanceYears,
        earnedCount: attendanceYears.length,
        firstEarnedAt,
        lastEarnedAt,
        checkIns: sortedCheckIns.map((checkIn) => ({
          id: checkIn.id,
          attendanceYear: checkIn.attendanceYear,
          checkedInAt: checkIn.checkedInAt,
          checkedInLocalDate: checkIn.checkedInLocalDate,
          distanceMiles: Number.isFinite(checkIn.distanceMiles)
            ? checkIn.distanceMiles
            : null,
          validationMethod: checkIn.validationMethod,
        })),
      };
    })
    .sort((a, b) => {
      const aLast = Date.parse(a.lastEarnedAt);
      const bLast = Date.parse(b.lastEarnedAt);
      if (Number.isFinite(aLast) && Number.isFinite(bLast) && aLast !== bLast) {
        return bLast - aLast;
      }
      return String(a.festival?.name ?? "").localeCompare(
        String(b.festival?.name ?? ""),
        undefined,
        { sensitivity: "base" },
      );
    });
}

async function fetchPublicFestivalsByIds(env, festivalIds) {
  const normalizedIds = [...new Set(festivalIds.map(normalizePositiveInteger))]
    .filter((id) => id != null)
    .sort((a, b) => a - b);
  if (normalizedIds.length === 0) return new Map();

  const rows = await fetchSupabaseJson(
    buildSupabasePublicFestivalsByIdsUrl(env, normalizedIds, "*"),
    { headers: buildSupabaseRequestHeaders(getSupabaseApiKey(env)) },
    "Supabase festival badge festival lookup failed",
  );

  return new Map(
    (Array.isArray(rows) ? rows : []).map((row) => [
      String(getRecordValue(row, "id") ?? ""),
      row,
    ]),
  );
}

async function fetchUserFestivalBadges(env, userId) {
  const checkIns = await fetchSupabaseJson(
    buildSupabaseFestivalCheckinsByUserUrl(env, userId),
    { headers: buildSupabaseAdminHeaders(env) },
    "Supabase festival check-ins lookup failed",
  );
  const festivalIds = (Array.isArray(checkIns) ? checkIns : [])
    .map((checkIn) => normalizePositiveInteger(getRecordValue(checkIn, "festival_id")))
    .filter((festivalId) => festivalId != null);
  const festivalsById = await fetchPublicFestivalsByIds(env, festivalIds);
  return formatFestivalBadgeCollection(checkIns, festivalsById);
}

async function fetchPublicFestivalById(env, festivalId) {
  return fetchSupabaseSingle(
    buildSupabasePublicFestivalByIdUrl(env, festivalId, "*"),
    { headers: buildSupabaseRequestHeaders(getSupabaseApiKey(env)) },
    "Supabase festival check-in festival lookup failed",
  );
}

async function fetchExistingCheckIn(env, userId, festivalId, attendanceYear) {
  return fetchSupabaseSingle(
    buildSupabaseFestivalCheckinByUserFestivalYearUrl(
      env,
      userId,
      festivalId,
      attendanceYear,
    ),
    { headers: buildSupabaseAdminHeaders(env) },
    "Supabase festival check-in lookup failed",
  );
}

async function insertFestivalCheckIn(env, payload) {
  const headers = new Headers(buildSupabaseAdminHeaders(env));
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Prefer", "return=representation");

  const response = await fetch(buildSupabaseFestivalCheckinsUrl(env), {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });

  if (response.status === 409) {
    return null;
  }

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `Supabase festival check-in insert failed with status ${response.status}: ${errorText.slice(0, 300)}`,
    );
  }

  const rows = await response.json();
  return Array.isArray(rows) ? (rows[0] ?? null) : rows;
}

async function createFestivalCheckIn(env, userId, body, options = {}) {
  const normalizedUserId = String(userId ?? "").trim();
  if (!normalizedUserId) {
    return { value: null, error: "invalid_user" };
  }

  const { value: requestValue, error: requestError } = normalizeCheckInRequest(body);
  if (requestError) {
    return { value: null, error: requestError };
  }

  const festival = await fetchPublicFestivalById(env, requestValue.festivalId);
  const { value: validationValue, error: validationError } =
    validateFestivalCheckInCandidate({
      festival,
      latitude: requestValue.latitude,
      longitude: requestValue.longitude,
      clientCheckedInAt: requestValue.clientCheckedInAt,
      timezoneOffsetMinutes: requestValue.timezoneOffsetMinutes,
      now: options.now ?? new Date(),
      radiusMiles: options.radiusMiles ?? FESTIVAL_CHECK_IN_RADIUS_MILES,
    });

  if (validationError) {
    return { value: validationValue, error: validationError };
  }

  const existing = await fetchExistingCheckIn(
    env,
    normalizedUserId,
    requestValue.festivalId,
    validationValue.attendanceYear,
  );
  if (existing) {
    return {
      value: {
        created: false,
        checkIn: normalizeCheckInRow(existing),
        badge: formatFestivalBadgeCollection(
          [existing],
          new Map([[String(festival.id), festival]]),
        )[0],
      },
      error: null,
    };
  }

  const insertedRow = await insertFestivalCheckIn(env, {
    user_id: normalizedUserId,
    festival_id: requestValue.festivalId,
    attendance_year: validationValue.attendanceYear,
    distance_miles: Number(validationValue.distanceMiles.toFixed(4)),
    validation_method: FESTIVAL_CHECK_IN_VALIDATION_METHOD,
  });
  // A concurrent duplicate may win the uniqueness constraint after our lookup.
  // Its confirmed existing row is valid attendance, but not a new insertion.
  const confirmedRow = insertedRow ??
    (await fetchExistingCheckIn(
      env,
      normalizedUserId,
      requestValue.festivalId,
      validationValue.attendanceYear,
    ));

  if (!confirmedRow) {
    throw new Error("Festival check-in insert did not return a row.");
  }

  return {
    value: {
      created: Boolean(insertedRow),
      checkIn: normalizeCheckInRow(confirmedRow),
      badge: formatFestivalBadgeCollection(
        [confirmedRow],
        new Map([[String(festival.id), festival]]),
      )[0],
    },
    error: null,
  };
}

export {
  FESTIVAL_CHECK_IN_CLIENT_SKEW_MS,
  FESTIVAL_CHECK_IN_RADIUS_MILES,
  calculateDistanceMiles,
  createFestivalCheckIn,
  fetchUserFestivalBadges,
  formatFestivalBadgeCollection,
  getClientLocalDateString,
  normalizeCheckInRequest,
  validateFestivalCheckInCandidate,
};

export const badgeService = {
  createFestivalCheckIn,
  fetchUserFestivalBadges,
};
