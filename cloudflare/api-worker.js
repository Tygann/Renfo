import {
  buildCorsHeaders,
  cloneResponseWithHeaders,
  getBearerToken,
  jsonResponse,
  parseCoordinate,
  readJsonBody,
} from "./lib/http.js";
import { buildWeatherKitUrl, getWeatherKitToken } from "./lib/weatherkit.js";
import {
  buildSupabaseAdminHeaders,
  buildSupabaseAuthUserUrl,
  buildSupabaseFestivalByIdUrl,
  buildSupabaseFestivalCreateSubmissionByIdUrl,
  buildSupabaseFestivalCreateSubmissionUrl,
  buildSupabaseFestivalCreateSubmissionsByUserUrl,
  buildSupabaseFestivalCreateSubmissionsListUrl,
  buildSupabaseFestivalEditSubmissionByIdUrl,
  buildSupabaseFestivalEditSubmissionUrl,
  buildSupabaseFestivalEditSubmissionsByUserUrl,
  buildSupabaseFestivalEditSubmissionsListUrl,
  buildSupabaseFestivalRevisionLogUrl,
  buildSupabaseFestivalsByIdsUrl,
  buildSupabaseFestivalsUrl,
  buildSupabaseProfileByIdUrl,
  buildSupabaseProfilesByIdsUrl,
  buildSupabaseRequestHeaders,
  buildSupabaseTableUrl,
  buildSupabaseUserAuthHeaders,
  fetchSupabaseJson,
  fetchSupabaseSingle,
  getSupabaseApiKey,
  getSupabasePublicApiKey,
} from "./lib/supabase.js";

const DEFAULT_FESTIVALS_CACHE_TTL_SECONDS = 900;
const FESTIVALS_CACHE_TAG = "renfo-festivals-feed";
const MAX_SUBMISSION_NOTES_LENGTH = 2000;
const MAX_REVIEW_NOTES_LENGTH = 2000;
const EDITABLE_FESTIVAL_FIELDS = new Set([
  "address",
  "attendance",
  "city",
  "dateBegin",
  "dateEnd",
  "description",
  "email",
  "established",
  "facebook",
  "instagram",
  "lostAndFound",
  "phone",
  "placeId",
  "state",
  "stateName",
  "status",
  "tickets",
  "timeBegin",
  "timeEnd",
  "website",
  "x",
  "youtube",
  "zip",
]);
const CREATABLE_FESTIVAL_FIELDS = new Set([
  "name",
  "abbreviation",
  "address",
  "attendance",
  "city",
  "dateBegin",
  "dateEnd",
  "description",
  "email",
  "established",
  "facebook",
  "instagram",
  "latitude",
  "longitude",
  "lostAndFound",
  "phone",
  "placeId",
  "state",
  "stateName",
  "status",
  "tickets",
  "timeBegin",
  "timeEnd",
  "website",
  "x",
  "youtube",
  "zip",
]);
const REQUIRED_CREATE_SUBMISSION_FIELDS = ["name", "city", "state"];
const REVIEWER_ROLES = new Set(["editor", "admin"]);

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

function getCloudflareApiToken(env) {
  return getEnvString(env, "CLOUDFLARE_API_TOKEN");
}

function getCloudflareZoneId(env) {
  return getEnvString(env, "CLOUDFLARE_ZONE_ID");
}

function buildCloudflareZonePurgeUrl(env) {
  const zoneId = getCloudflareZoneId(env);
  if (!zoneId) {
    throw new Error("Missing CLOUDFLARE_ZONE_ID.");
  }
  return `https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(zoneId)}/purge_cache`;
}

function getRecordValue(record, ...keys) {
  for (const key of keys) {
    if (!Object.hasOwn(record, key)) continue;
    const value = record[key];
    if (value === undefined) continue;
    return value;
  }
  return undefined;
}

function normalizeFestivalNumber(value) {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeFestivalBoolean(value) {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;

  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  if (!normalized) return null;
  if (["true", "t", "1", "yes", "y"].includes(normalized)) return true;
  if (["false", "f", "0", "no", "n"].includes(normalized)) return false;
  return null;
}

function normalizeFestivalLatitude(value) {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < -90 || parsed > 90) return null;
  return Number(parsed.toFixed(7));
}

function normalizeFestivalLongitude(value) {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < -180 || parsed > 180) return null;
  return Number(parsed.toFixed(7));
}

function normalizeFestivalEditableString(value, maxLength = 2000) {
  if (value == null) return null;
  const normalized = String(value).trim();
  if (!normalized) return null;
  return normalized.slice(0, maxLength);
}

function hasExplicitUriScheme(value) {
  return /^[a-z][a-z0-9+.-]*:/i.test(String(value ?? "").trim());
}

function normalizeFestivalLinkLikeValue(value, options = {}) {
  const { allowMailto = false, allowTel = false } = options;
  const normalized = normalizeFestivalEditableString(value);
  if (normalized == null) return null;

  if (!hasExplicitUriScheme(normalized)) {
    return normalized;
  }

  const lowered = normalized.toLowerCase();
  if (lowered.startsWith("http://") || lowered.startsWith("https://")) {
    return normalized;
  }
  if (allowMailto && lowered.startsWith("mailto:")) {
    return normalized;
  }
  if (allowTel && lowered.startsWith("tel:")) {
    return normalized;
  }

  return null;
}

function normalizeFestivalDate(value) {
  if (value == null) return null;
  const normalized = String(value).trim();
  if (!normalized) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(normalized) ? normalized : null;
}

function normalizeFestivalTime(value) {
  if (value == null) return null;
  const normalized = String(value).trim();
  if (!normalized) return null;
  return /^(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(normalized) ? normalized : null;
}

function normalizeFestivalEmail(value) {
  const normalized = normalizeFestivalEditableString(value, 320);
  if (normalized == null) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) ? normalized : null;
}

function normalizeFestivalZip(value) {
  if (value == null) return null;
  const normalized = String(value).trim();
  if (!normalized) return null;
  return /^[a-z0-9 -]{3,12}$/i.test(normalized) ? normalized : null;
}

function normalizeFestivalStatus(value) {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  if (!normalized) return null;

  const canonical = {
    active: "Active",
    upcoming: "Upcoming",
    inactive: "Inactive",
    discontinued: "Discontinued",
  };
  return canonical[normalized] ?? null;
}

function normalizeAppRole(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

function isReviewerRole(role) {
  return REVIEWER_ROLES.has(normalizeAppRole(role));
}

function normalizeFestivalInteger(value, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (value == null || value === "") return null;
  if (typeof value === "string" && !/^-?\d+$/.test(value.trim())) return null;

  const normalized = Number(value);
  if (!Number.isInteger(normalized) || normalized < min || normalized > max) {
    return null;
  }
  return normalized;
}

function canonicalizeEditableFieldName(key) {
  const normalized = String(key ?? "").trim();
  if (normalized === "placeID") return "placeId";
  return normalized;
}

function normalizeSubmissionId(value) {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  if (!normalized) return null;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
    normalized,
  )
    ? normalized
    : null;
}

