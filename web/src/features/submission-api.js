// @ts-check

import { normalizeEditTextareaValue } from "./editing.js";

import {
  requestAuthenticated,
  requestAuthenticatedJson,
} from "../lib/authenticated-request.js";

async function fetchAllSubmissions(getAccessToken, type, status, admin = false) {
  const items = new Map();
  const limit = 100;
  for (let offset = 0; ; offset += limit) {
    const query = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (status) query.set("status", status);
    const page = await requestAuthenticatedJson({
      getAccessToken,
      missingTokenMessage: admin
        ? "Sign in again before reviewing submissions."
        : "Sign in again before viewing your submissions.",
      url: "/api/" + (admin ? "admin/" : "") + "festival-" + type + "?" + query,
      errorMessage: admin
        ? "Review request failed with status"
        : "Submission request failed with status",
    });
    if (!Array.isArray(page)) throw new Error("Invalid submissions response.");
    const previousSize = items.size;
    for (const item of page) {
      if (
        !item ||
        (!(typeof item.id === "string" && item.id.trim()) &&
          !(typeof item.id === "number" && Number.isFinite(item.id)))
      )
        throw new Error("Invalid submission identifier.");
      items.set(item.id, item);
    }
    if (page.length && items.size === previousSize)
      throw new Error(
        "Submission pagination stopped making progress. Try Refresh again.",
      );
    if (page.length < limit) return [...items.values()];
  }
}

async function fetchAdminFestivalEdits(getAccessToken, status = "pending") {
  return fetchAllSubmissions(getAccessToken, "edits", status, true);
}

async function fetchAdminFestivalCreates(getAccessToken, status = "pending") {
  return fetchAllSubmissions(getAccessToken, "creates", status, true);
}

export function approveReviewBatch(getAccessToken, items) {
  return requestAuthenticatedJson({
    getAccessToken,
    missingTokenMessage: "Sign in again before reviewing submissions.",
    url: "/api/admin/submissions/approve-batch",
    method: "POST",
    body: { items },
    errorMessage: "Bulk approval failed with status",
  });
}

export function fetchFestivalMonitorProgress(getAccessToken) {
  return requestAuthenticatedJson({
    getAccessToken,
    missingTokenMessage: "Sign in again to view monitor progress.",
    url: "/api/admin/monitoring/progress",
    errorMessage: "Monitor progress request failed with status",
  });
}

export function fetchFestivalMonitorHistory(getAccessToken, offset = 0, id = "") {
  const query = new URLSearchParams({ mode: "history", offset });
  if (id) query.set("run", id);
  return requestAuthenticatedJson({
    getAccessToken,
    missingTokenMessage: "Sign in again to view festival checks.",
    url: `/api/admin/monitoring/run?${query}`,
    errorMessage: "Festival check history request failed with status",
  });
}

export function requestRoutineFestivalMonitor(getAccessToken, id) {
  return requestAuthenticatedJson({
    getAccessToken,
    missingTokenMessage: "Sign in again to run Festival Monitor.",
    url: "/api/admin/monitoring/run?mode=routine",
    ...(id ? { method: "POST", body: { id } } : {}),
    errorMessage: "Routine monitor request failed with status",
  });
}

export function fetchFestivalDiscoveryRuns(getAccessToken) {
  return requestAuthenticatedJson({
    getAccessToken,
    missingTokenMessage: "Sign in again to view discovery runs.",
    url: "/api/admin/monitoring/run?mode=discovery",
    errorMessage: "Discovery history request failed with status",
  });
}

export function fetchFestivalMonitorAudits(getAccessToken, runId = "") {
  return requestAuthenticatedJson({
    getAccessToken,
    missingTokenMessage: "Sign in again to view catalog audits.",
    url:
      "/api/admin/monitoring/audits" + (runId ? `?run=${encodeURIComponent(runId)}` : ""),
    errorMessage: "Catalog audit request failed with status",
  });
}

export function requestFestivalMonitorSchedule(getAccessToken, enabled) {
  return requestAuthenticatedJson({
    getAccessToken,
    missingTokenMessage: "Sign in again to manage scheduled updates.",
    url: "/api/admin/monitoring/schedule",
    ...(enabled === undefined ? {} : { method: "POST", body: { enabled } }),
    errorMessage: "Schedule request failed with status",
  });
}

