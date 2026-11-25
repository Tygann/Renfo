import { getBearerToken, jsonResponse, readJsonBody } from "../lib/http.js";
import { normalizeNewFestivalSchedule, normalizeScheduleProposal, ScheduleError } from "../lib/festival-schedules.js";
import {
  normalizeFestivalId,
  normalizeSubmissionId,
  sanitizeProposedChanges,
  sanitizeProposedFestivalForCreate,
  sanitizeSubmissionNotes,
} from "../lib/festival-submissions.js";
import {
  formatSubmissionAssetForResponse,
  normalizeSubmissionAssetType,
} from "../lib/submission-assets.js";
import {
  buildSupabaseFestivalCreateSubmissionUrl,
  buildSupabaseFestivalCreateSubmissionByIdUrl,
  buildSupabaseFestivalEditSubmissionUrl,
  buildSupabaseUserAuthHeaders,
  getSupabasePublicApiKey,
} from "../lib/supabase.js";

const stableJson = (value) => JSON.stringify(value, (_key, item) =>
  item && typeof item === "object" && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
    : item);

export function createSubmissionRouteHandlers(deps) {
  const {
    authService,
    submissionAssetService,
    submissionService,
  } = deps;

  async function findIdempotentCreate(env, accessToken, key, userId, proposedFestival, submissionNotes, scheduleProposal) {
    const url = new URL(buildSupabaseFestivalCreateSubmissionByIdUrl(env, key));
    url.searchParams.set("submitted_by", `eq.${userId}`);
    const response = await fetch(url, {
      headers: buildSupabaseUserAuthHeaders(getSupabasePublicApiKey(env), accessToken),
    });
    if (!response.ok) throw new Error("Festival create retry lookup failed.");
    const rows = await response.json();
    const prior = Array.isArray(rows) ? rows[0] : null;
    if (!prior) return null;
    return prior.submitted_by === userId && prior.submission_notes === submissionNotes &&
      stableJson(prior.proposed_festival) === stableJson(proposedFestival) &&
      stableJson(prior.schedule_proposal ?? null) === stableJson(scheduleProposal) ? prior : false;
  }

  async function findIdempotentEdit(env, accessToken, key, userId, festivalId, proposedChanges, submissionNotes, scheduleProposal) {
    const url = new URL(buildSupabaseFestivalEditSubmissionUrl(env));
    url.searchParams.set("id", `eq.${key}`);
    url.searchParams.set("submitted_by", `eq.${userId}`);
    const response = await fetch(url, { headers: buildSupabaseUserAuthHeaders(getSupabasePublicApiKey(env), accessToken) });
    if (!response.ok) throw new Error("Festival edit retry lookup failed.");
    const rows = await response.json();
    const prior = Array.isArray(rows) ? rows[0] : null;
    if (!prior) return null;
    const changes = prior.proposed_changes ?? {};
    const sameChanges = Object.keys(changes).length === Object.keys(proposedChanges).length &&
      Object.entries(proposedChanges).every(([field, value]) => Object.hasOwn(changes, field) && changes[field] === value);
    return prior.festival_id === festivalId && prior.submitted_by === userId &&
      prior.submission_notes === submissionNotes && sameChanges &&
      stableJson(prior.schedule_proposal ?? null) === stableJson(scheduleProposal ?? null) ? prior : false;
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

    let scheduleProposal = null;
    if (body.scheduleProposal != null) {
      try {
        scheduleProposal = normalizeScheduleProposal(body.scheduleProposal);
      } catch (error) {
        if (error instanceof ScheduleError) return jsonResponse(error.status, { error: error.code }, corsHeaders);
        throw error;
      }
      if (scheduleProposal.festivalId !== festivalId)
        return jsonResponse(400, { error: "invalid_schedule_target" }, corsHeaders);
      if (["dateBegin", "dateEnd", "timeBegin", "timeEnd"].some((field) => Object.hasOwn(body.proposedChanges ?? {}, field)))
        return jsonResponse(400, { error: "schedule_fields_require_schedule_proposal" }, corsHeaders);
    }
    const hasAssetUploads = body.hasAssetUploads === true;
    const { value: proposedChanges, error: proposedChangesError } =
      sanitizeProposedChanges(body.proposedChanges, { allowEmpty: hasAssetUploads || Boolean(scheduleProposal) });
    if (proposedChangesError) {
      return jsonResponse(
        400,
        { error: "invalid_proposed_changes", message: proposedChangesError },
        corsHeaders,
      );
    }

    const submissionNotes = sanitizeSubmissionNotes(body.submissionNotes);
    const rawKey = request.headers.get("Idempotency-Key");
    const key = rawKey == null ? null : normalizeSubmissionId(rawKey);
    if (rawKey != null && !key) return jsonResponse(400, { error: "invalid_idempotency_key" }, corsHeaders);

    try {
      const user = await authService.getAuthenticatedSupabaseUser(env, accessToken);
      if (!user?.id) {
        return jsonResponse(401, { error: "invalid_auth_token" }, corsHeaders);
      }

      if (key) {
        const prior = await findIdempotentEdit(env, accessToken, key, user.id, festivalId, proposedChanges, submissionNotes, scheduleProposal);
        if (prior === false) return jsonResponse(409, { error: "idempotency_conflict" }, corsHeaders);
        if (prior) return jsonResponse(200, prior, corsHeaders);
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
          ...(key ? { id: key } : {}),
          festival_id: festivalId,
          submitted_by: user.id,
          proposed_changes: proposedChanges,
          schedule_proposal: scheduleProposal,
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
        if (response.status === 409 && key) {
          const prior = await findIdempotentEdit(env, accessToken, key, user.id, festivalId, proposedChanges, submissionNotes, scheduleProposal);
          if (prior === false) return jsonResponse(409, { error: "idempotency_conflict" }, corsHeaders);
          if (prior) return jsonResponse(200, prior, corsHeaders);
        }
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

    let scheduleProposal = null;
    if (body.scheduleProposal != null) {
      try {
        if (["dateBegin", "dateEnd", "timeBegin", "timeEnd"].some(field => Object.hasOwn(proposedFestival, field)))
          throw new ScheduleError("invalid_schedule_target");
        scheduleProposal = normalizeNewFestivalSchedule(body.scheduleProposal);
      } catch (error) {
        if (!(error instanceof ScheduleError)) throw error;
        return jsonResponse(400, { error: error.message }, corsHeaders);
      }
    }
    const submissionNotes = sanitizeSubmissionNotes(body.submissionNotes);
    const rawKey = request.headers.get("Idempotency-Key");
    const key = rawKey == null ? null : normalizeSubmissionId(rawKey);
    if (rawKey != null && !key) return jsonResponse(400, { error: "invalid_idempotency_key" }, corsHeaders);

    try {
      const user = await authService.getAuthenticatedSupabaseUser(env, accessToken);
      if (!user?.id) {
        return jsonResponse(401, { error: "invalid_auth_token" }, corsHeaders);
      }

      if (key) {
        const prior = await findIdempotentCreate(env, accessToken, key, user.id, proposedFestival, submissionNotes, scheduleProposal);
        if (prior === false) return jsonResponse(409, { error: "idempotency_conflict" }, corsHeaders);
        if (prior) return jsonResponse(200, prior, corsHeaders);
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
          ...(key ? { id: key } : {}),
          submitted_by: user.id,
          proposed_festival: proposedFestival,
          ...(scheduleProposal ? { schedule_proposal: scheduleProposal } : {}),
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
        if (response.status === 409 && key) {
          const prior = await findIdempotentCreate(env, accessToken, key, user.id, proposedFestival, submissionNotes, scheduleProposal);
          if (prior === false) return jsonResponse(409, { error: "idempotency_conflict" }, corsHeaders);
          if (prior) return jsonResponse(200, prior, corsHeaders);
        }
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

    if (!submissionAssetService.getSubmissionAssetsPrivateBucket(env)) {
      return submissionAssetService.createBucketConfigErrorResponse(corsHeaders);
    }

    const normalizedSubmissionId = normalizeSubmissionId(submissionId);
    if (!normalizedSubmissionId) {
      return jsonResponse(400, { error: "invalid_submission_id" }, corsHeaders);
    }

    let uploadedPrivateObjectKey = "";
    let assetRecordPersisted = false;

    try {
      const auth = await authService.requireAuthenticatedUser(request, env, corsHeaders);
      if (auth.errorResponse) return auth.errorResponse;

      const submission = await submissionAssetService.fetchSubmissionRecordForUpload(
        env,
        submissionType,
        normalizedSubmissionId,
      );
      if (!submission) {
        return jsonResponse(404, { error: "submission_not_found" }, corsHeaders);
      }

      if (submissionAssetService.getPendingSubmissionOwnerId(submission) !== auth.user.id) {
        return jsonResponse(403, { error: "submission_asset_forbidden" }, corsHeaders);
      }

      if (!submissionAssetService.isPendingSubmission(submission)) {
        return jsonResponse(409, { error: "submission_not_pending" }, corsHeaders);
      }

      const uploaded = await submissionAssetService.readUploadedSubmissionAsset(request);
      if (uploaded.error) {
        return jsonResponse(
          400,
          { error: "invalid_submission_asset", message: uploaded.error },
          corsHeaders,
        );
      }

      const existingAsset = submissionAssetService.getSubmissionAssetUpload(
        submission,
        uploaded.value.assetType,
      );
      if (existingAsset?.privateObjectKey && existingAsset.contentHash === uploaded.value.contentHash &&
          existingAsset.contentType === uploaded.value.contentType && existingAsset.originalFilename === uploaded.value.originalFilename) {
        return jsonResponse(200, formatSubmissionAssetForResponse(existingAsset, submissionType, normalizedSubmissionId), corsHeaders);
      }

      const privateObjectKey = await submissionAssetService.uploadSubmissionAssetToPrivateBucket(
        env,
        submissionType,
        normalizedSubmissionId,
        uploaded.value,
      );
      uploadedPrivateObjectKey = privateObjectKey;

      const assetRecord = submissionAssetService.buildSubmissionAssetUploadRecord(
        existingAsset,
        uploaded.value,
        privateObjectKey,
      );
      const nextAssetUploads = submissionAssetService.buildSubmissionAssetUploadsPatch(
        submission,
        uploaded.value.assetType,
        assetRecord,
      );

      const updatedSubmission = await submissionService.updateSubmissionAssetUploads(
        env,
        submissionType,
        normalizedSubmissionId,
        nextAssetUploads,
        "pending",
      );
      if (!updatedSubmission) {
        if (uploadedPrivateObjectKey) {
          submissionAssetService
            .getSubmissionAssetsPrivateBucket(env)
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
        submissionAssetService
          .getSubmissionAssetsPrivateBucket(env)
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
        submissionAssetService.getSubmissionAssetsPrivateBucket(env)
      ) {
        submissionAssetService
          .getSubmissionAssetsPrivateBucket(env)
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
        return submissionAssetService.createBucketConfigErrorResponse(corsHeaders);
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
      const auth = await authService.requireAuthenticatedUser(request, env, corsHeaders);
      if (auth.errorResponse) return auth.errorResponse;

      const normalizedSubmissionId = normalizeSubmissionId(submissionId);
      const normalizedAssetType = normalizeSubmissionAssetType(assetType);
      if (!normalizedSubmissionId || !normalizedAssetType) {
        return jsonResponse(400, { error: "invalid_submission_asset_path" }, corsHeaders);
      }

      const submission = await submissionAssetService.fetchSubmissionRecordForUpload(
        env,
        submissionType,
        normalizedSubmissionId,
      );
      if (!submission) {
        return jsonResponse(404, { error: "submission_not_found" }, corsHeaders);
      }

      const asset = submissionAssetService.getSubmissionAssetUpload(
        submission,
        normalizedAssetType,
      );
      if (!asset) {
        return jsonResponse(404, { error: "submission_asset_not_found" }, corsHeaders);
      }

      const authorized = await submissionAssetService.authorizeSubmissionAssetViewer(
        env,
        submission,
        auth.user.id,
      );
      if (!authorized) {
        return jsonResponse(403, { error: "submission_asset_forbidden" }, corsHeaders);
      }

      const isPromoted = String(asset.status ?? "").toLowerCase() === "promoted";
      const bucket = isPromoted
        ? submissionAssetService.getFestivalAssetsPublicBucket(env)
        : submissionAssetService.getSubmissionAssetsPrivateBucket(env);
      const objectKey = isPromoted ? asset.publishedObjectKey : asset.privateObjectKey;
      if (!bucket || !objectKey) {
        return submissionAssetService.createBucketConfigErrorResponse(corsHeaders);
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
          "Cache-Control": submissionAssetService.privateSubmissionAssetCacheControl,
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
      const user = await authService.getAuthenticatedSupabaseUser(env, accessToken);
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
      const rawFestivalId = url.searchParams.get("festivalId");
      const festivalId = rawFestivalId == null ? null : normalizeFestivalId(rawFestivalId);
      const rawOffset = Number(url.searchParams.get("offset") ?? "0");
      if ((rawFestivalId != null && !festivalId) || !Number.isSafeInteger(rawOffset) || rawOffset < 0) {
        return jsonResponse(400, { error: "invalid_pagination" }, corsHeaders);
      }

      const submissions = await submissionService.fetchUserFestivalEditSubmissions(
        env,
        accessToken,
        user.id,
        status,
        limit,
        festivalId,
        rawOffset,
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
      const user = await authService.getAuthenticatedSupabaseUser(env, accessToken);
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

      const offset = Number(url.searchParams.get("offset") ?? "0");
      if (!Number.isSafeInteger(offset) || offset < 0) return jsonResponse(400, { error: "invalid_pagination" }, corsHeaders);
      const submissions = await submissionService.fetchUserFestivalCreateSubmissions(
        env,
        accessToken,
        user.id,
        status,
        limit,
        offset,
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

  return {
    handleFestivalEditSubmissionRequest,
    handleFestivalCreateSubmissionRequest,
    handleSubmissionAssetUploadRequest,
    handleSubmissionAssetContentRequest,
    handleUserFestivalEditsListRequest,
    handleUserFestivalCreatesListRequest,
  };
}