function normalizeEditableFieldValue(key, value) {
  switch (key) {
    case "name":
      return normalizeFestivalEditableString(value, 200);
    case "abbreviation":
      return normalizeFestivalEditableString(value, 40);
    case "address":
    case "city":
    case "description":
    case "phone":
    case "placeId":
    case "state":
    case "stateName":
      return normalizeFestivalEditableString(value);
    case "website":
      return normalizeFestivalLinkLikeValue(value);
    case "tickets":
    case "lostAndFound":
      return normalizeFestivalLinkLikeValue(value, {
        allowMailto: true,
        allowTel: true,
      });
    case "facebook":
    case "instagram":
    case "x":
    case "youtube":
      return normalizeFestivalLinkLikeValue(value);
    case "dateBegin":
    case "dateEnd":
      return normalizeFestivalDate(value);
    case "email":
      return normalizeFestivalEmail(value);
    case "status":
      return normalizeFestivalStatus(value);
    case "timeBegin":
    case "timeEnd":
      return normalizeFestivalTime(value);
    case "zip":
      return normalizeFestivalZip(value);
    case "attendance":
      return normalizeFestivalInteger(value, 0, 1000000000);
    case "established":
      return normalizeFestivalInteger(value, 1000, 2500);
    case "latitude":
      return normalizeFestivalLatitude(value);
    case "longitude":
      return normalizeFestivalLongitude(value);
    default:
      return undefined;
  }
}

function normalizeFestivalId(value) {
  return normalizeFestivalInteger(value, 1, Number.MAX_SAFE_INTEGER);
}

function sanitizeSubmissionNotes(value) {
  if (value == null) return null;
  const normalized = String(value).trim();
  if (!normalized) return null;
  return normalized.slice(0, MAX_SUBMISSION_NOTES_LENGTH);
}

function sanitizeProposedChanges(rawChanges) {
  if (!rawChanges || typeof rawChanges !== "object" || Array.isArray(rawChanges)) {
    return { value: null, error: "proposedChanges must be a JSON object." };
  }

  const entries = Object.entries(rawChanges);
  if (entries.length === 0) {
    return { value: null, error: "At least one changed field is required." };
  }

  const proposedChanges = {};
  for (const [rawKey, rawValue] of entries) {
    const key = canonicalizeEditableFieldName(rawKey);
    if (!EDITABLE_FESTIVAL_FIELDS.has(key)) {
      return {
        value: null,
        error: `Field "${rawKey}" is not allowed in festival edit submissions.`,
      };
    }

    const normalizedValue = normalizeEditableFieldValue(key, rawValue);
    if (normalizedValue === undefined || normalizedValue === null) {
      return {
        value: null,
        error: `Field "${rawKey}" has an invalid value.`,
      };
    }

    proposedChanges[key] = normalizedValue;
  }

  return { value: proposedChanges, error: null };
}

function sanitizeProposedFestivalForCreate(rawFestival) {
  if (!rawFestival || typeof rawFestival !== "object" || Array.isArray(rawFestival)) {
    return { value: null, error: "proposedFestival must be a JSON object." };
  }

  const entries = Object.entries(rawFestival);
  if (entries.length === 0) {
    return { value: null, error: "At least one festival field is required." };
  }

  const proposedFestival = {};
  for (const [rawKey, rawValue] of entries) {
    const key = canonicalizeEditableFieldName(rawKey);
    if (!CREATABLE_FESTIVAL_FIELDS.has(key)) {
      return {
        value: null,
        error: `Field "${rawKey}" is not allowed in new festival submissions.`,
      };
    }

    const normalizedValue = normalizeEditableFieldValue(key, rawValue);
    if (normalizedValue === undefined || normalizedValue === null) {
      return {
        value: null,
        error: `Field "${rawKey}" has an invalid value.`,
      };
    }

    proposedFestival[key] = normalizedValue;
  }

  for (const requiredField of REQUIRED_CREATE_SUBMISSION_FIELDS) {
    if (!proposedFestival[requiredField]) {
      return {
        value: null,
        error: `Field "${requiredField}" is required for new festival submissions.`,
      };
    }
  }

  if (
    !proposedFestival.placeId &&
    !proposedFestival.website &&
    !proposedFestival.tickets
  ) {
    return {
      value: null,
      error: "Provide at least one source link or Apple place ID.",
    };
  }

  if (proposedFestival.latitude == null || proposedFestival.longitude == null) {
    return {
      value: null,
      error: "Both latitude and longitude are required for new festivals.",
    };
  }

  if (!proposedFestival.status) {
    proposedFestival.status = "Active";
  }

  return { value: proposedFestival, error: null };
}

async function getAuthenticatedSupabaseUser(env, accessToken) {
  const response = await fetch(buildSupabaseAuthUserUrl(env), {
    headers: buildSupabaseUserAuthHeaders(getSupabasePublicApiKey(env), accessToken),
  });

  if (response.status === 401 || response.status === 403) {
    return null;
  }

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `Supabase auth user request failed with status ${response.status}: ${errorText.slice(0, 300)}`,
    );
  }

  const payload = await response.json();
  return payload?.id ? payload : null;
}

async function getReviewerProfile(env, userId) {
  if (!userId) return null;
  return fetchSupabaseSingle(
    buildSupabaseProfileByIdUrl(env, userId),
    { headers: buildSupabaseAdminHeaders(env) },
    "Supabase profile request failed",
  );
}

async function getAuthenticatedUserProfile(env, accessToken, userId) {
  if (!userId) return null;
  return fetchSupabaseSingle(
    buildSupabaseProfileByIdUrl(env, userId),
    {
      headers: buildSupabaseUserAuthHeaders(getSupabasePublicApiKey(env), accessToken),
    },
    "Supabase self profile request failed",
  );
}

function sanitizeReviewNotes(value) {
  if (value == null) return null;
  const normalized = String(value).trim();
  if (!normalized) return null;
  return normalized.slice(0, MAX_REVIEW_NOTES_LENGTH);
}

function getFestivalColumnNameForEditField(fieldName) {
  if (fieldName === "placeId") return "placeID";
  return fieldName;
}

function getFestivalFieldValueForReview(row, fieldName) {
  const columnName = getFestivalColumnNameForEditField(fieldName);
  return getRecordValue(row, fieldName, columnName);
}

function mapProposedChangesToFestivalUpdate(proposedChanges) {
  const update = {};
  for (const [fieldName, value] of Object.entries(proposedChanges ?? {})) {
    update[getFestivalColumnNameForEditField(fieldName)] = value;
  }
  update.modified = new Date().toISOString();
  return update;
}

function mapProposedFestivalToFestivalInsert(proposedFestival) {
  const insert = {};
  for (const [fieldName, value] of Object.entries(proposedFestival ?? {})) {
    insert[getFestivalColumnNameForEditField(fieldName)] = value;
  }
  insert.modified = new Date().toISOString();
  return insert;
}

function buildPreviousValuesSnapshot(festivalRow, proposedChanges) {
  const previousValues = {};
  for (const fieldName of Object.keys(proposedChanges ?? {})) {
    previousValues[fieldName] = getFestivalFieldValueForReview(festivalRow, fieldName);
  }
  return previousValues;
}

