// @ts-check

import { normalizeEditTextareaValue } from "./editing.js";

async function parseJsonResponse(response) {
  const responseText = await response.text();
  let parsed = null;
  try {
    parsed = responseText ? JSON.parse(responseText) : null;
  } catch (_) {}

  return { parsed, responseText };
}

async function requestAuthenticated(options) {
  const {
    getAccessToken,
    missingTokenMessage,
    url,
    method = "GET",
    body = undefined,
    errorMessage,
    responseType = "json",
    headers: extraHeaders = {},
  } = options;

  const accessToken = await getAccessToken();
  if (!accessToken) {
    throw new Error(missingTokenMessage);
  }

  const headers = {
    ...extraHeaders,
    Authorization: `Bearer ${accessToken}`,
  };
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  if (body !== undefined && !isFormData) {
    headers["Content-Type"] = "application/json; charset=utf-8";
  }

  const response = await fetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
  });

  if (!response.ok) {
    const { parsed } = await parseJsonResponse(response);
    const error = new Error(
      String(parsed?.message ?? parsed?.error ?? `${errorMessage} ${response.status}.`),
    );
    error.status = response.status;
    throw error;
  }

  if (responseType === "blob") {
    return response.blob();
  }

  const { parsed } = await parseJsonResponse(response);
  return parsed;
}

async function requestAuthenticatedJson(options) {
  return requestAuthenticated({
    ...options,
    responseType: "json",
  });
}

function buildStatusQuery(status = "") {
  const query = new URLSearchParams({ limit: "50" });
  if (status) {
    query.set("status", status);
  }
  return query.toString();
}

async function fetchAdminFestivalEdits(getAccessToken, status = "pending") {
  const parsed = await requestAuthenticatedJson({
    getAccessToken,
    missingTokenMessage: "Sign in again before reviewing edit submissions.",
    url: `/api/admin/festival-edits?${buildStatusQuery(status)}`,
    errorMessage: "Review request failed with status",
  });

  return Array.isArray(parsed) ? parsed : [];
}

async function fetchAdminFestivalCreates(getAccessToken, status = "pending") {
  const parsed = await requestAuthenticatedJson({
    getAccessToken,
    missingTokenMessage: "Sign in again before reviewing create submissions.",
    url: `/api/admin/festival-creates?${buildStatusQuery(status)}`,
    errorMessage: "Review request failed with status",
  });

  return Array.isArray(parsed) ? parsed : [];
}

async function fetchUserFestivalEdits(getAccessToken, status = "") {
  const parsed = await requestAuthenticatedJson({
    getAccessToken,
    missingTokenMessage: "Sign in again before viewing your submissions.",
    url: `/api/festival-edits?${buildStatusQuery(status)}`,
    errorMessage: "Submission request failed with status",
  });

  return Array.isArray(parsed) ? parsed : [];
}

async function fetchUserFestivalCreates(getAccessToken, status = "") {
  const parsed = await requestAuthenticatedJson({
    getAccessToken,
    missingTokenMessage: "Sign in again before viewing your submissions.",
    url: `/api/festival-creates?${buildStatusQuery(status)}`,
    errorMessage: "Submission request failed with status",
  });

  return Array.isArray(parsed) ? parsed : [];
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

async function submitFestivalEdit(getAccessToken, payload, key = null) {
  return requestAuthenticatedJson({
    getAccessToken,
    missingTokenMessage: "Sign in again before submitting an edit suggestion.",
    url: "/api/festival-edits",
    method: "POST",
    headers: key ? { "Idempotency-Key": key } : {},
    body: payload,
    errorMessage: "Festival edit submission failed with status",
  });
}

async function submitFestivalCreate(getAccessToken, payload) {
  return requestAuthenticatedJson({
    getAccessToken,
    missingTokenMessage: "Sign in again before submitting a new festival.",
    url: "/api/festival-creates",
    method: "POST",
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
