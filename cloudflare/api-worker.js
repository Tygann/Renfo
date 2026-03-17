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
  buildFestivalSummaryMap,
  buildProfileSummaryMap,
  collectUniqueFestivalIds,
  collectUniqueProfileIds,
  formatCreateSubmissionForAdmin,
  formatCreateSubmissionForUser,
  formatSubmissionForAdmin,
  formatSubmissionForUser,
  normalizeFestivalBoolean,
  normalizeFestivalId,
  normalizeSubmissionId,
  sanitizeProposedChanges,
  sanitizeProposedFestivalForCreate,
  sanitizeReviewNotes,
  sanitizeSubmissionNotes,
} from "./lib/festival-submissions.js";
import {
  buildPrivateSubmissionAssetKey,
  buildPublishedSubmissionAssetKey,
  formatSubmissionAssetForResponse,
  getSubmissionAssetFieldName,
  getSubmissionAssetMaxBytes,
  hashSubmissionAssetBuffer,
  inferSubmissionAssetExtension,
  normalizeSubmissionAssetContentType,
  normalizeSubmissionAssetType,
  readSubmissionAssetUploads,
  writeSubmissionAssetUpload,
} from "./lib/submission-assets.js";
import {
  buildSupabaseAdminHeaders,
  buildSupabaseAuthUserUrl,
  buildSupabaseFestivalCreateSubmissionByIdUrl,
  buildSupabaseFestivalCreateSubmissionUrl,
  buildSupabaseFestivalCreateSubmissionsByUserUrl,
  buildSupabaseFestivalCreateSubmissionsListUrl,
  buildSupabaseFestivalEditSubmissionByIdUrl,
  buildSupabaseFestivalEditSubmissionUrl,
  buildSupabaseFestivalEditSubmissionsByUserUrl,
  buildSupabaseFestivalEditSubmissionsListUrl,
  buildSupabaseFestivalsByIdsUrl,
  buildSupabasePublicFestivalsByIdsUrl,
  buildSupabaseFestivalsUrl,
  buildSupabaseProfileByIdUrl,
  buildSupabaseProfilesByIdsUrl,
  buildSupabaseRpcUrl,
  buildSupabaseRequestHeaders,
  buildSupabaseTableUrl,
  buildSupabaseUserAuthHeaders,
  fetchSupabaseJson,
  fetchSupabaseSingle,
  getSupabaseApiKey,
  getSupabasePublicApiKey,
} from "./lib/supabase.js";

const DEFAULT_FESTIVALS_CACHE_TTL_SECONDS = 900;
const DEFAULT_FESTIVAL_SNAPSHOT_TTL_SECONDS = 60 * 60 * 24 * 30;
const FESTIVALS_CACHE_TAG = "renfo-festivals-feed";
const FESTIVAL_FEED_STATE_HEADER = "X-Renfo-Data-State";
const FESTIVAL_FEED_SOURCE_HEADER = "X-Renfo-Data-Source";
const FESTIVAL_FEED_STALE_AS_OF_HEADER = "X-Renfo-Stale-As-Of";
const FESTIVAL_SNAPSHOT_KV_KEY = "festival-feed-snapshot:v1";
const FESTIVAL_EDGE_SNAPSHOT_PATH = "/__renfo/internal/festival-feed-snapshot";
const FESTIVAL_SNAPSHOT_VERSION = 1;
const REVIEWER_ROLES = new Set(["editor", "admin"]);
const PRIVATE_SUBMISSION_ASSET_CACHE_CONTROL = "private, no-store";

function getEnvString(env, key) {
  return String(env?.[key] ?? "").trim();
}

function getSubmissionAssetsPrivateBucket(env) {
  const bucket = env?.SUBMISSION_ASSETS_PRIVATE;
  if (
    bucket &&
    typeof bucket.get === "function" &&
    typeof bucket.put === "function" &&
    typeof bucket.delete === "function"
  ) {
    return bucket;
  }
  return null;
}