function formatSubmissionForAdmin(submission, festivalsById, profilesById) {
  const proposedChanges =
    submission?.proposed_changes && typeof submission.proposed_changes === "object"
      ? submission.proposed_changes
      : {};

  return {
    submissionType: "edit",
    id: submission.id,
    festivalId: submission.festival_id,
    submittedBy: submission.submitted_by,
    status: submission.status,
    proposedChanges,
    submissionNotes: submission.submission_notes ?? null,
    reviewNotes: submission.review_notes ?? null,
    reviewedBy: submission.reviewed_by ?? null,
    reviewedAt: submission.reviewed_at ?? null,
    createdAt: submission.created_at ?? null,
    updatedAt: submission.updated_at ?? null,
    festival: festivalsById.get(String(submission.festival_id)) ?? null,
    submitter: profilesById.get(String(submission.submitted_by)) ?? null,
    reviewer: submission.reviewed_by
      ? (profilesById.get(String(submission.reviewed_by)) ?? null)
      : null,
  };
}

function formatCreateSubmissionForAdmin(submission, festivalsById, profilesById) {
  const proposedFestival =
    submission?.proposed_festival && typeof submission.proposed_festival === "object"
      ? submission.proposed_festival
      : {};
  const createdFestivalId = normalizeFestivalId(submission?.created_festival_id);

  return {
    submissionType: "create",
    id: submission.id,
    festivalId: createdFestivalId,
    submittedBy: submission.submitted_by,
    status: submission.status,
    proposedChanges: proposedFestival,
    submissionNotes: submission.submission_notes ?? null,
    reviewNotes: submission.review_notes ?? null,
    reviewedBy: submission.reviewed_by ?? null,
    reviewedAt: submission.reviewed_at ?? null,
    createdAt: submission.created_at ?? null,
    updatedAt: submission.updated_at ?? null,
    festival:
      createdFestivalId != null
        ? (festivalsById.get(String(createdFestivalId)) ?? null)
        : null,
    submitter: profilesById.get(String(submission.submitted_by)) ?? null,
    reviewer: submission.reviewed_by
      ? (profilesById.get(String(submission.reviewed_by)) ?? null)
      : null,
  };
}

async function fetchAdminFestivalEditSubmissions(env, status = "pending", limit = 50) {
  const submissions = await fetchSupabaseJson(
    buildSupabaseFestivalEditSubmissionsListUrl(env, status, limit),
    { headers: buildSupabaseAdminHeaders(env) },
    "Supabase festival edit submissions request failed",
  );

  if (!Array.isArray(submissions) || submissions.length === 0) {
    return [];
  }

  const festivalIds = [
    ...new Set(
      submissions
        .map((submission) => normalizeFestivalId(submission?.festival_id))
        .filter((value) => value != null),
    ),
  ];
  const profileIds = [
    ...new Set(
      submissions
        .flatMap((submission) => [submission?.submitted_by, submission?.reviewed_by])
        .map((value) => String(value ?? "").trim())
        .filter(Boolean),
    ),
  ];

  const [festivals, profiles] = await Promise.all([
    festivalIds.length > 0
      ? fetchSupabaseJson(
          buildSupabaseFestivalsByIdsUrl(env, festivalIds),
          { headers: buildSupabaseAdminHeaders(env) },
          "Supabase festivals lookup failed",
        )
      : Promise.resolve([]),
    profileIds.length > 0
      ? fetchSupabaseJson(
          buildSupabaseProfilesByIdsUrl(env, profileIds),
          { headers: buildSupabaseAdminHeaders(env) },
          "Supabase profiles lookup failed",
        )
      : Promise.resolve([]),
  ]);

  const festivalsById = new Map(
    (Array.isArray(festivals) ? festivals : []).map((festival) => [
      String(festival.id),
      {
        id: festival.id,
        name: festival.name ?? null,
        city: festival.city ?? null,
        state: festival.state ?? null,
        stateName: festival.stateName ?? null,
      },
    ]),
  );
  const profilesById = new Map(
    (Array.isArray(profiles) ? profiles : []).map((profile) => [
      String(profile.id),
      {
        id: profile.id,
        username: profile.username ?? null,
        email: profile.email ?? null,
        role: profile.role ?? null,
      },
    ]),
  );

  return submissions.map((submission) =>
    formatSubmissionForAdmin(submission, festivalsById, profilesById),
  );
}

async function fetchUserFestivalEditSubmissions(env, userId, status = "", limit = 50) {
  const submissions = await fetchSupabaseJson(
    buildSupabaseFestivalEditSubmissionsByUserUrl(env, userId, status, limit),
    { headers: buildSupabaseAdminHeaders(env) },
    "Supabase user festival edit submissions request failed",
  );

  if (!Array.isArray(submissions) || submissions.length === 0) {
    return [];
  }

  const festivalIds = [
    ...new Set(
      submissions
        .map((submission) => normalizeFestivalId(submission?.festival_id))
        .filter((value) => value != null),
    ),
  ];
  const profileIds = [
    ...new Set(
      submissions
        .flatMap((submission) => [submission?.submitted_by, submission?.reviewed_by])
        .map((value) => String(value ?? "").trim())
        .filter(Boolean),
    ),
  ];

  const [festivals, profiles] = await Promise.all([
    festivalIds.length > 0
      ? fetchSupabaseJson(
          buildSupabaseFestivalsByIdsUrl(env, festivalIds),
          { headers: buildSupabaseAdminHeaders(env) },
          "Supabase festivals lookup failed",
        )
      : Promise.resolve([]),
    profileIds.length > 0
      ? fetchSupabaseJson(
          buildSupabaseProfilesByIdsUrl(env, profileIds),
          { headers: buildSupabaseAdminHeaders(env) },
          "Supabase profiles lookup failed",
        )
      : Promise.resolve([]),
  ]);

  const festivalsById = new Map(
    (Array.isArray(festivals) ? festivals : []).map((festival) => [
      String(festival.id),
      {
        id: festival.id,
        name: festival.name ?? null,
        city: festival.city ?? null,
        state: festival.state ?? null,
        stateName: festival.stateName ?? null,
      },
    ]),
  );
  const profilesById = new Map(
    (Array.isArray(profiles) ? profiles : []).map((profile) => [
      String(profile.id),
      {
        id: profile.id,
        username: profile.username ?? null,
        email: profile.email ?? null,
        role: profile.role ?? null,
      },
    ]),
  );

  return submissions.map((submission) =>
    formatSubmissionForAdmin(submission, festivalsById, profilesById),
  );
}

async function fetchAdminFestivalCreateSubmissions(env, status = "pending", limit = 50) {
  const submissions = await fetchSupabaseJson(
    buildSupabaseFestivalCreateSubmissionsListUrl(env, status, limit),
    { headers: buildSupabaseAdminHeaders(env) },
    "Supabase festival create submissions request failed",
  );

  if (!Array.isArray(submissions) || submissions.length === 0) {
    return [];
  }

  const createdFestivalIds = [
    ...new Set(
      submissions
        .map((submission) => normalizeFestivalId(submission?.created_festival_id))
        .filter((value) => value != null),
    ),
  ];
  const profileIds = [
    ...new Set(
      submissions
        .flatMap((submission) => [submission?.submitted_by, submission?.reviewed_by])
        .map((value) => String(value ?? "").trim())
        .filter(Boolean),
    ),
  ];

  const [festivals, profiles] = await Promise.all([
    createdFestivalIds.length > 0
      ? fetchSupabaseJson(
          buildSupabaseFestivalsByIdsUrl(env, createdFestivalIds),
          { headers: buildSupabaseAdminHeaders(env) },
          "Supabase created festivals lookup failed",
        )
      : Promise.resolve([]),
    profileIds.length > 0
      ? fetchSupabaseJson(
          buildSupabaseProfilesByIdsUrl(env, profileIds),
          { headers: buildSupabaseAdminHeaders(env) },
          "Supabase profiles lookup failed",
        )
      : Promise.resolve([]),
  ]);

  const festivalsById = new Map(
    (Array.isArray(festivals) ? festivals : []).map((festival) => [
      String(festival.id),
      {
        id: festival.id,
        name: festival.name ?? null,
        city: festival.city ?? null,
        state: festival.state ?? null,
        stateName: festival.stateName ?? null,
      },
    ]),
  );
  const profilesById = new Map(
    (Array.isArray(profiles) ? profiles : []).map((profile) => [
      String(profile.id),
      {
        id: profile.id,
        username: profile.username ?? null,
        email: profile.email ?? null,
        role: profile.role ?? null,
      },
    ]),
  );

  return submissions.map((submission) =>
    formatCreateSubmissionForAdmin(submission, festivalsById, profilesById),
  );
}