export function runFestivalMonitorCheck(getAccessToken, discovery = false, batchId = "") {
  return requestAuthenticatedJson({
    getAccessToken,
    missingTokenMessage: "Sign in again to run a source check.",
    url: discovery
      ? "/api/admin/monitoring/run?mode=discovery"
      : batchId
        ? `/api/admin/monitoring/run?batch=${encodeURIComponent(batchId)}`
        : "/api/admin/monitoring/run",
    method: "POST",
    body: {},
    errorMessage: "Source check failed with status",
  });
}

async function fetchUserFestivalEdits(getAccessToken, status = "") {
  return fetchAllSubmissions(getAccessToken, "edits", status);
}
async function fetchUserFestivalCreates(getAccessToken, status = "") {
  return fetchAllSubmissions(getAccessToken, "creates", status);
}

function buildReviewRequestBody(reviewNotes = "") {
  return {
    reviewNotes: normalizeEditTextareaValue(reviewNotes),
  };
}

async function submitFestivalEditReview(
  getAccessToken,
  submissionId,
  decision,
  reviewNotes = "",
) {
  return requestAuthenticatedJson({
    getAccessToken,
    missingTokenMessage: "Sign in again before reviewing edit submissions.",
    url: `/api/admin/festival-edits/${encodeURIComponent(submissionId)}/${encodeURIComponent(decision)}`,
    method: "POST",
    body: buildReviewRequestBody(reviewNotes),
    errorMessage: "Review action failed with status",
  });
}

async function submitFestivalCreateReview(
  getAccessToken,
  submissionId,
  decision,
  reviewNotes = "",
) {
  return requestAuthenticatedJson({
    getAccessToken,
    missingTokenMessage: "Sign in again before reviewing create submissions.",
    url: `/api/admin/festival-creates/${encodeURIComponent(submissionId)}/${encodeURIComponent(decision)}`,
    method: "POST",
    body: buildReviewRequestBody(reviewNotes),
    errorMessage: "Review action failed with status",
  });
}

async function submitFestivalEdit(
  getAccessToken,
  payload,
  key = null,
  signal = undefined,
) {
  return requestAuthenticatedJson({
    getAccessToken,
    missingTokenMessage: "Sign in again before submitting an edit suggestion.",
    url: "/api/festival-edits",
    method: "POST",
    headers: key ? { "Idempotency-Key": key } : {},
    signal,
    body: payload,
    errorMessage: "Festival edit submission failed with status",
  });
}

async function submitFestivalCreate(
  getAccessToken,
  payload,
  key = null,
  signal = undefined,
) {
  return requestAuthenticatedJson({
    getAccessToken,
    missingTokenMessage: "Sign in again before submitting a new festival.",
    url: "/api/festival-creates",
    method: "POST",
    headers: key ? { "Idempotency-Key": key } : {},
    signal,
    body: payload,
    errorMessage: "Festival submission failed with status",
  });
}

function buildSubmissionAssetUploadUrl(submissionType, submissionId) {
  const pathPrefix = submissionType === "create" ? "festival-creates" : "festival-edits";
  return `/api/${pathPrefix}/${encodeURIComponent(submissionId)}/assets`;
}

async function uploadSubmissionAsset(
  getAccessToken,
  submissionType,
  submissionId,
  assetType,
  file,
  signal = undefined,
) {
  const formData = new FormData();
  formData.set("assetType", String(assetType ?? ""));
  formData.set("file", file);

  return requestAuthenticatedJson({
    getAccessToken,
    missingTokenMessage: "Sign in again before uploading festival assets.",
    url: buildSubmissionAssetUploadUrl(submissionType, submissionId),
    method: "POST",
    body: formData,
    signal,
    errorMessage: "Festival asset upload failed with status",
  });
}

async function fetchSubmissionAssetBlob(getAccessToken, previewPath) {
  return requestAuthenticated({
    getAccessToken,
    missingTokenMessage: "Sign in again before loading submission asset previews.",
    url: previewPath,
    method: "GET",
    errorMessage: "Submission asset preview failed with status",
    responseType: "blob",
  });
}

export {
  requestAuthenticatedJson,
  fetchSubmissionAssetBlob,
  fetchAdminFestivalCreates,
  fetchAdminFestivalEdits,
  fetchUserFestivalCreates,
  fetchUserFestivalEdits,
  submitFestivalCreate,
  submitFestivalCreateReview,
  submitFestivalEdit,
  submitFestivalEditReview,
  uploadSubmissionAsset,
};
