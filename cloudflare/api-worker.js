const WEATHERKIT_BASE_URL = "https://weatherkit.apple.com/api/v1/weather/en";
const encoder = new TextEncoder();
const DEFAULT_FESTIVALS_VIEW = "public_festivals_feed";
const DEFAULT_FESTIVALS_CACHE_TTL_SECONDS = 300;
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
const REVIEWER_ROLES = new Set(["editor", "admin"]);

let cachedSigningKeyPromise = null;
let cachedToken = null;
let cachedTokenExpUnix = 0;

function getEnvString(env, key) {
  return String(env?.[key] ?? "").trim();
}

function getAllowedOrigins(env) {
  const multi = getEnvString(env, "ALLOWED_ORIGINS");
  if (multi) {
    const list = multi
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    if (list.length > 0) return list;
  }

  const single = getEnvString(env, "ALLOWED_ORIGIN");
  return single ? [single] : [];
}

function escapeRegexLiteral(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isOriginAllowed(origin, allowedOrigins) {
  for (const allowed of allowedOrigins) {
    if (allowed === "*") return true;
    if (!allowed.includes("*")) {
      if (origin === allowed) return true;
      continue;
    }

    const regex = new RegExp(
      `^${escapeRegexLiteral(allowed).replace(/\\\*/g, ".*")}$`,
    );
    if (regex.test(origin)) return true;
  }
  return false;
}

function toBase64Url(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function stringToBase64Url(value) {
  return toBase64Url(encoder.encode(String(value)));
}

function pemToArrayBuffer(pem) {
  const clean = String(pem)
    .replace(/\r/g, "")
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\n/g, "")
    .trim();

  if (!clean) {
    throw new Error("WEATHERKIT_P8 is empty or invalid.");
  }

  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function readAsnLength(bytes, index) {
  const first = bytes[index];
  if (first < 0x80) {
    return { length: first, nextIndex: index + 1 };
  }

  const count = first & 0x7f;
  if (count <= 0 || count > 4) {
    throw new Error("Invalid ASN.1 length.");
  }

  let length = 0;
  for (let i = 0; i < count; i += 1) {
    length = (length << 8) | bytes[index + 1 + i];
  }
  return { length, nextIndex: index + 1 + count };
}

function normalizeInteger(bytes, size) {
  let start = 0;
  while (start < bytes.length - 1 && bytes[start] === 0x00) {
    start += 1;
  }

  const sliced = bytes.slice(start);
  if (sliced.length > size) {
    throw new Error("Invalid ECDSA integer length.");
  }

  const out = new Uint8Array(size);
  out.set(sliced, size - sliced.length);
  return out;
}

function derToJoseSignature(signatureBytes, size = 32) {
  if (signatureBytes.length === size * 2 && signatureBytes[0] !== 0x30) {
    return signatureBytes;
  }

  let index = 0;
  if (signatureBytes[index] !== 0x30) {
    throw new Error("Expected DER sequence.");
  }
  index += 1;

  const sequenceLen = readAsnLength(signatureBytes, index);
  index = sequenceLen.nextIndex;
  const sequenceEnd = index + sequenceLen.length;

  if (signatureBytes[index] !== 0x02) {
    throw new Error("Expected DER integer for R.");
  }
  index += 1;

  const rLen = readAsnLength(signatureBytes, index);
  index = rLen.nextIndex;
  const r = signatureBytes.slice(index, index + rLen.length);
  index += rLen.length;

  if (signatureBytes[index] !== 0x02) {
    throw new Error("Expected DER integer for S.");
  }
  index += 1;

  const sLen = readAsnLength(signatureBytes, index);
  index = sLen.nextIndex;
  const s = signatureBytes.slice(index, index + sLen.length);
  index += sLen.length;

  if (index !== sequenceEnd) {
    throw new Error("Invalid DER signature length.");
  }

  const out = new Uint8Array(size * 2);
  out.set(normalizeInteger(r, size), 0);
  out.set(normalizeInteger(s, size), size);
  return out;
}

async function getSigningKey(env) {
  if (cachedSigningKeyPromise) {
    return cachedSigningKeyPromise;
  }

  const p8 = getEnvString(env, "WEATHERKIT_P8");
  if (!p8) {
    throw new Error("Missing WEATHERKIT_P8 secret.");
  }

  cachedSigningKeyPromise = crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(p8),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  return cachedSigningKeyPromise;
}

function getTokenTtlSeconds(env) {
  const raw = Number(
    getEnvString(env, "WEATHERKIT_TOKEN_TTL_SECONDS") || "1800",
  );
  if (!Number.isFinite(raw) || raw <= 0) return 1800;
  return Math.max(300, Math.min(3600, Math.floor(raw)));
}

async function getWeatherKitToken(env) {
  const teamId = getEnvString(env, "WEATHERKIT_TEAM_ID");
  const serviceId = getEnvString(env, "WEATHERKIT_SERVICE_ID");
  const keyId = getEnvString(env, "WEATHERKIT_KEY_ID");
  if (!teamId || !serviceId || !keyId) {
    throw new Error("Missing required WeatherKit env vars.");
  }

  const nowUnix = Math.floor(Date.now() / 1000);
  if (cachedToken && nowUnix < cachedTokenExpUnix - 60) {
    return cachedToken;
  }

  const ttl = getTokenTtlSeconds(env);
  const expUnix = nowUnix + ttl;
  const key = await getSigningKey(env);

  const header = {
    alg: "ES256",
    kid: keyId,
    id: `${teamId}.${serviceId}`,
    typ: "JWT",
  };
  const payload = {
    iss: teamId,
    sub: serviceId,
    iat: nowUnix,
    exp: expUnix,
  };

  const encodedHeader = stringToBase64Url(JSON.stringify(header));
  const encodedPayload = stringToBase64Url(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  const signatureDer = new Uint8Array(
    await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      encoder.encode(signingInput),
    ),
  );
  const signatureJose = derToJoseSignature(signatureDer);
  const token = `${signingInput}.${toBase64Url(signatureJose)}`;

  cachedToken = token;
  cachedTokenExpUnix = expUnix;
  return token;
}

function buildCorsHeaders(request, env) {
  const allowedOrigins = getAllowedOrigins(env);
  if (allowedOrigins.length === 0) return {};

  const origin = request.headers.get("Origin");
  if (!origin) return {};

  if (!isOriginAllowed(origin, allowedOrigins)) return null;

  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function jsonResponse(
  status,
  payload,
  corsHeaders = {},
  cacheControl = "no-store",
  extraHeaders = {},
) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": cacheControl,
      ...corsHeaders,
      ...extraHeaders,
    },
  });
}