async function fetchUserFestivalCreateSubmissions(env, userId, status = "", limit = 50) {
  const submissions = await fetchSupabaseJson(
    buildSupabaseFestivalCreateSubmissionsByUserUrl(env, userId, status, limit),
    { headers: buildSupabaseAdminHeaders(env) },
    "Supabase user festival create submissions request failed",
  );

  if (!Array.isArray(submissions) || submissions.length === 0) {
    return [];
  }

  const createdFestivalIds = [
    ...new Set(
      submissions
        .map((submission) => normalizeFestivalId(submission?.created_festival_id))
        .filter((value) => value != null),
    ),
  ];
  const profileIds = [
    ...new Set(
      submissions
        .flatMap((submission) => [submission?.submitted_by, submission?.reviewed_by])
        .map((value) => String(value ?? "").trim())
        .filter(Boolean),
    ),
  ];

  const [festivals, profiles] = await Promise.all([
    createdFestivalIds.length > 0
      ? fetchSupabaseJson(
          buildSupabaseFestivalsByIdsUrl(env, createdFestivalIds),
          { headers: buildSupabaseAdminHeaders(env) },
          "Supabase created festivals lookup failed",
        )
      : Promise.resolve([]),
    profileIds.length > 0
      ? fetchSupabaseJson(
          buildSupabaseProfilesByIdsUrl(env, profileIds),
          { headers: buildSupabaseAdminHeaders(env) },
          "Supabase profiles lookup failed",
        )
      : Promise.resolve([]),
  ]);

  const festivalsById = new Map(
    (Array.isArray(festivals) ? festivals : []).map((festival) => [
      String(festival.id),
      {
        id: festival.id,
        name: festival.name ?? null,
        city: festival.city ?? null,
        state: festival.state ?? null,
        stateName: festival.stateName ?? null,
      },
    ]),
  );
  const profilesById = new Map(
    (Array.isArray(profiles) ? profiles : []).map((profile) => [
      String(profile.id),
      {
        id: profile.id,
        username: profile.username ?? null,
        email: profile.email ?? null,
        role: profile.role ?? null,
      },
    ]),
  );

  return submissions.map((submission) =>
    formatCreateSubmissionForAdmin(submission, festivalsById, profilesById),
  );
}

async function fetchFestivalEditSubmissionById(env, submissionId) {
  return fetchSupabaseSingle(
    buildSupabaseFestivalEditSubmissionByIdUrl(env, submissionId),
    { headers: buildSupabaseAdminHeaders(env) },
    "Supabase festival edit submission request failed",
  );
}

async function fetchFestivalCreateSubmissionById(env, submissionId) {
  return fetchSupabaseSingle(
    buildSupabaseFestivalCreateSubmissionByIdUrl(env, submissionId),
    { headers: buildSupabaseAdminHeaders(env) },
    "Supabase festival create submission request failed",
  );
}

async function fetchFestivalRecordById(env, festivalId) {
  return fetchSupabaseSingle(
    buildSupabaseFestivalByIdUrl(env, festivalId),
    { headers: buildSupabaseAdminHeaders(env) },
    "Supabase festival request failed",
  );
}

async function findFestivalRecordByColumnValue(env, columnName, value) {
  const normalizedColumn = String(columnName ?? "").trim();
  if (!/^[a-zA-Z0-9_]+$/.test(normalizedColumn)) {
    throw new Error("Festival lookup column is invalid.");
  }
  const normalizedValue = String(value ?? "").trim();
  if (!normalizedValue) return null;

  const url = buildSupabaseTableUrl(env, "festivals");
  url.searchParams.set("select", "id,name,city,state,stateName,website,placeID");
  url.searchParams.set(normalizedColumn, `eq.${normalizedValue}`);
  url.searchParams.set("limit", "1");

  return fetchSupabaseSingle(
    url.toString(),
    { headers: buildSupabaseAdminHeaders(env) },
    "Supabase festival duplicate lookup failed",
  );
}

async function findFestivalCreateDuplicate(env, proposedFestival) {
  const placeId = normalizeFestivalEditableString(proposedFestival?.placeId, 255);
  if (placeId) {
    const byPlaceId = await findFestivalRecordByColumnValue(env, "placeID", placeId);
    if (byPlaceId) return byPlaceId;
  }

  const website = normalizeFestivalLinkLikeValue(proposedFestival?.website);
  if (website) {
    const byWebsite = await findFestivalRecordByColumnValue(env, "website", website);
    if (byWebsite) return byWebsite;
  }

  const name = normalizeFestivalEditableString(proposedFestival?.name, 200);
  const city = normalizeFestivalEditableString(proposedFestival?.city, 200);
  const state = normalizeFestivalEditableString(proposedFestival?.state, 60);
  if (!name || !city || !state) return null;

  const url = buildSupabaseTableUrl(env, "festivals");
  url.searchParams.set("select", "id,name,city,state,stateName,website,placeID");
  url.searchParams.set("name", `eq.${name}`);
  url.searchParams.set("city", `eq.${city}`);
  url.searchParams.set("state", `eq.${state}`);
  url.searchParams.set("limit", "1");

  return fetchSupabaseSingle(
    url.toString(),
    { headers: buildSupabaseAdminHeaders(env) },
    "Supabase festival duplicate lookup failed",
  );
}

async function updateFestivalEditSubmissionReview(env, submissionId, patch) {
  const url = buildSupabaseTableUrl(env, "festival_edit_submissions");
  url.searchParams.set(
    "select",
    "id,festival_id,submitted_by,status,proposed_changes,submission_notes,review_notes,reviewed_by,reviewed_at,created_at,updated_at",
  );
  url.searchParams.set("id", `eq.${submissionId}`);

  return fetchSupabaseSingle(
    url.toString(),
    {
      method: "PATCH",
      headers: new Headers({
        ...Object.fromEntries(buildSupabaseAdminHeaders(env).entries()),
        "Content-Type": "application/json; charset=utf-8",
        Prefer: "return=representation",
      }),
      body: JSON.stringify(patch),
    },
    "Supabase festival edit submission update failed",
  );
}

