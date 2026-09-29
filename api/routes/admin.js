import { jsonResponse, readJsonBody } from "../lib/http.js";
import {
  normalizeSubmissionId,
  sanitizeReviewNotes,
} from "../lib/festival-submissions.js";

function normalizeReviewerListStatus(requestedStatus, defaultStatus = "pending") {
  const allowedStatuses = new Set(["pending", "approved", "rejected", "withdrawn"]);
  return requestedStatus === "all"
    ? ""
    : allowedStatuses.has(requestedStatus)
      ? requestedStatus
      : defaultStatus;
}

export function createAdminRouteHandlers(deps) {
  const {
    authService,
    festivalFeedCacheService,
    submissionAssetService,
    submissionService,
  } = deps;

  async function handleAdminFestivalEditsListRequest(request, env, corsHeaders) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method !== "GET") {
      return jsonResponse(405, { error: "method_not_allowed" }, corsHeaders);
    }

    try {
      const reviewer = await authService.requireReviewer(request, env, corsHeaders);
      if (reviewer.errorResponse) return reviewer.errorResponse;

      const url = new URL(request.url);
      const requestedStatus = String(url.searchParams.get("status") ?? "pending")
        .trim()
        .toLowerCase();
      const status = normalizeReviewerListStatus(requestedStatus);
      const rawLimit = Number(url.searchParams.get("limit") ?? "50");
      const limit = Number.isFinite(rawLimit)
        ? Math.max(1, Math.min(100, Math.floor(rawLimit)))
        : 50;

      const offset = Number(url.searchParams.get("offset") ?? "0");
      if (!Number.isSafeInteger(offset) || offset < 0) {
        return jsonResponse(400, { error: "invalid_pagination" }, corsHeaders);
      }

      const submissions = await submissionService.fetchAdminFestivalEditSubmissions(
        env,
        status,
        limit,
        offset,
      );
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
      const reviewer = await authService.requireReviewer(request, env, corsHeaders);
      if (reviewer.errorResponse) return reviewer.errorResponse;

      const url = new URL(request.url);
      const requestedStatus = String(url.searchParams.get("status") ?? "pending")
        .trim()
        .toLowerCase();
      const status = normalizeReviewerListStatus(requestedStatus);
      const rawLimit = Number(url.searchParams.get("limit") ?? "50");
      const limit = Number.isFinite(rawLimit)
        ? Math.max(1, Math.min(100, Math.floor(rawLimit)))
        : 50;

      const offset = Number(url.searchParams.get("offset") ?? "0");
      if (!Number.isSafeInteger(offset) || offset < 0) {
        return jsonResponse(400, { error: "invalid_pagination" }, corsHeaders);
      }

      const submissions = await submissionService.fetchAdminFestivalCreateSubmissions(
        env,
        status,
        limit,
        offset,
      );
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
      const reviewer = await authService.requireReviewer(request, env, corsHeaders);
      if (reviewer.errorResponse) return reviewer.errorResponse;

      const submission = await submissionService.fetchFestivalEditSubmissionById(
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
        const rejectedSubmission = await submissionService.updateFestivalEditSubmissionReview(
          env,
          normalizedSubmissionId,
          {
            asset_uploads: submissionAssetService.buildSubmissionAssetStatusPatch(
              submission,
              "rejected",
            ),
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

      const promotionResult = await submissionAssetService.promoteSubmissionAssetsForApproval(
        env,
        "edit",
        normalizedSubmissionId,
        submission.festival_id,
        submission,
      );
      promotedAssets = promotionResult.promotedAssets;
      const assetKeyPatch = promotionResult.assetKeyPatch;

      const approvalResult = await submissionService.approveFestivalEditSubmission(
        env,
        normalizedSubmissionId,
        reviewer.user.id,
        reviewNotes,
        assetKeyPatch,
      );
      const approvedSubmission = approvalResult?.submission ?? approvalResult ?? null;

      await submissionAssetService.finalizePromotedSubmissionAssets(
        env,
        "edit",
        submission,
        promotedAssets,
        submission.festival_id,
      ).catch((error) => {
        console.error("Failed to finalize promoted edit submission assets.", error);
      });

      ctx.waitUntil(festivalFeedCacheService.invalidateFestivalFeedCache(request, env));
      return jsonResponse(
        200,
        { decision: "approved", submission: approvedSubmission },
        corsHeaders,
      );
    } catch (error) {
      await submissionAssetService.rollbackPromotedSubmissionAssets(env, promotedAssets);
      const mappedErrorResponse = submissionService.mapReviewWorkflowErrorResponse(
        error,
        corsHeaders,
      );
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
      const reviewer = await authService.requireReviewer(request, env, corsHeaders);
      if (reviewer.errorResponse) return reviewer.errorResponse;

      const submission = await submissionService.fetchFestivalCreateSubmissionById(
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
        const rejectedSubmission = await submissionService.updateFestivalCreateSubmissionReview(
          env,
          normalizedSubmissionId,
          {
            asset_uploads: submissionAssetService.buildSubmissionAssetStatusPatch(
              submission,
              "rejected",
            ),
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

      const reservedFestivalId = submissionAssetService.hasUploadedSubmissionAssets(
        submission,
      )
        ? await submissionService.reserveNextFestivalId(env)
        : null;
      const promotionResult = await submissionAssetService.promoteSubmissionAssetsForApproval(
        env,
        "create",
        normalizedSubmissionId,
        reservedFestivalId,
        submission,
      );
      promotedAssets = promotionResult.promotedAssets;
      const assetKeyPatch = promotionResult.assetKeyPatch;

      const approvalResult = await submissionService.approveFestivalCreateSubmission(
        env,
        normalizedSubmissionId,
        reviewer.user.id,
        reviewNotes,
        reservedFestivalId,
        assetKeyPatch,
      );
      const approvedSubmission = approvalResult?.submission ?? approvalResult ?? null;
      const createdFestival = approvalResult?.festival ?? null;

      await submissionAssetService.finalizePromotedSubmissionAssets(
        env,
        "create",
        submission,
        promotedAssets,
        createdFestival?.id ?? reservedFestivalId,
      ).catch((error) => {
        console.error("Failed to finalize promoted create submission assets.", error);
      });

      ctx.waitUntil(festivalFeedCacheService.invalidateFestivalFeedCache(request, env));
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
      await submissionAssetService.rollbackPromotedSubmissionAssets(env, promotedAssets);
      const mappedErrorResponse = submissionService.mapReviewWorkflowErrorResponse(
        error,
        corsHeaders,
      );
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

  return {
    handleAdminFestivalEditsListRequest,
    handleAdminFestivalCreatesListRequest,
    handleAdminFestivalEditReviewRequest,
    handleAdminFestivalCreateReviewRequest,
  };
}
