import { jsonResponse } from "../lib/http.js";
import {
  buildFestivalSummaryMap,
  buildProfileSummaryMap,
  collectUniqueFestivalIds,
  collectUniqueProfileIds,
  formatCreateSubmissionForAdmin,
  formatCreateSubmissionForUser,
  formatSubmissionForAdmin,
  formatSubmissionForUser,
} from "../lib/festival-submissions.js";
import {
  buildSupabaseAdminHeaders,
  buildSupabaseFestivalCreateSubmissionByIdUrl,
  buildSupabaseFestivalCreateSubmissionsByUserUrl,
  buildSupabaseFestivalCreateSubmissionsListUrl,
  buildSupabaseFestivalEditSubmissionByIdUrl,
  buildSupabaseFestivalEditSubmissionsByUserUrl,
  buildSupabaseFestivalEditSubmissionsListUrl,
  buildSupabaseFestivalsByIdsUrl,
  buildSupabasePublicFestivalsByIdsUrl,
  buildSupabaseProfilesByIdsUrl,
  buildSupabaseRpcUrl,
  buildSupabaseRequestHeaders,
  buildSupabaseTableUrl,
  buildSupabaseUserAuthHeaders,
  fetchSupabaseJson,
  fetchSupabaseSingle,
  getSupabasePublicApiKey,
} from "../lib/supabase.js";

export async function fetchFestivalSummaryMap(
  env,
  festivalIds,
  errorMessage,
  options = {},
) {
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

export async function fetchProfileSummaryMap(env, profileIds) {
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

export async function fetchAdminFestivalEditSubmissions(
  env,
  status = "pending",
  limit = 50,
  offset = 0,
) {
  const submissions = await fetchSupabaseJson(
    buildSupabaseFestivalEditSubmissionsListUrl(env, status, limit, offset),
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

export async function fetchUserFestivalEditSubmissions(
  env,
  accessToken,
  userId,
  status = "",
  limit = 50,
  festivalId = null,
  offset = 0,
) {
  const submissions = await fetchSupabaseJson(
    buildSupabaseFestivalEditSubmissionsByUserUrl(env, userId, status, limit, festivalId, offset),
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

export async function fetchAdminFestivalCreateSubmissions(
  env,
  status = "pending",
  limit = 50,
  offset = 0,
) {
  const submissions = await fetchSupabaseJson(
    buildSupabaseFestivalCreateSubmissionsListUrl(env, status, limit, offset),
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

export async function fetchUserFestivalCreateSubmissions(
  env,
  accessToken,
  userId,
  status = "",
  limit = 50,
  offset = 0,
) {
  const submissions = await fetchSupabaseJson(
    buildSupabaseFestivalCreateSubmissionsByUserUrl(env, userId, status, limit, offset),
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

export async function fetchFestivalEditSubmissionById(env, submissionId) {
  return fetchSupabaseSingle(
    buildSupabaseFestivalEditSubmissionByIdUrl(env, submissionId),
    { headers: buildSupabaseAdminHeaders(env) },
    "Supabase festival edit submission request failed",
  );
}

export async function fetchFestivalCreateSubmissionById(env, submissionId) {
  return fetchSupabaseSingle(
    buildSupabaseFestivalCreateSubmissionByIdUrl(env, submissionId),
    { headers: buildSupabaseAdminHeaders(env) },
    "Supabase festival create submission request failed",
  );
}

export async function reserveNextFestivalId(env) {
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

export async function updateFestivalEditSubmissionReview(
  env,
  submissionId,
  patch,
  expectedStatus = "",
) {
  const url = buildSupabaseTableUrl(env, "festival_edit_submissions");
  url.searchParams.set(
    "select",
    "id,festival_id,submitted_by,status,proposed_changes,schedule_proposal,asset_uploads,submission_notes,review_notes,reviewed_by,reviewed_at,created_at,updated_at",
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

export async function updateFestivalCreateSubmissionReview(
  env,
  submissionId,
  patch,
  expectedStatus = "",
) {
  const url = buildSupabaseTableUrl(env, "festival_create_submissions");
  url.searchParams.set(
    "select",
    "id,submitted_by,status,proposed_festival,schedule_proposal,asset_uploads,submission_notes,review_notes,reviewed_by,reviewed_at,created_festival_id,created_at,updated_at",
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

export async function updateSubmissionAssetUploads(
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

export async function approveFestivalEditSubmission(
  env,
  submissionId,
  reviewerId,
  reviewNotes = null,
  assetKeys = {},
) {
  return fetchSupabaseSingle(
    buildSupabaseRpcUrl(env, "approve_festival_edit_with_schedule"),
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

export async function approveFestivalCreateSubmission(
  env,
  submissionId,
  reviewerId,
  reviewNotes = null,
  targetFestivalId = null,
  assetKeys = {},
) {
  return fetchSupabaseSingle(
    buildSupabaseRpcUrl(env, "approve_festival_create_with_schedule"),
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

export function mapReviewWorkflowErrorResponse(error, corsHeaders) {
  const message = String(error?.message ?? "").trim();
  if (!message) return null;

  const mappings = [
    { token: "invalid_schedule_target", status: 400, error: "invalid_schedule_target" },
    { token: "stale_schedule_version", status: 409, error: "stale_schedule_version",
      message: "The published schedule changed. Reject this submission and request a fresh proposal." },
    { token: "duplicate_schedule_submission", status: 409, error: "duplicate_schedule_submission" },
    { token: "duplicate_season", status: 409, error: "duplicate_season" },
    { token: "existing_dates_must_be_retained", status: 409, error: "existing_dates_must_be_retained" },
    { token: "schedule_api_required", status: 409, error: "schedule_api_required",
      message: "This festival uses reviewed seasons. Submit date and time changes through the schedule API with an explicit season ID." },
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

export const submissionService = {
  approveFestivalCreateSubmission,
  approveFestivalEditSubmission,
  fetchAdminFestivalCreateSubmissions,
  fetchAdminFestivalEditSubmissions,
  fetchFestivalCreateSubmissionById,
  fetchFestivalEditSubmissionById,
  fetchUserFestivalCreateSubmissions,
  fetchUserFestivalEditSubmissions,
  mapReviewWorkflowErrorResponse,
  reserveNextFestivalId,
  updateFestivalCreateSubmissionReview,
  updateFestivalEditSubmissionReview,
  updateSubmissionAssetUploads,
};