async function updateFestivalCreateSubmissionReview(env, submissionId, patch) {
  const url = buildSupabaseTableUrl(env, "festival_create_submissions");
  url.searchParams.set(
    "select",
    "id,submitted_by,status,proposed_festival,submission_notes,review_notes,reviewed_by,reviewed_at,created_festival_id,created_at,updated_at",
  );
  url.searchParams.set("id", `eq.${submissionId}`);

  return fetchSupabaseSingle(
    url.toString(),
    {
      method: "PATCH",
      headers: new Headers({
        ...Object.fromEntries(buildSupabaseAdminHeaders(env).entries()),
        "Content-Type": "application/json; charset=utf-8",
        Prefer: "return=representation",
      }),
      body: JSON.stringify(patch),
    },
    "Supabase festival create submission update failed",
  );
}

async function applyFestivalUpdate(env, festivalId, patch) {
  const url = buildSupabaseTableUrl(env, "festivals");
  url.searchParams.set("select", "id,modified");
  url.searchParams.set("id", `eq.${festivalId}`);

  return fetchSupabaseSingle(
    url.toString(),
    {
      method: "PATCH",
      headers: new Headers({
        ...Object.fromEntries(buildSupabaseAdminHeaders(env).entries()),
        "Content-Type": "application/json; charset=utf-8",
        Prefer: "return=representation",
      }),
      body: JSON.stringify(patch),
    },
    "Supabase festival update failed",
  );
}

async function insertFestivalRecord(env, payload) {
  const url = buildSupabaseTableUrl(env, "festivals");
  url.searchParams.set("select", "id,name,city,state,stateName,modified");

  return fetchSupabaseSingle(
    url.toString(),
    {
      method: "POST",
      headers: new Headers({
        ...Object.fromEntries(buildSupabaseAdminHeaders(env).entries()),
        "Content-Type": "application/json; charset=utf-8",
        Prefer: "return=representation",
      }),
      body: JSON.stringify(payload),
    },
    "Supabase festival insert failed",
  );
}

async function insertFestivalRevisionLog(env, payload) {
  return fetchSupabaseSingle(
    buildSupabaseFestivalRevisionLogUrl(env),
    {
      method: "POST",
      headers: new Headers({
        ...Object.fromEntries(buildSupabaseAdminHeaders(env).entries()),
        "Content-Type": "application/json; charset=utf-8",
        Prefer: "return=representation",
      }),
      body: JSON.stringify(payload),
    },
    "Supabase festival revision log insert failed",
  );
}

async function purgeFestivalFeedCache(request) {
  const cache = caches.default;
  const requestUrl = new URL(request.url);
  const candidates = [
    new URL("/api/festivals", requestUrl.origin).toString(),
    new URL("/api/festivals/", requestUrl.origin).toString(),
  ];

  await Promise.all(
    candidates.map((url) => cache.delete(new Request(url, { method: "GET" }))),
  );
}

async function purgeFestivalFeedCacheGlobally(env) {
  const token = getCloudflareApiToken(env);
  const zoneId = getCloudflareZoneId(env);
  if (!token || !zoneId) {
    return false;
  }

  const response = await fetch(buildCloudflareZonePurgeUrl(env), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=utf-8",
    },
    body: JSON.stringify({
      tags: [FESTIVALS_CACHE_TAG],
    }),
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(
      `Cloudflare festival cache purge failed (${response.status}): ${details || "Unknown error."}`,
    );
  }

  return true;
}

async function invalidateFestivalFeedCache(request, env) {
  let localDeleteError = null;

  try {
    await purgeFestivalFeedCache(request);
  } catch (error) {
    localDeleteError = error;
    console.error("Local festival cache purge failed.", error);
  }

  try {
    const purgedGlobally = await purgeFestivalFeedCacheGlobally(env);
    if (!purgedGlobally && localDeleteError) {
      throw localDeleteError;
    }
  } catch (error) {
    console.error("Global festival cache purge failed.", error);
    if (localDeleteError) {
      throw localDeleteError;
    }
    throw error;
  }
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

  const state = normalizeFestivalSlugSegment(getRecordValue(row, "state", "state_code"));
  const abbreviation = normalizeFestivalSlugSegment(
    getRecordValue(row, "abbreviation", "short_name", "festival_code"),
  );
  const handle = normalizeFestivalSlugSegment(getRecordValue(row, "x"));
  const name = normalizeFestivalSlugSegment(getRecordValue(row, "name"));
  const id = normalizeFestivalSlugSegment(getRecordValue(row, "id"));

  if (state && abbreviation) return `${state}-${abbreviation}`;
  return state || abbreviation || handle || name || id || null;
}

function setFestivalField(target, key, value) {
  if (value !== undefined) {
    target[key] = value;
  }
}

