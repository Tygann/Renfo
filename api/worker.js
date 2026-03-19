import {
  buildCorsHeaders,
  getBearerToken,
  jsonResponse,
  readJsonBody,
} from "./lib/http.js";
import {
  buildFestivalSummaryMap,
  buildProfileSummaryMap,
  collectUniqueFestivalIds,
  collectUniqueProfileIds,
  formatCreateSubmissionForAdmin,
  formatCreateSubmissionForUser,
  formatSubmissionForAdmin,
  formatSubmissionForUser,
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
  buildSupabaseProfileByIdUrl,
  buildSupabaseProfilesByIdsUrl,
  buildSupabaseRpcUrl,
  buildSupabaseRequestHeaders,
  buildSupabaseTableUrl,
  buildSupabaseUserAuthHeaders,
  fetchSupabaseJson,
  fetchSupabaseSingle,
  getSupabasePublicApiKey,
} from "./lib/supabase.js";
import { routeApiRequest } from "./routes/router.js";

const FESTIVALS_CACHE_TAG = "renfo-festivals-feed";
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
    return routeApiRequest({
      request,
      url,
      env,
      ctx,
      corsHeaders,
      handlers: {
        handleFestivalEditSubmissionRequest,
        handleFestivalCreateSubmissionRequest,
        handleUserFestivalEditsListRequest,
        handleUserFestivalCreatesListRequest,
        handleSubmissionAssetUploadRequest,
        handleSubmissionAssetContentRequest,
        handleAdminFestivalEditsListRequest,
        handleAdminFestivalCreatesListRequest,
        handleAdminFestivalEditReviewRequest,
        handleAdminFestivalCreateReviewRequest,
      },
    });
  },
};