function getFestivalAssetsPublicBucket(env) {
  const bucket = env?.FESTIVAL_ASSETS_PUBLIC;
  if (
    bucket &&
    typeof bucket.get === "function" &&
    typeof bucket.put === "function" &&
    typeof bucket.delete === "function"
  ) {
    return bucket;
  }
  return null;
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
  return jsonResponse(
    200,
    snapshot.festivals,
    corsHeaders,
    cacheControl,
    buildFestivalFeedExtraHeaders({
      dataState: "stale",
      dataSource,
      etag: snapshot.etag,
      lastModified: snapshot.lastModified,
      staleAsOf: snapshot.cachedAt,
    }),
  );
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

function normalizeAppRole(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

function isReviewerRole(role) {
  return REVIEWER_ROLES.has(normalizeAppRole(role));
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

async function fetchFestivalSummaryMap(env, festivalIds, errorMessage, options = {}) {
  const { usePublicView = false } = options;
  if (!Array.isArray(festivalIds) || festivalIds.length === 0) {
    return new Map();
  }

  const festivals = await fetchSupabaseJson(
    usePublicView
      ? buildSupabasePublicFestivalsByIdsUrl(env, festivalIds)
      : buildSupabaseFestivalsByIdsUrl(env, festivalIds),
    {
      headers: usePublicView
        ? buildSupabaseRequestHeaders(getSupabasePublicApiKey(env))
        : buildSupabaseAdminHeaders(env),
    },
    errorMessage,
  );

  return buildFestivalSummaryMap(festivals);
}

async function fetchProfileSummaryMap(env, profileIds) {
  if (!Array.isArray(profileIds) || profileIds.length === 0) {
    return new Map();
  }

  const profiles = await fetchSupabaseJson(
    buildSupabaseProfilesByIdsUrl(env, profileIds),
    { headers: buildSupabaseAdminHeaders(env) },
    "Supabase profiles lookup failed",
  );

  return buildProfileSummaryMap(profiles);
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

  const festivalIds = collectUniqueFestivalIds(
    submissions,
    (submission) => submission?.festival_id,
  );
  const profileIds = collectUniqueProfileIds(submissions);

  const [festivalsById, profilesById] = await Promise.all([
    fetchFestivalSummaryMap(env, festivalIds, "Supabase festivals lookup failed"),
    fetchProfileSummaryMap(env, profileIds),
  ]);

  return submissions.map((submission) =>
    formatSubmissionForAdmin(submission, festivalsById, profilesById),
  );
}

async function fetchUserFestivalEditSubmissions(
  env,
  accessToken,
  userId,
  status = "",
  limit = 50,
) {
  const submissions = await fetchSupabaseJson(
    buildSupabaseFestivalEditSubmissionsByUserUrl(env, userId, status, limit),
    {
      headers: buildSupabaseUserAuthHeaders(getSupabasePublicApiKey(env), accessToken),
    },
    "Supabase user festival edit submissions request failed",
  );

  if (!Array.isArray(submissions) || submissions.length === 0) {
    return [];
  }

  const festivalIds = collectUniqueFestivalIds(
    submissions,
    (submission) => submission?.festival_id,
  );
  const festivalsById = await fetchFestivalSummaryMap(
    env,
    festivalIds,
    "Supabase public festivals lookup failed",
    { usePublicView: true },
  );

  return submissions.map((submission) =>
    formatSubmissionForUser(submission, festivalsById),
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

  const createdFestivalIds = collectUniqueFestivalIds(
    submissions,
    (submission) => submission?.created_festival_id,
  );
  const profileIds = collectUniqueProfileIds(submissions);

  const [festivalsById, profilesById] = await Promise.all([
    fetchFestivalSummaryMap(
      env,
      createdFestivalIds,
      "Supabase created festivals lookup failed",
    ),
    fetchProfileSummaryMap(env, profileIds),
  ]);

  return submissions.map((submission) =>
    formatCreateSubmissionForAdmin(submission, festivalsById, profilesById),
  );
}

async function fetchUserFestivalCreateSubmissions(
  env,
  accessToken,
  userId,
  status = "",
  limit = 50,
) {
  const submissions = await fetchSupabaseJson(
    buildSupabaseFestivalCreateSubmissionsByUserUrl(env, userId, status, limit),
    {
      headers: buildSupabaseUserAuthHeaders(getSupabasePublicApiKey(env), accessToken),
    },
    "Supabase user festival create submissions request failed",
  );

  if (!Array.isArray(submissions) || submissions.length === 0) {
    return [];
  }

  const createdFestivalIds = collectUniqueFestivalIds(
    submissions,
    (submission) => submission?.created_festival_id,
  );
  const festivalsById = await fetchFestivalSummaryMap(
    env,
    createdFestivalIds,
    "Supabase public festivals lookup failed",
    { usePublicView: true },
  );

  return submissions.map((submission) =>
    formatCreateSubmissionForUser(submission, festivalsById),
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

async function reserveNextFestivalId(env) {
  const payload = await fetchSupabaseSingle(
    buildSupabaseRpcUrl(env, "reserve_next_festival_id"),
    {
      method: "POST",
      headers: new Headers({
        ...Object.fromEntries(buildSupabaseAdminHeaders(env).entries()),
        "Content-Type": "application/json; charset=utf-8",
      }),
      body: JSON.stringify({}),
    },
    "Supabase festival id reservation failed",
  );

  if (typeof payload === "number") {
    return payload;
  }
  if (typeof payload === "string" && /^\d+$/.test(payload)) {
    return Number(payload);
  }
  if (payload && typeof payload === "object") {
    const raw = payload?.reserve_next_festival_id ?? payload?.id ?? null;
    if (typeof raw === "number") return raw;
    if (typeof raw === "string" && /^\d+$/.test(raw)) return Number(raw);
  }

  throw new Error("Supabase returned an invalid reserved festival id.");
}

async function updateFestivalEditSubmissionReview(
  env,
  submissionId,
  patch,
  expectedStatus = "",
) {
  const url = buildSupabaseTableUrl(env, "festival_edit_submissions");
  url.searchParams.set(
    "select",
    "id,festival_id,submitted_by,status,proposed_changes,asset_uploads,submission_notes,review_notes,reviewed_by,reviewed_at,created_at,updated_at",
  );
  url.searchParams.set("id", `eq.${submissionId}`);
  if (expectedStatus) {
    url.searchParams.set("status", `eq.${expectedStatus}`);
  }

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

async function updateFestivalCreateSubmissionReview(
  env,
  submissionId,
  patch,
  expectedStatus = "",
) {
  const url = buildSupabaseTableUrl(env, "festival_create_submissions");
  url.searchParams.set(
    "select",
    "id,submitted_by,status,proposed_festival,asset_uploads,submission_notes,review_notes,reviewed_by,reviewed_at,created_festival_id,created_at,updated_at",
  );
  url.searchParams.set("id", `eq.${submissionId}`);
  if (expectedStatus) {
    url.searchParams.set("status", `eq.${expectedStatus}`);
  }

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

async function updateSubmissionAssetUploads(
  env,
  submissionType,
  submissionId,
  assetUploads,
  expectedStatus = "",
) {
  const patch = { asset_uploads: assetUploads };
  return submissionType === "create"
    ? updateFestivalCreateSubmissionReview(env, submissionId, patch, expectedStatus)
    : updateFestivalEditSubmissionReview(env, submissionId, patch, expectedStatus);
}

async function approveFestivalEditSubmission(
  env,
  submissionId,
  reviewerId,
  reviewNotes = null,
  assetKeys = {},
) {
  return fetchSupabaseSingle(
    buildSupabaseRpcUrl(env, "approve_festival_edit_submission"),
    {
      method: "POST",
      headers: new Headers({
        ...Object.fromEntries(buildSupabaseAdminHeaders(env).entries()),
        "Content-Type": "application/json; charset=utf-8",
      }),
      body: JSON.stringify({
        p_submission_id: submissionId,
        p_reviewer_id: reviewerId,
        p_review_notes: reviewNotes,
        p_asset_keys: assetKeys,
      }),
    },
    "Supabase festival edit approval failed",
  );
}

async function approveFestivalCreateSubmission(
  env,
  submissionId,
  reviewerId,
  reviewNotes = null,
  targetFestivalId = null,
  assetKeys = {},
) {
  return fetchSupabaseSingle(
    buildSupabaseRpcUrl(env, "approve_festival_create_submission"),
    {
      method: "POST",
      headers: new Headers({
        ...Object.fromEntries(buildSupabaseAdminHeaders(env).entries()),
        "Content-Type": "application/json; charset=utf-8",
      }),
      body: JSON.stringify({
        p_submission_id: submissionId,
        p_reviewer_id: reviewerId,
        p_review_notes: reviewNotes,
        p_target_festival_id: targetFestivalId,
        p_asset_keys: assetKeys,
      }),
    },
    "Supabase festival create approval failed",
  );
}

function mapReviewWorkflowErrorResponse(error, corsHeaders) {
  const message = String(error?.message ?? "").trim();
  if (!message) return null;

  const mappings = [
    { token: "submission_not_found", status: 404, error: "submission_not_found" },
    { token: "submission_not_pending", status: 409, error: "submission_not_pending" },
    { token: "festival_not_found", status: 404, error: "festival_not_found" },
    {
      token: "empty_proposed_changes",
      status: 400,
      error: "empty_proposed_changes",
    },
    {
      token: "empty_proposed_festival",
      status: 400,
      error: "empty_proposed_festival",
    },
    {
      token: "festival_duplicate_conflict",
      status: 409,
      error: "festival_duplicate_conflict",
      message: "A matching festival already exists.",
    },
    {
      token: "invalid_asset_keys",
      status: 400,
      error: "invalid_asset_keys",
      message: "Asset metadata for this review request is invalid.",
    },
    {
      token: "invalid_target_festival_id",
      status: 400,
      error: "invalid_target_festival_id",
    },
    {
      token: "festival_id_conflict",
      status: 409,
      error: "festival_id_conflict",
      message: "The reserved festival id is already in use.",
    },
    {
      token: "submission_asset_bucket_config_missing",
      status: 500,
      error: "submission_asset_bucket_config_missing",
      message: "Submission asset buckets are not configured on the worker environment.",
    },
    {
      token: "submission_asset_missing:",
      status: 409,
      error: "submission_asset_missing",
      message: "One of the uploaded submission assets could not be found.",
    },
  ];

  for (const mapping of mappings) {
    if (!message.includes(mapping.token)) continue;
    return jsonResponse(
      mapping.status,
      {
        error: mapping.error,
        ...(mapping.message ? { message: mapping.message } : {}),
      },
      corsHeaders,
    );
  }

  return null;
}

async function requireAuthenticatedUser(request, env, corsHeaders) {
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

  return { user, accessToken, errorResponse: null };
}

function getPendingSubmissionOwnerId(submission) {
  return String(submission?.submitted_by ?? "").trim();
}

function isPendingSubmission(submission) {
  return (
    String(submission?.status ?? "")
      .trim()
      .toLowerCase() === "pending"
  );
}

function getSubmissionAssetUploads(submission) {
  return readSubmissionAssetUploads(submission?.asset_uploads);
}

function getSubmissionAssetUpload(submission, assetType) {
  return (
    getSubmissionAssetUploads(submission)[normalizeSubmissionAssetType(assetType)] ?? null
  );
}

function buildSubmissionAssetUploadRecord(
  existingAsset,
  uploadedAsset,
  privateObjectKey,
) {
  const now = new Date().toISOString();
  return {
    assetType: uploadedAsset.assetType,
    status: "uploaded",
    originalFilename: uploadedAsset.originalFilename,
    contentType: uploadedAsset.contentType,
    fileExtension: uploadedAsset.extension,
    byteSize: uploadedAsset.byteSize,
    contentHash: uploadedAsset.contentHash,
    privateObjectKey,
    publishedObjectKey: null,
    promotedFestivalId: null,
    promotedAt: null,
    createdAt: existingAsset?.createdAt ?? now,
    updatedAt: now,
  };
}

function buildSubmissionAssetUploadsPatch(submission, assetType, assetRecord) {
  return writeSubmissionAssetUpload(submission?.asset_uploads, assetType, assetRecord);
}

function buildSubmissionAssetStatusPatch(submission, nextStatus) {
  const uploads = getSubmissionAssetUploads(submission);
  if (!Object.keys(uploads).length) return uploads;

  const now = new Date().toISOString();
  for (const asset of Object.values(uploads)) {
    asset.status = nextStatus;
    asset.updatedAt = now;
  }

  return uploads;
}

function hasUploadedSubmissionAssets(submission) {
  return Object.values(getSubmissionAssetUploads(submission)).some(
    (asset) =>
      String(asset?.status ?? "")
        .trim()
        .toLowerCase() === "uploaded",
  );
}

function createBucketConfigErrorResponse(corsHeaders) {
  return jsonResponse(
    500,
    {
      error: "submission_asset_bucket_config_missing",
      message: "Submission asset buckets are not configured on the worker environment.",
    },
    corsHeaders,
  );
}

async function readUploadedSubmissionAsset(request) {
  const formData = await request.formData();
  const assetType = normalizeSubmissionAssetType(formData.get("assetType"));
  if (!assetType) {
    return { error: "Select whether this upload is a logo, map, or campground map." };
  }

  const file = formData.get("file");
  if (!file || typeof file !== "object" || typeof file.arrayBuffer !== "function") {
    return { error: "Choose an image file before uploading." };
  }

  const contentType = normalizeSubmissionAssetContentType(file.type);
  if (!contentType) {
    return {
      error: "Only PNG, JPEG, and WEBP festival assets are supported right now.",
    };
  }

  const extension = inferSubmissionAssetExtension(file.name, contentType);
  if (!extension) {
    return {
      error: "Unable to determine a supported file extension for this upload.",
    };
  }

  const maxBytes = getSubmissionAssetMaxBytes(assetType);
  const byteSize = Number(file.size ?? 0);
  if (!Number.isFinite(byteSize) || byteSize <= 0) {
    return { error: "The selected file appears to be empty." };
  }
  if (byteSize > maxBytes) {
    const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    return {
      error: `${assetType === "logo" ? "Logo" : "Map"} uploads must be ${maxMb} MB or smaller.`,
    };
  }

  const buffer = await file.arrayBuffer();
  const contentHash = await hashSubmissionAssetBuffer(buffer);

  return {
    value: {
      assetType,
      byteSize,
      buffer,
      contentHash,
      contentType,
      extension,
      originalFilename: String(file.name ?? "upload").slice(0, 255),
    },
    error: null,
  };
}

async function fetchSubmissionRecordForUpload(
  env,
  submissionType,
  normalizedSubmissionId,
) {
  return submissionType === "create"
    ? fetchFestivalCreateSubmissionById(env, normalizedSubmissionId)
    : fetchFestivalEditSubmissionById(env, normalizedSubmissionId);
}

async function uploadSubmissionAssetToPrivateBucket(
  env,
  submissionType,
  submissionId,
  uploadedAsset,
) {
  const privateBucket = getSubmissionAssetsPrivateBucket(env);
  if (!privateBucket) {
    throw new Error("submission_asset_bucket_config_missing");
  }

  const privateObjectKey = buildPrivateSubmissionAssetKey(
    submissionType,
    submissionId,
    uploadedAsset.assetType,
    uploadedAsset.contentHash,
    uploadedAsset.extension,
  );

  await privateBucket.put(privateObjectKey, uploadedAsset.buffer, {
    httpMetadata: { contentType: uploadedAsset.contentType },
    customMetadata: {
      assetType: uploadedAsset.assetType,
      submissionId: normalizedSubmissionIdForMetadata(submissionId),
      submissionType,
    },
  });

  return privateObjectKey;
}

function normalizedSubmissionIdForMetadata(submissionId) {
  return String(submissionId ?? "")
    .trim()
    .toLowerCase();
}

async function rollbackPromotedSubmissionAssets(env, promotedAssets) {
  const publicBucket = getFestivalAssetsPublicBucket(env);
  if (!publicBucket || !Array.isArray(promotedAssets) || promotedAssets.length === 0) {
    return;
  }

  await Promise.all(
    promotedAssets.map((entry) =>
      publicBucket.delete(entry.publishedObjectKey).catch((error) => {
        console.error("Failed to roll back promoted submission asset.", error);
      }),
    ),
  );
}

async function promoteSubmissionAssetsForApproval(
  env,
  submissionType,
  submissionId,
  targetFestivalId,
  submission = null,
) {
  const privateBucket = getSubmissionAssetsPrivateBucket(env);
  const publicBucket = getFestivalAssetsPublicBucket(env);
  if (!privateBucket || !publicBucket) {
    throw new Error("submission_asset_bucket_config_missing");
  }

  const submissionRecord =
    submission ??
    (await fetchSubmissionRecordForUpload(env, submissionType, submissionId));
  const rawAssets = Object.values(getSubmissionAssetUploads(submissionRecord));
  if (rawAssets.length === 0) {
    return { promotedAssets: [], assetKeyPatch: {} };
  }

  const promotedAssets = [];
  const assetKeyPatch = {};

  for (const asset of rawAssets) {
    if (String(asset.status ?? "").toLowerCase() !== "uploaded") continue;

    const privateObject = await privateBucket.get(asset.privateObjectKey);
    if (!privateObject) {
      throw new Error(`submission_asset_missing:${asset.assetType}`);
    }

    const publishedObjectKey = buildPublishedSubmissionAssetKey(
      targetFestivalId,
      asset.assetType,
      asset.contentHash,
      asset.fileExtension,
    );

    await publicBucket.put(publishedObjectKey, await privateObject.arrayBuffer(), {
      httpMetadata: { contentType: asset.contentType },
      customMetadata: {
        sourceSubmissionAssetType: asset.assetType,
        sourceSubmissionType: submissionType,
        sourceSubmissionId: normalizedSubmissionIdForMetadata(submissionId),
      },
    });

    const fieldName = getSubmissionAssetFieldName(asset.assetType);
    if (fieldName) {
      assetKeyPatch[fieldName] = publishedObjectKey;
    }
    promotedAssets.push({
      assetType: asset.assetType,
      privateObjectKey: asset.privateObjectKey,
      publishedObjectKey,
    });
  }

  return { promotedAssets, assetKeyPatch };
}

async function finalizePromotedSubmissionAssets(
  env,
  submissionType,
  submission,
  promotedAssets,
  festivalId,
) {
  if (!Array.isArray(promotedAssets) || promotedAssets.length === 0) {
    return submission;
  }

  const privateBucket = getSubmissionAssetsPrivateBucket(env);
  const assetUploads = getSubmissionAssetUploads(submission);
  const now = new Date().toISOString();

  for (const entry of promotedAssets) {
    const asset = assetUploads[entry.assetType];
    if (!asset) continue;
    asset.status = "promoted";
    asset.publishedObjectKey = entry.publishedObjectKey;
    asset.promotedFestivalId = festivalId;
    asset.promotedAt = now;
    asset.updatedAt = now;
  }

  const updatedSubmission = await updateSubmissionAssetUploads(
    env,
    submissionType,
    normalizeSubmissionId(submission?.id),
    assetUploads,
  );

  await Promise.all(
    promotedAssets.map(async (entry) => {
      if (!privateBucket) return;
      await privateBucket.delete(entry.privateObjectKey).catch((error) => {
        console.error("Failed to delete promoted private submission asset.", error);
      });
    }),
  );

  return updatedSubmission ?? submission;
}

async function authorizeSubmissionAssetViewer(env, submission, userId) {
  if (getPendingSubmissionOwnerId(submission) === String(userId ?? "").trim()) {
    return true;
  }
  const reviewerProfile = await getReviewerProfile(env, userId);
  return isReviewerRole(reviewerProfile?.role);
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

  const hasAssetUploads = body.hasAssetUploads === true;
  const { value: proposedChanges, error: proposedChangesError } = sanitizeProposedChanges(
    body.proposedChanges,
    { allowEmpty: hasAssetUploads },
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

async function handleSubmissionAssetUploadRequest(
  request,
  env,
  corsHeaders,
  submissionType,
  submissionId,
) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return jsonResponse(405, { error: "method_not_allowed" }, corsHeaders);
  }

  if (!getSubmissionAssetsPrivateBucket(env)) {
    return createBucketConfigErrorResponse(corsHeaders);
  }

  const normalizedSubmissionId = normalizeSubmissionId(submissionId);
  if (!normalizedSubmissionId) {
    return jsonResponse(400, { error: "invalid_submission_id" }, corsHeaders);
  }

  let uploadedPrivateObjectKey = "";
  let assetRecordPersisted = false;

  try {
    const auth = await requireAuthenticatedUser(request, env, corsHeaders);
    if (auth.errorResponse) return auth.errorResponse;

    const submission = await fetchSubmissionRecordForUpload(
      env,
      submissionType,
      normalizedSubmissionId,
    );
    if (!submission) {
      return jsonResponse(404, { error: "submission_not_found" }, corsHeaders);
    }

    if (getPendingSubmissionOwnerId(submission) !== auth.user.id) {
      return jsonResponse(403, { error: "submission_asset_forbidden" }, corsHeaders);
    }

    if (!isPendingSubmission(submission)) {
      return jsonResponse(409, { error: "submission_not_pending" }, corsHeaders);
    }

    const uploaded = await readUploadedSubmissionAsset(request);
    if (uploaded.error) {
      return jsonResponse(
        400,
        { error: "invalid_submission_asset", message: uploaded.error },
        corsHeaders,
      );
    }

    const existingAsset = getSubmissionAssetUpload(submission, uploaded.value.assetType);

    const privateObjectKey = await uploadSubmissionAssetToPrivateBucket(
      env,
      submissionType,
      normalizedSubmissionId,
      uploaded.value,
    );
    uploadedPrivateObjectKey = privateObjectKey;

    const assetRecord = buildSubmissionAssetUploadRecord(
      existingAsset,
      uploaded.value,
      privateObjectKey,
    );
    const nextAssetUploads = buildSubmissionAssetUploadsPatch(
      submission,
      uploaded.value.assetType,
      assetRecord,
    );

    const updatedSubmission = await updateSubmissionAssetUploads(
      env,
      submissionType,
      normalizedSubmissionId,
      nextAssetUploads,
      "pending",
    );
    if (!updatedSubmission) {
      if (uploadedPrivateObjectKey) {
        getSubmissionAssetsPrivateBucket(env)
          ?.delete(uploadedPrivateObjectKey)
          .catch((error) => {
            console.error("Failed to delete superseded submission asset upload.", error);
          });
      }
      return jsonResponse(409, { error: "submission_not_pending" }, corsHeaders);
    }
    assetRecordPersisted = true;

    if (
      existingAsset?.privateObjectKey &&
      existingAsset.privateObjectKey !== privateObjectKey
    ) {
      getSubmissionAssetsPrivateBucket(env)
        ?.delete(existingAsset.privateObjectKey)
        .catch((error) => {
          console.error("Failed to delete replaced submission asset.", error);
        });
    }

    return jsonResponse(
      existingAsset ? 200 : 201,
      formatSubmissionAssetForResponse(
        assetRecord,
        submissionType,
        normalizedSubmissionId,
      ),
      corsHeaders,
    );
  } catch (error) {
    if (
      uploadedPrivateObjectKey &&
      !assetRecordPersisted &&
      getSubmissionAssetsPrivateBucket(env)
    ) {
      getSubmissionAssetsPrivateBucket(env)
        .delete(uploadedPrivateObjectKey)
        .catch((deleteError) => {
          console.error(
            "Failed to delete orphaned submission asset upload.",
            deleteError,
          );
        });
    }
    const message = String(error?.message ?? "Unknown error.");
    if (message.includes("submission_asset_bucket_config_missing")) {
      return createBucketConfigErrorResponse(corsHeaders);
    }
    return jsonResponse(
      500,
      { error: "submission_asset_upload_error", message },
      corsHeaders,
    );
  }
}

async function handleSubmissionAssetContentRequest(
  request,
  env,
  corsHeaders,
  submissionType,
  submissionId,
  assetType,
) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== "GET") {
    return jsonResponse(405, { error: "method_not_allowed" }, corsHeaders);
  }

  try {
    const auth = await requireAuthenticatedUser(request, env, corsHeaders);
    if (auth.errorResponse) return auth.errorResponse;

    const normalizedSubmissionId = normalizeSubmissionId(submissionId);
    const normalizedAssetType = normalizeSubmissionAssetType(assetType);
    if (!normalizedSubmissionId || !normalizedAssetType) {
      return jsonResponse(400, { error: "invalid_submission_asset_path" }, corsHeaders);
    }

    const submission = await fetchSubmissionRecordForUpload(
      env,
      submissionType,
      normalizedSubmissionId,
    );
    if (!submission) {
      return jsonResponse(404, { error: "submission_not_found" }, corsHeaders);
    }

    const asset = getSubmissionAssetUpload(submission, normalizedAssetType);
    if (!asset) {
      return jsonResponse(404, { error: "submission_asset_not_found" }, corsHeaders);
    }

    const authorized = await authorizeSubmissionAssetViewer(
      env,
      submission,
      auth.user.id,
    );
    if (!authorized) {
      return jsonResponse(403, { error: "submission_asset_forbidden" }, corsHeaders);
    }

    const isPromoted = String(asset.status ?? "").toLowerCase() === "promoted";
    const bucket = isPromoted
      ? getFestivalAssetsPublicBucket(env)
      : getSubmissionAssetsPrivateBucket(env);
    const objectKey = isPromoted ? asset.publishedObjectKey : asset.privateObjectKey;
    if (!bucket || !objectKey) {
      return createBucketConfigErrorResponse(corsHeaders);
    }

    const object = await bucket.get(objectKey);
    if (!object) {
      return jsonResponse(404, { error: "submission_asset_missing" }, corsHeaders);
    }

    return new Response(object.body, {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": asset.contentType || "application/octet-stream",
        "Cache-Control": PRIVATE_SUBMISSION_ASSET_CACHE_CONTROL,
      },
    });
  } catch (error) {
    return jsonResponse(
      500,
      {
        error: "submission_asset_content_error",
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
      accessToken,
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
      accessToken,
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
    const status =
      requestedStatus === "all"
        ? ""
        : allowedStatuses.has(requestedStatus)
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
    const status =
      requestedStatus === "all"
        ? ""
        : allowedStatuses.has(requestedStatus)
          ? requestedStatus
          : "pending";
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
  let promotedAssets = [];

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
          asset_uploads: buildSubmissionAssetStatusPatch(submission, "rejected"),
          status: "rejected",
          review_notes: reviewNotes,
          reviewed_by: reviewer.user.id,
          reviewed_at: new Date().toISOString(),
        },
        "pending",
      );
      if (!rejectedSubmission) {
        return jsonResponse(409, { error: "submission_not_pending" }, corsHeaders);
      }
      return jsonResponse(
        200,
        { decision: "rejected", submission: rejectedSubmission },
        corsHeaders,
      );
    }

    const promotionResult = await promoteSubmissionAssetsForApproval(
      env,
      "edit",
      normalizedSubmissionId,
      submission.festival_id,
      submission,
    );
    promotedAssets = promotionResult.promotedAssets;
    const assetKeyPatch = promotionResult.assetKeyPatch;

    let approvedSubmission = null;
    const approvalResult = await approveFestivalEditSubmission(
      env,
      normalizedSubmissionId,
      reviewer.user.id,
      reviewNotes,
      assetKeyPatch,
    );
    approvedSubmission = approvalResult?.submission ?? approvalResult ?? null;

    await finalizePromotedSubmissionAssets(
      env,
      "edit",
      submission,
      promotedAssets,
      submission.festival_id,
    ).catch((error) => {
      console.error("Failed to finalize promoted edit submission assets.", error);
    });

    ctx.waitUntil(invalidateFestivalFeedCache(request, env));
    return jsonResponse(
      200,
      { decision: "approved", submission: approvedSubmission },
      corsHeaders,
    );
  } catch (error) {
    await rollbackPromotedSubmissionAssets(env, promotedAssets);
    const mappedErrorResponse = mapReviewWorkflowErrorResponse(error, corsHeaders);
    if (mappedErrorResponse) return mappedErrorResponse;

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
  let promotedAssets = [];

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
          asset_uploads: buildSubmissionAssetStatusPatch(submission, "rejected"),
          status: "rejected",
          review_notes: reviewNotes,
          reviewed_by: reviewer.user.id,
          reviewed_at: new Date().toISOString(),
        },
        "pending",
      );
      if (!rejectedSubmission) {
        return jsonResponse(409, { error: "submission_not_pending" }, corsHeaders);
      }
      return jsonResponse(
        200,
        { decision: "rejected", submission: rejectedSubmission },
        corsHeaders,
      );
    }

    const reservedFestivalId = hasUploadedSubmissionAssets(submission)
      ? await reserveNextFestivalId(env)
      : null;
    const promotionResult = await promoteSubmissionAssetsForApproval(
      env,
      "create",
      normalizedSubmissionId,
      reservedFestivalId,
      submission,
    );
    promotedAssets = promotionResult.promotedAssets;
    const assetKeyPatch = promotionResult.assetKeyPatch;

    let approvedSubmission = null;
    let createdFestival = null;
    const approvalResult = await approveFestivalCreateSubmission(
      env,
      normalizedSubmissionId,
      reviewer.user.id,
      reviewNotes,
      reservedFestivalId,
      assetKeyPatch,
    );
    approvedSubmission = approvalResult?.submission ?? approvalResult ?? null;
    createdFestival = approvalResult?.festival ?? null;

    await finalizePromotedSubmissionAssets(
      env,
      "create",
      submission,
      promotedAssets,
      createdFestival?.id ?? reservedFestivalId,
    ).catch((error) => {
      console.error("Failed to finalize promoted create submission assets.", error);
    });

    ctx.waitUntil(invalidateFestivalFeedCache(request, env));
    return jsonResponse(
      200,
      {
        decision: "approved",
        submission: approvedSubmission,
        festival: createdFestival,
      },
      corsHeaders,
    );
  } catch (error) {
    await rollbackPromotedSubmissionAssets(env, promotedAssets);
    const mappedErrorResponse = mapReviewWorkflowErrorResponse(error, corsHeaders);
    if (mappedErrorResponse) return mappedErrorResponse;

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

    const submissionEditAssetMatch = url.pathname.match(
      /^\/api\/festival-edits\/([^/]+)\/assets\/?$/i,
    );
    if (submissionEditAssetMatch) {
      return handleSubmissionAssetUploadRequest(
        request,
        env,
        corsHeaders,
        "edit",
        submissionEditAssetMatch[1],
      );
    }

    const submissionCreateAssetMatch = url.pathname.match(
      /^\/api\/festival-creates\/([^/]+)\/assets\/?$/i,
    );
    if (submissionCreateAssetMatch) {
      return handleSubmissionAssetUploadRequest(
        request,
        env,
        corsHeaders,
        "create",
        submissionCreateAssetMatch[1],
      );
    }

    const submissionAssetMatch = url.pathname.match(
      /^\/api\/submission-assets\/(create|edit)\/([^/]+)\/([^/]+)\/?$/i,
    );
    if (submissionAssetMatch) {
      return handleSubmissionAssetContentRequest(
        request,
        env,
        corsHeaders,
        String(submissionAssetMatch[1]).toLowerCase(),
        submissionAssetMatch[2],
        submissionAssetMatch[3],
      );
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