function sanitizeFestivalRow(row) {
  const festival = {};

  setFestivalField(festival, "id", getRecordValue(row, "id"));
  setFestivalField(festival, "slug", deriveFestivalSlug(row));
  setFestivalField(festival, "x", getRecordValue(row, "x"));
  setFestivalField(festival, "zip", getRecordValue(row, "zip"));
  setFestivalField(festival, "city", getRecordValue(row, "city"));
  setFestivalField(festival, "name", getRecordValue(row, "name"));
  setFestivalField(festival, "email", getRecordValue(row, "email"));
  setFestivalField(festival, "phone", getRecordValue(row, "phone"));
  setFestivalField(festival, "state", getRecordValue(row, "state"));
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
  setFestivalField(festival, "stateName", getRecordValue(row, "stateName", "state_name"));
  setFestivalField(festival, "timeBegin", getRecordValue(row, "timeBegin", "time_begin"));
  setFestivalField(festival, "attendance", getRecordValue(row, "attendance"));
  setFestivalField(festival, "description", getRecordValue(row, "description"));
  setFestivalField(festival, "established", getRecordValue(row, "established"));
  setFestivalField(festival, "abbreviation", getRecordValue(row, "abbreviation"));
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
  const stateA = String(a.stateName ?? a.state ?? "").toLowerCase();
  const stateB = String(b.stateName ?? b.state ?? "").toLowerCase();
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

async function handleWeatherRequest(request, env, corsHeaders) {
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

async function handleFestivalsRequest(request, env, corsHeaders, ctx) {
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
    return cloneResponseWithHeaders(cachedResponse, corsHeaders);
  }

  try {
    const festivals = await fetchPublicFestivals(env);
    const lastModified = getFestivalsLastModified(festivals);
    const etag = buildFestivalsEtag(festivals, lastModified);
    const response = jsonResponse(200, festivals, {}, cacheControl, {
      "Cache-Tag": FESTIVALS_CACHE_TAG,
      etag,
      ...(lastModified ? { "last-modified": lastModified } : {}),
    });

    ctx.waitUntil(cache.put(request, response.clone()));

    if (doesIfNoneMatchHeaderMatch(requestedEtag, etag)) {
      return buildNotModifiedResponse(corsHeaders, {
        etag,
        lastModified: lastModified ?? "",
        cacheControl,
      });
    }

    return cloneResponseWithHeaders(response, corsHeaders);
  } catch (error) {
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

async function handleFestivalEditSubmissionRequest(request, env, corsHeaders) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return jsonResponse(405, { error: "method_not_allowed" }, corsHeaders);
  }

  const accessToken = getBearerToken(request);
  if (!accessToken) {
    return jsonResponse(401, { error: "missing_auth_token" }, corsHeaders);
  }

  const body = await readJsonBody(request);
  if (!body) {
    return jsonResponse(400, { error: "invalid_json_body" }, corsHeaders);
  }

  const festivalId = normalizeFestivalId(body.festivalId);
  if (festivalId == null) {
    return jsonResponse(400, { error: "invalid_festival_id" }, corsHeaders);
  }

  const { value: proposedChanges, error: proposedChangesError } = sanitizeProposedChanges(
    body.proposedChanges,
  );
  if (proposedChangesError) {
    return jsonResponse(
      400,
      { error: "invalid_proposed_changes", message: proposedChangesError },
      corsHeaders,
    );
  }

  const submissionNotes = sanitizeSubmissionNotes(body.submissionNotes);

  try {
    const user = await getAuthenticatedSupabaseUser(env, accessToken);
    if (!user?.id) {
      return jsonResponse(401, { error: "invalid_auth_token" }, corsHeaders);
    }

    const response = await fetch(buildSupabaseFestivalEditSubmissionUrl(env), {
      method: "POST",
      headers: new Headers({
        ...Object.fromEntries(
          buildSupabaseUserAuthHeaders(
            getSupabasePublicApiKey(env),
            accessToken,
          ).entries(),
        ),
        "Content-Type": "application/json; charset=utf-8",
        Prefer: "return=representation",
      }),
      body: JSON.stringify({
        festival_id: festivalId,
        submitted_by: user.id,
        proposed_changes: proposedChanges,
        submission_notes: submissionNotes,
      }),
    });

    if (response.status === 401 || response.status === 403) {
      return jsonResponse(
        response.status,
        { error: "festival_edit_forbidden" },
        corsHeaders,
      );
    }

    if (!response.ok) {
      const errorText = await response.text();
      return jsonResponse(
        response.status === 409 ? 409 : 400,
        {
          error: "festival_edit_submission_failed",
          message: errorText.slice(0, 500),
        },
        corsHeaders,
      );
    }

    const payload = await response.json();
    return jsonResponse(
      201,
      Array.isArray(payload) ? (payload[0] ?? null) : payload,
      corsHeaders,
    );
  } catch (error) {
    return jsonResponse(
      500,
      {
        error: "festival_edit_submission_error",
        message: String(error?.message ?? "Unknown error."),
      },
      corsHeaders,
    );
  }
}

async function handleFestivalCreateSubmissionRequest(request, env, corsHeaders) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return jsonResponse(405, { error: "method_not_allowed" }, corsHeaders);
  }

  const accessToken = getBearerToken(request);
  if (!accessToken) {
    return jsonResponse(401, { error: "missing_auth_token" }, corsHeaders);
  }

  const body = await readJsonBody(request);
  if (!body) {
    return jsonResponse(400, { error: "invalid_json_body" }, corsHeaders);
  }

  const { value: proposedFestival, error: proposedFestivalError } =
    sanitizeProposedFestivalForCreate(body.proposedFestival);
  if (proposedFestivalError) {
    return jsonResponse(
      400,
      { error: "invalid_proposed_festival", message: proposedFestivalError },
      corsHeaders,
    );
  }

  const submissionNotes = sanitizeSubmissionNotes(body.submissionNotes);

  try {
    const user = await getAuthenticatedSupabaseUser(env, accessToken);
    if (!user?.id) {
      return jsonResponse(401, { error: "invalid_auth_token" }, corsHeaders);
    }

    const userProfile = await getAuthenticatedUserProfile(env, accessToken, user.id);
    if (normalizeAppRole(userProfile?.role) !== "admin") {
      return jsonResponse(
        403,
        { error: "admin_role_required_for_create_submissions" },
        corsHeaders,
      );
    }

    const response = await fetch(buildSupabaseFestivalCreateSubmissionUrl(env), {
      method: "POST",
      headers: new Headers({
        ...Object.fromEntries(
          buildSupabaseUserAuthHeaders(
            getSupabasePublicApiKey(env),
            accessToken,
          ).entries(),
        ),
        "Content-Type": "application/json; charset=utf-8",
        Prefer: "return=representation",
      }),
      body: JSON.stringify({
        submitted_by: user.id,
        proposed_festival: proposedFestival,
        submission_notes: submissionNotes,
      }),
    });

    if (response.status === 401 || response.status === 403) {
      return jsonResponse(
        response.status,
        { error: "festival_create_forbidden" },
        corsHeaders,
      );
    }

    if (!response.ok) {
      const errorText = await response.text();
      return jsonResponse(
        response.status === 409 ? 409 : 400,
        {
          error: "festival_create_submission_failed",
          message: errorText.slice(0, 500),
        },
        corsHeaders,
      );
    }

    const payload = await response.json();
    return jsonResponse(
      201,
      Array.isArray(payload) ? (payload[0] ?? null) : payload,
      corsHeaders,
    );
  } catch (error) {
    return jsonResponse(
      500,
      {
        error: "festival_create_submission_error",
        message: String(error?.message ?? "Unknown error."),
      },
      corsHeaders,
    );
  }
}

async function handleUserFestivalEditsListRequest(request, env, corsHeaders) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== "GET") {
    return jsonResponse(405, { error: "method_not_allowed" }, corsHeaders);
  }

  const accessToken = getBearerToken(request);
  if (!accessToken) {
    return jsonResponse(401, { error: "missing_auth_token" }, corsHeaders);
  }

  try {
    const user = await getAuthenticatedSupabaseUser(env, accessToken);
    if (!user?.id) {
      return jsonResponse(401, { error: "invalid_auth_token" }, corsHeaders);
    }

    const url = new URL(request.url);
    const requestedStatus = String(url.searchParams.get("status") ?? "")
      .trim()
      .toLowerCase();
    const allowedStatuses = new Set(["pending", "approved", "rejected", "withdrawn"]);
    const status = allowedStatuses.has(requestedStatus) ? requestedStatus : "";
    const rawLimit = Number(url.searchParams.get("limit") ?? "50");
    const limit = Number.isFinite(rawLimit)
      ? Math.max(1, Math.min(100, Math.floor(rawLimit)))
      : 50;

    const submissions = await fetchUserFestivalEditSubmissions(
      env,
      user.id,
      status,
      limit,
    );
    return jsonResponse(200, submissions, corsHeaders);
  } catch (error) {
    return jsonResponse(
      500,
      {
        error: "user_festival_edits_error",
        message: String(error?.message ?? "Unknown error."),
      },
      corsHeaders,
    );
  }
}

async function handleUserFestivalCreatesListRequest(request, env, corsHeaders) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== "GET") {
    return jsonResponse(405, { error: "method_not_allowed" }, corsHeaders);
  }

  const accessToken = getBearerToken(request);
  if (!accessToken) {
    return jsonResponse(401, { error: "missing_auth_token" }, corsHeaders);
  }

  try {
    const user = await getAuthenticatedSupabaseUser(env, accessToken);
    if (!user?.id) {
      return jsonResponse(401, { error: "invalid_auth_token" }, corsHeaders);
    }

    const url = new URL(request.url);
    const requestedStatus = String(url.searchParams.get("status") ?? "")
      .trim()
      .toLowerCase();
    const allowedStatuses = new Set(["pending", "approved", "rejected", "withdrawn"]);
    const status = allowedStatuses.has(requestedStatus) ? requestedStatus : "";
    const rawLimit = Number(url.searchParams.get("limit") ?? "50");
    const limit = Number.isFinite(rawLimit)
      ? Math.max(1, Math.min(100, Math.floor(rawLimit)))
      : 50;

    const submissions = await fetchUserFestivalCreateSubmissions(
      env,
      user.id,
      status,
      limit,
    );
    return jsonResponse(200, submissions, corsHeaders);
  } catch (error) {
    return jsonResponse(
      500,
      {
        error: "user_festival_creates_error",
        message: String(error?.message ?? "Unknown error."),
      },
      corsHeaders,
    );
  }
}