function cloneResponseWithHeaders(response, extraHeaders = {}) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(extraHeaders)) {
    headers.set(key, value);
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function parseCoordinate(rawValue, min, max) {
  const value = Number(rawValue);
  if (!Number.isFinite(value)) return null;
  if (value < min || value > max) return null;
  return value;
}

function buildWeatherKitUrl(lat, lng) {
  const path = `${encodeURIComponent(lat.toFixed(6))}/${encodeURIComponent(lng.toFixed(6))}`;
  const url = new URL(`${WEATHERKIT_BASE_URL}/${path}`);
  url.searchParams.set("dataSets", "currentWeather,forecastDaily");
  url.searchParams.set("timezone", "auto");
  url.searchParams.set("countryCode", "US");
  return url.toString();
}

function getSupabasePublicApiKey(env) {
  return (
    getEnvString(env, "SUPABASE_API_KEY") || getEnvString(env, "SUPABASE_ANON_KEY")
  );
}

function getSupabaseAdminApiKey(env) {
  return (
    getEnvString(env, "SUPABASE_SERVICE_ROLE_KEY") ||
    getEnvString(env, "SUPABASE_SECRET_KEY")
  );
}

function getSupabaseApiKey(env) {
  return (
    getEnvString(env, "SUPABASE_API_KEY") ||
    getEnvString(env, "SUPABASE_ANON_KEY") ||
    getEnvString(env, "SUPABASE_SECRET_KEY")
  );
}

function getSupabaseRestBaseUrl(env) {
  const rawUrl = getEnvString(env, "SUPABASE_URL");
  if (!rawUrl) {
    throw new Error("Missing SUPABASE_URL.");
  }

  const url = new URL(rawUrl);
  const path = url.pathname.replace(/\/+$/, "");
  url.pathname = `${path}/rest/v1/`;
  return url;
}

function getSupabaseAuthBaseUrl(env) {
  const rawUrl = getEnvString(env, "SUPABASE_URL");
  if (!rawUrl) {
    throw new Error("Missing SUPABASE_URL.");
  }

  const url = new URL(rawUrl);
  const path = url.pathname.replace(/\/+$/, "");
  url.pathname = `${path}/auth/v1/`;
  return url;
}

function getSupabaseFestivalsView(env) {
  const viewName = getEnvString(env, "SUPABASE_FESTIVALS_VIEW");
  const normalized = viewName || DEFAULT_FESTIVALS_VIEW;
  if (!/^[a-zA-Z0-9_]+$/.test(normalized)) {
    throw new Error(
      "SUPABASE_FESTIVALS_VIEW must contain only letters, numbers, and underscores.",
    );
  }
  return normalized;
}

function buildSupabaseUserAuthHeaders(apiKey, accessToken) {
  if (!apiKey) {
    throw new Error(
      "Missing SUPABASE_API_KEY (preferred) or SUPABASE_ANON_KEY for authenticated requests.",
    );
  }
  if (!accessToken) {
    throw new Error("Missing Supabase access token.");
  }

  return new Headers({
    apikey: apiKey,
    Accept: "application/json",
    Authorization: `Bearer ${accessToken}`,
  });
}

function buildSupabaseAdminHeaders(env) {
  const adminApiKey = getSupabaseAdminApiKey(env);
  if (!adminApiKey) {
    throw new Error(
      "Missing SUPABASE_SERVICE_ROLE_KEY or SUPABASE_SECRET_KEY for admin review operations.",
    );
  }
  return buildSupabaseRequestHeaders(adminApiKey);
}

function buildSupabaseRequestHeaders(apiKey) {
  if (!apiKey) {
    throw new Error(
      "Missing SUPABASE_API_KEY (preferred) or SUPABASE_ANON_KEY for festival reads.",
    );
  }

  const headers = new Headers({
    apikey: apiKey,
    Accept: "application/json",
  });
  const usesLegacyJwtKey = !/^sb_(publishable|secret)_/.test(apiKey);
  if (usesLegacyJwtKey) {
    headers.set("Authorization", `Bearer ${apiKey}`);
  }
  return headers;
}

function buildSupabaseTableUrl(env, tableName) {
  if (!/^[a-zA-Z0-9_]+$/.test(String(tableName ?? ""))) {
    throw new Error(
      "Supabase table names must contain only letters, numbers, and underscores.",
    );
  }

  const url = getSupabaseRestBaseUrl(env);
  url.pathname = `${url.pathname.replace(/\/+$/, "")}/${tableName}`;
  return url;
}

function buildSupabaseFestivalsUrl(env) {
  const url = getSupabaseRestBaseUrl(env);
  url.pathname = `${url.pathname.replace(/\/+$/, "")}/${getSupabaseFestivalsView(env)}`;
  url.searchParams.set("select", "*");
  return url.toString();
}

function buildSupabaseFestivalEditSubmissionUrl(env) {
  const url = buildSupabaseTableUrl(env, "festival_edit_submissions");
  url.searchParams.set(
    "select",
    "id,festival_id,submitted_by,status,proposed_changes,submission_notes,created_at,updated_at",
  );
  return url.toString();
}

function buildSupabaseFestivalEditSubmissionsListUrl(env, status, limit = 50) {
  const url = buildSupabaseTableUrl(env, "festival_edit_submissions");
  url.searchParams.set(
    "select",
    "id,festival_id,submitted_by,status,proposed_changes,submission_notes,review_notes,reviewed_by,reviewed_at,created_at,updated_at",
  );
  if (status) {
    url.searchParams.set("status", `eq.${status}`);
  }
  url.searchParams.set("order", "created_at.asc");
  url.searchParams.set("limit", String(limit));
  return url.toString();
}

function buildSupabaseFestivalEditSubmissionsByUserUrl(
  env,
  userId,
  status,
  limit = 50,
) {
  const url = buildSupabaseTableUrl(env, "festival_edit_submissions");
  url.searchParams.set(
    "select",
    "id,festival_id,submitted_by,status,proposed_changes,submission_notes,review_notes,reviewed_by,reviewed_at,created_at,updated_at",
  );
  url.searchParams.set("submitted_by", `eq.${userId}`);
  if (status) {
    url.searchParams.set("status", `eq.${status}`);
  }
  url.searchParams.set("order", "created_at.desc");
  url.searchParams.set("limit", String(limit));
  return url.toString();
}

function buildSupabaseFestivalEditSubmissionByIdUrl(env, submissionId) {
  const url = buildSupabaseTableUrl(env, "festival_edit_submissions");
  url.searchParams.set(
    "select",
    "id,festival_id,submitted_by,status,proposed_changes,submission_notes,review_notes,reviewed_by,reviewed_at,created_at,updated_at",
  );
  url.searchParams.set("id", `eq.${submissionId}`);
  url.searchParams.set("limit", "1");
  return url.toString();
}

function buildSupabaseFestivalByIdUrl(env, festivalId, select = "*") {
  const url = buildSupabaseTableUrl(env, "festivals");
  url.searchParams.set("select", select);
  url.searchParams.set("id", `eq.${festivalId}`);
  url.searchParams.set("limit", "1");
  return url.toString();
}

function buildSupabaseFestivalsByIdsUrl(env, festivalIds) {
  const url = buildSupabaseTableUrl(env, "festivals");
  url.searchParams.set("select", "id,name,city,state,stateName");
  url.searchParams.set("id", `in.(${festivalIds.join(",")})`);
  return url.toString();
}

function buildSupabaseProfilesByIdsUrl(env, userIds) {
  const url = buildSupabaseTableUrl(env, "profiles");
  url.searchParams.set("select", "id,username,email,role");
  url.searchParams.set("id", `in.(${userIds.join(",")})`);
  return url.toString();
}

function buildSupabaseProfileByIdUrl(env, userId) {
  const url = buildSupabaseTableUrl(env, "profiles");
  url.searchParams.set("select", "id,username,email,role");
  url.searchParams.set("id", `eq.${userId}`);
  url.searchParams.set("limit", "1");
  return url.toString();
}

function buildSupabaseFestivalRevisionLogUrl(env) {
  const url = buildSupabaseTableUrl(env, "festival_revision_log");
  url.searchParams.set(
    "select",
    "id,festival_id,submission_id,changed_by,previous_values,applied_values,created_at",
  );
  return url.toString();
}

function buildSupabaseAuthUserUrl(env) {
  const url = getSupabaseAuthBaseUrl(env);
  url.pathname = `${url.pathname.replace(/\/+$/, "")}/user`;
  return url.toString();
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
  return /^(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(normalized)
    ? normalized
    : null;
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
  const normalized = String(value ?? "").trim().toLowerCase();
  if (!normalized) return null;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
    normalized,
  )
    ? normalized
    : null;
}

function normalizeEditableFieldValue(key, value) {
  switch (key) {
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
    default:
      return undefined;
  }
}

async function readJsonBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function getBearerToken(request) {
  const authHeader = request.headers.get("Authorization");
  if (!authHeader) return "";

  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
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

async function getAuthenticatedSupabaseUser(env, accessToken) {
  const response = await fetch(buildSupabaseAuthUserUrl(env), {
    headers: buildSupabaseUserAuthHeaders(
      getSupabasePublicApiKey(env),
      accessToken,
    ),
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

async function fetchSupabaseJson(url, options = {}, fallbackErrorLabel = "Supabase request failed") {
  const response = await fetch(url, options);
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `${fallbackErrorLabel} with status ${response.status}: ${errorText.slice(0, 500)}`,
    );
  }

  if (response.status === 204) return null;
  return response.json();
}

async function fetchSupabaseSingle(url, options = {}, fallbackErrorLabel = "Supabase request failed") {
  const payload = await fetchSupabaseJson(url, options, fallbackErrorLabel);
  if (Array.isArray(payload)) return payload[0] ?? null;
  return payload ?? null;
}

async function getReviewerProfile(env, userId) {
  if (!userId) return null;
  return fetchSupabaseSingle(
    buildSupabaseProfileByIdUrl(env, userId),
    { headers: buildSupabaseAdminHeaders(env) },
    "Supabase profile request failed",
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

function buildPreviousValuesSnapshot(festivalRow, proposedChanges) {
  const previousValues = {};
  for (const fieldName of Object.keys(proposedChanges ?? {})) {
    previousValues[fieldName] = getFestivalFieldValueForReview(
      festivalRow,
      fieldName,
    );
  }
  return previousValues;
}

function formatSubmissionForAdmin(
  submission,
  festivalsById,
  profilesById,
) {
  const proposedChanges =
    submission?.proposed_changes && typeof submission.proposed_changes === "object"
      ? submission.proposed_changes
      : {};

  return {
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
      ? profilesById.get(String(submission.reviewed_by)) ?? null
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

async function fetchUserFestivalEditSubmissions(
  env,
  userId,
  status = "",
  limit = 50,
) {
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

async function fetchFestivalEditSubmissionById(env, submissionId) {
  return fetchSupabaseSingle(
    buildSupabaseFestivalEditSubmissionByIdUrl(env, submissionId),
    { headers: buildSupabaseAdminHeaders(env) },
    "Supabase festival edit submission request failed",
  );
}

async function fetchFestivalRecordById(env, festivalId) {
  return fetchSupabaseSingle(
    buildSupabaseFestivalByIdUrl(env, festivalId),
    { headers: buildSupabaseAdminHeaders(env) },
    "Supabase festival request failed",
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
    candidates.map((url) =>
      cache.delete(new Request(url, { method: "GET" })),
    ),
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
  const explicitSlug = String(
    getRecordValue(row, "slug", "festival_slug") ?? "",
  ).trim();
  if (explicitSlug) return explicitSlug;

  const state = normalizeFestivalSlugSegment(
    getRecordValue(row, "state", "state_code"),
  );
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
  setFestivalField(
    festival,
    "dateEnd",
    getRecordValue(row, "dateEnd", "date_end"),
  );
  setFestivalField(
    festival,
    "placeId",
    getRecordValue(row, "placeId", "placeID", "place_id"),
  );
  setFestivalField(festival, "tickets", getRecordValue(row, "tickets"));
  setFestivalField(
    festival,
    "timeEnd",
    getRecordValue(row, "timeEnd", "time_end"),
  );
  setFestivalField(festival, "website", getRecordValue(row, "website"));
  setFestivalField(festival, "youtube", getRecordValue(row, "youtube"));
  setFestivalField(festival, "facebook", getRecordValue(row, "facebook"));
  setFestivalField(
    festival,
    "latitude",
    normalizeFestivalNumber(getRecordValue(row, "latitude", "lat")),
  );
  setFestivalField(festival, "modified", getRecordValue(row, "modified"));
  setFestivalField(
    festival,
    "dateBegin",
    getRecordValue(row, "dateBegin", "date_begin"),
  );
  setFestivalField(festival, "instagram", getRecordValue(row, "instagram"));
  setFestivalField(
    festival,
    "longitude",
    normalizeFestivalNumber(getRecordValue(row, "longitude", "lng", "lon")),
  );
  setFestivalField(
    festival,
    "stateName",
    getRecordValue(row, "stateName", "state_name"),
  );
  setFestivalField(
    festival,
    "timeBegin",
    getRecordValue(row, "timeBegin", "time_begin"),
  );
  setFestivalField(
    festival,
    "attendance",
    getRecordValue(row, "attendance"),
  );
  setFestivalField(
    festival,
    "description",
    getRecordValue(row, "description"),
  );
  setFestivalField(
    festival,
    "established",
    getRecordValue(row, "established"),
  );
  setFestivalField(
    festival,
    "abbreviation",
    getRecordValue(row, "abbreviation"),
  );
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

  const cache = caches.default;
  const cachedResponse = await cache.match(request);
  if (cachedResponse) {
    return cloneResponseWithHeaders(cachedResponse, corsHeaders);
  }

  try {
    const festivals = await fetchPublicFestivals(env);
    const lastModified = getFestivalsLastModified(festivals);
    const response = jsonResponse(
      200,
      festivals,
      {},
      buildFestivalCacheControl(env),
      {
        "Cache-Tag": FESTIVALS_CACHE_TAG,
        ...(lastModified ? { "last-modified": lastModified } : {}),
      },
    );

    ctx.waitUntil(cache.put(request, response.clone()));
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

  const { value: proposedChanges, error: proposedChangesError } =
    sanitizeProposedChanges(body.proposedChanges);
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
      Array.isArray(payload) ? payload[0] ?? null : payload,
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
    const allowedStatuses = new Set([
      "pending",
      "approved",
      "rejected",
      "withdrawn",
    ]);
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

async function requireReviewer(request, env, corsHeaders) {
  const accessToken = getBearerToken(request);
  if (!accessToken) {
    return {
      errorResponse: jsonResponse(
        401,
        { error: "missing_auth_token" },
        corsHeaders,
      ),
    };
  }

  const user = await getAuthenticatedSupabaseUser(env, accessToken);
  if (!user?.id) {
    return {
      errorResponse: jsonResponse(
        401,
        { error: "invalid_auth_token" },
        corsHeaders,
      ),
    };
  }

  const reviewerProfile = await getReviewerProfile(env, user.id);
  if (!isReviewerRole(reviewerProfile?.role)) {
    return {
      errorResponse: jsonResponse(
        403,
        { error: "reviewer_role_required" },
        corsHeaders,
      ),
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
    const allowedStatuses = new Set([
      "pending",
      "approved",
      "rejected",
      "withdrawn",
    ]);
    const status = allowedStatuses.has(requestedStatus)
      ? requestedStatus
      : "pending";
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

    const submission = await fetchFestivalEditSubmissionById(
      env,
      normalizedSubmissionId,
    );
    if (!submission) {
      return jsonResponse(
        404,
        { error: "submission_not_found" },
        corsHeaders,
      );
    }

    if (String(submission.status ?? "").toLowerCase() !== "pending") {
      return jsonResponse(
        409,
        { error: "submission_not_pending" },
        corsHeaders,
      );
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
      return jsonResponse(
        400,
        { error: "submission_festival_id_invalid" },
        corsHeaders,
      );
    }

    const festival = await fetchFestivalRecordById(env, festivalId);
    if (!festival) {
      return jsonResponse(
        404,
        { error: "festival_not_found" },
        corsHeaders,
      );
    }

    const rawProposedChanges =
      submission.proposed_changes &&
      typeof submission.proposed_changes === "object" &&
      !Array.isArray(submission.proposed_changes)
        ? submission.proposed_changes
        : null;
    if (!rawProposedChanges || Object.keys(rawProposedChanges).length === 0) {
      return jsonResponse(
        400,
        { error: "empty_proposed_changes" },
        corsHeaders,
      );
    }

    const {
      value: proposedChanges,
      error: proposedChangesError,
    } = sanitizeProposedChanges(rawProposedChanges);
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

    if (
      url.pathname === "/api/festivals" ||
      url.pathname === "/api/festivals/"
    ) {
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
      url.pathname === "/api/admin/festival-edits" ||
      url.pathname === "/api/admin/festival-edits/"
    ) {
      return handleAdminFestivalEditsListRequest(request, env, corsHeaders);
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

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    return jsonResponse(404, { error: "not_found" }, corsHeaders);
  },
};