async function requireReviewer(request, env, corsHeaders) {
  const accessToken = getBearerToken(request);
  if (!accessToken) {
    return {
      errorResponse: jsonResponse(401, { error: "missing_auth_token" }, corsHeaders),
    };
  }

  const user = await getAuthenticatedSupabaseUser(env, accessToken);
  if (!user?.id) {
    return {
      errorResponse: jsonResponse(401, { error: "invalid_auth_token" }, corsHeaders),
    };
  }

  const reviewerProfile = await getReviewerProfile(env, user.id);
  if (!isReviewerRole(reviewerProfile?.role)) {
    return {
      errorResponse: jsonResponse(403, { error: "reviewer_role_required" }, corsHeaders),
    };
  }

  return { user, reviewerProfile, accessToken, errorResponse: null };
}

async function handleAdminFestivalEditsListRequest(request, env, corsHeaders) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== "GET") {
    return jsonResponse(405, { error: "method_not_allowed" }, corsHeaders);
  }

  try {
    const reviewer = await requireReviewer(request, env, corsHeaders);
    if (reviewer.errorResponse) return reviewer.errorResponse;

    const url = new URL(request.url);
    const requestedStatus = String(url.searchParams.get("status") ?? "pending")
      .trim()
      .toLowerCase();
    const allowedStatuses = new Set(["pending", "approved", "rejected", "withdrawn"]);
    const status = allowedStatuses.has(requestedStatus) ? requestedStatus : "pending";
    const rawLimit = Number(url.searchParams.get("limit") ?? "50");
    const limit = Number.isFinite(rawLimit)
      ? Math.max(1, Math.min(100, Math.floor(rawLimit)))
      : 50;

    const submissions = await fetchAdminFestivalEditSubmissions(env, status, limit);
    return jsonResponse(200, submissions, corsHeaders);
  } catch (error) {
    return jsonResponse(
      500,
      {
        error: "admin_festival_edits_error",
        message: String(error?.message ?? "Unknown error."),
      },
      corsHeaders,
    );
  }
}

async function handleAdminFestivalCreatesListRequest(request, env, corsHeaders) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== "GET") {
    return jsonResponse(405, { error: "method_not_allowed" }, corsHeaders);
  }

  try {
    const reviewer = await requireReviewer(request, env, corsHeaders);
    if (reviewer.errorResponse) return reviewer.errorResponse;

    const url = new URL(request.url);
    const requestedStatus = String(url.searchParams.get("status") ?? "pending")
      .trim()
      .toLowerCase();
    const allowedStatuses = new Set(["pending", "approved", "rejected", "withdrawn"]);
    const status = allowedStatuses.has(requestedStatus) ? requestedStatus : "pending";
    const rawLimit = Number(url.searchParams.get("limit") ?? "50");
    const limit = Number.isFinite(rawLimit)
      ? Math.max(1, Math.min(100, Math.floor(rawLimit)))
      : 50;

    const submissions = await fetchAdminFestivalCreateSubmissions(env, status, limit);
    return jsonResponse(200, submissions, corsHeaders);
  } catch (error) {
    return jsonResponse(
      500,
      {
        error: "admin_festival_creates_error",
        message: String(error?.message ?? "Unknown error."),
      },
      corsHeaders,
    );
  }
}

async function handleAdminFestivalEditReviewRequest(
  request,
  env,
  corsHeaders,
  ctx,
  submissionId,
  decision,
) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return jsonResponse(405, { error: "method_not_allowed" }, corsHeaders);
  }

  const normalizedDecision =
    decision === "approve" || decision === "reject" ? decision : "";
  if (!normalizedDecision) {
    return jsonResponse(404, { error: "not_found" }, corsHeaders);
  }

  const normalizedSubmissionId = normalizeSubmissionId(submissionId);
  if (!normalizedSubmissionId) {
    return jsonResponse(400, { error: "invalid_submission_id" }, corsHeaders);
  }

  const body = (await readJsonBody(request)) ?? {};
  const reviewNotes = sanitizeReviewNotes(body.reviewNotes);

  try {
    const reviewer = await requireReviewer(request, env, corsHeaders);
    if (reviewer.errorResponse) return reviewer.errorResponse;

    const submission = await fetchFestivalEditSubmissionById(env, normalizedSubmissionId);
    if (!submission) {
      return jsonResponse(404, { error: "submission_not_found" }, corsHeaders);
    }

    if (String(submission.status ?? "").toLowerCase() !== "pending") {
      return jsonResponse(409, { error: "submission_not_pending" }, corsHeaders);
    }

    if (normalizedDecision === "reject") {
      const rejectedSubmission = await updateFestivalEditSubmissionReview(
        env,
        normalizedSubmissionId,
        {
          status: "rejected",
          review_notes: reviewNotes,
          reviewed_by: reviewer.user.id,
          reviewed_at: new Date().toISOString(),
        },
      );
      return jsonResponse(
        200,
        { decision: "rejected", submission: rejectedSubmission },
        corsHeaders,
      );
    }

    const festivalId = normalizeFestivalId(submission?.festival_id);
    if (festivalId == null) {
      return jsonResponse(400, { error: "submission_festival_id_invalid" }, corsHeaders);
    }

    const festival = await fetchFestivalRecordById(env, festivalId);
    if (!festival) {
      return jsonResponse(404, { error: "festival_not_found" }, corsHeaders);
    }

    const rawProposedChanges =
      submission.proposed_changes &&
      typeof submission.proposed_changes === "object" &&
      !Array.isArray(submission.proposed_changes)
        ? submission.proposed_changes
        : null;
    if (!rawProposedChanges || Object.keys(rawProposedChanges).length === 0) {
      return jsonResponse(400, { error: "empty_proposed_changes" }, corsHeaders);
    }

    const { value: proposedChanges, error: proposedChangesError } =
      sanitizeProposedChanges(rawProposedChanges);
    if (proposedChangesError) {
      return jsonResponse(
        409,
        {
          error: "submission_payload_invalid",
          message: proposedChangesError,
        },
        corsHeaders,
      );
    }

    const previousValues = buildPreviousValuesSnapshot(festival, proposedChanges);
    const appliedValues = Object.fromEntries(
      Object.entries(proposedChanges).map(([key, value]) => [key, value]),
    );

    await applyFestivalUpdate(
      env,
      festivalId,
      mapProposedChangesToFestivalUpdate(proposedChanges),
    );

    await insertFestivalRevisionLog(env, {
      festival_id: festivalId,
      submission_id: submission.id,
      changed_by: reviewer.user.id,
      previous_values: previousValues,
      applied_values: appliedValues,
    });

    const approvedSubmission = await updateFestivalEditSubmissionReview(
      env,
      normalizedSubmissionId,
      {
        status: "approved",
        review_notes: reviewNotes,
        reviewed_by: reviewer.user.id,
        reviewed_at: new Date().toISOString(),
      },
    );

    ctx.waitUntil(invalidateFestivalFeedCache(request, env));
    return jsonResponse(
      200,
      { decision: "approved", submission: approvedSubmission },
      corsHeaders,
    );
  } catch (error) {
    return jsonResponse(
      500,
      {
        error: "admin_festival_edit_review_error",
        message: String(error?.message ?? "Unknown error."),
      },
      corsHeaders,
    );
  }
}

async function handleAdminFestivalCreateReviewRequest(
  request,
  env,
  corsHeaders,
  ctx,
  submissionId,
  decision,
) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return jsonResponse(405, { error: "method_not_allowed" }, corsHeaders);
  }

  const normalizedDecision =
    decision === "approve" || decision === "reject" ? decision : "";
  if (!normalizedDecision) {
    return jsonResponse(404, { error: "not_found" }, corsHeaders);
  }

  const normalizedSubmissionId = normalizeSubmissionId(submissionId);
  if (!normalizedSubmissionId) {
    return jsonResponse(400, { error: "invalid_submission_id" }, corsHeaders);
  }

  const body = (await readJsonBody(request)) ?? {};
  const reviewNotes = sanitizeReviewNotes(body.reviewNotes);

  try {
    const reviewer = await requireReviewer(request, env, corsHeaders);
    if (reviewer.errorResponse) return reviewer.errorResponse;

    const submission = await fetchFestivalCreateSubmissionById(
      env,
      normalizedSubmissionId,
    );
    if (!submission) {
      return jsonResponse(404, { error: "submission_not_found" }, corsHeaders);
    }

    if (String(submission.status ?? "").toLowerCase() !== "pending") {
      return jsonResponse(409, { error: "submission_not_pending" }, corsHeaders);
    }

    if (normalizedDecision === "reject") {
      const rejectedSubmission = await updateFestivalCreateSubmissionReview(
        env,
        normalizedSubmissionId,
        {
          status: "rejected",
          review_notes: reviewNotes,
          reviewed_by: reviewer.user.id,
          reviewed_at: new Date().toISOString(),
        },
      );
      return jsonResponse(
        200,
        { decision: "rejected", submission: rejectedSubmission },
        corsHeaders,
      );
    }

    const rawProposedFestival =
      submission.proposed_festival &&
      typeof submission.proposed_festival === "object" &&
      !Array.isArray(submission.proposed_festival)
        ? submission.proposed_festival
        : null;
    if (!rawProposedFestival || Object.keys(rawProposedFestival).length === 0) {
      return jsonResponse(400, { error: "empty_proposed_festival" }, corsHeaders);
    }

    const { value: proposedFestival, error: proposedFestivalError } =
      sanitizeProposedFestivalForCreate(rawProposedFestival);
    if (proposedFestivalError) {
      return jsonResponse(
        409,
        {
          error: "submission_payload_invalid",
          message: proposedFestivalError,
        },
        corsHeaders,
      );
    }

    const duplicateFestival = await findFestivalCreateDuplicate(env, proposedFestival);
    if (duplicateFestival?.id != null) {
      return jsonResponse(
        409,
        {
          error: "festival_duplicate_conflict",
          message: "A matching festival already exists.",
          festival: {
            id: duplicateFestival.id,
            name: duplicateFestival.name ?? null,
            city: duplicateFestival.city ?? null,
            state: duplicateFestival.state ?? null,
            stateName: duplicateFestival.stateName ?? null,
          },
        },
        corsHeaders,
      );
    }

    const createdFestival = await insertFestivalRecord(
      env,
      mapProposedFestivalToFestivalInsert(proposedFestival),
    );
    const createdFestivalId = normalizeFestivalId(createdFestival?.id);
    if (createdFestivalId == null) {
      throw new Error("Festival create approval did not return a festival id.");
    }

    await insertFestivalRevisionLog(env, {
      festival_id: createdFestivalId,
      submission_id: submission.id,
      changed_by: reviewer.user.id,
      previous_values: {},
      applied_values: proposedFestival,
    });

    const approvedSubmission = await updateFestivalCreateSubmissionReview(
      env,
      normalizedSubmissionId,
      {
        status: "approved",
        review_notes: reviewNotes,
        reviewed_by: reviewer.user.id,
        reviewed_at: new Date().toISOString(),
        created_festival_id: createdFestivalId,
      },
    );

    ctx.waitUntil(invalidateFestivalFeedCache(request, env));
    return jsonResponse(
      200,
      {
        decision: "approved",
        submission: approvedSubmission,
        festival: {
          id: createdFestivalId,
          name: createdFestival.name ?? null,
          city: createdFestival.city ?? null,
          state: createdFestival.state ?? null,
          stateName: createdFestival.stateName ?? null,
        },
      },
      corsHeaders,
    );
  } catch (error) {
    return jsonResponse(
      500,
      {
        error: "admin_festival_create_review_error",
        message: String(error?.message ?? "Unknown error."),
      },
      corsHeaders,
    );
  }
}

export default {
  async fetch(request, env, ctx) {
    const corsHeaders = buildCorsHeaders(request, env);
    if (corsHeaders === null) {
      return jsonResponse(403, { error: "forbidden_origin" });
    }

    const url = new URL(request.url);
    if (url.pathname === "/api/weather") {
      return handleWeatherRequest(request, env, corsHeaders);
    }

    if (url.pathname === "/api/festivals" || url.pathname === "/api/festivals/") {
      return handleFestivalsRequest(request, env, corsHeaders, ctx);
    }

    if (
      url.pathname === "/api/festival-edits" ||
      url.pathname === "/api/festival-edits/"
    ) {
      if (request.method === "GET") {
        return handleUserFestivalEditsListRequest(request, env, corsHeaders);
      }
      return handleFestivalEditSubmissionRequest(request, env, corsHeaders);
    }

    if (
      url.pathname === "/api/festival-creates" ||
      url.pathname === "/api/festival-creates/"
    ) {
      if (request.method === "GET") {
        return handleUserFestivalCreatesListRequest(request, env, corsHeaders);
      }
      return handleFestivalCreateSubmissionRequest(request, env, corsHeaders);
    }

    if (
      url.pathname === "/api/admin/festival-edits" ||
      url.pathname === "/api/admin/festival-edits/"
    ) {
      return handleAdminFestivalEditsListRequest(request, env, corsHeaders);
    }

    if (
      url.pathname === "/api/admin/festival-creates" ||
      url.pathname === "/api/admin/festival-creates/"
    ) {
      return handleAdminFestivalCreatesListRequest(request, env, corsHeaders);
    }

    const adminReviewMatch = url.pathname.match(
      /^\/api\/admin\/festival-edits\/([^/]+)\/(approve|reject)\/?$/i,
    );
    if (adminReviewMatch) {
      return handleAdminFestivalEditReviewRequest(
        request,
        env,
        corsHeaders,
        ctx,
        adminReviewMatch[1],
        adminReviewMatch[2].toLowerCase(),
      );
    }

    const adminCreateReviewMatch = url.pathname.match(
      /^\/api\/admin\/festival-creates\/([^/]+)\/(approve|reject)\/?$/i,
    );
    if (adminCreateReviewMatch) {
      return handleAdminFestivalCreateReviewRequest(
        request,
        env,
        corsHeaders,
        ctx,
        adminCreateReviewMatch[1],
        adminCreateReviewMatch[2].toLowerCase(),
      );
    }

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    return jsonResponse(404, { error: "not_found" }, corsHeaders);
  },
};
