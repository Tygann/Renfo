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

async function fetchAllAdminSubmissions(getAccessToken, type, status) {
  const items = new Map();
  const limit = 100;
  for (let offset = 0; ; offset += limit) {
    const query = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (status) query.set("status", status);
    const page = await requestAuthenticatedJson({
      getAccessToken,
      missingTokenMessage: "Sign in again before reviewing submissions.",
      url: `/api/admin/festival-${type}?${query}`,
      errorMessage: "Review request failed with status",
    });
    if (!Array.isArray(page)) throw new Error("Invalid review queue response.");
    for (const item of page) items.set(item.id, item);
    if (page.length < limit) return [...items.values()];
  }
}

async function fetchAdminFestivalEdits(getAccessToken, status = "pending") {
  return fetchAllAdminSubmissions(getAccessToken, "edits", status);
}

async function fetchAdminFestivalCreates(getAccessToken, status = "pending") {
  return fetchAllAdminSubmissions(getAccessToken, "creates", status);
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

async function fetchUserSubmissions(getAccessToken, type, status) {
  const items = new Map();
  for (let offset = 0; ; offset += 100) {
    const query = new URLSearchParams({ limit: "100", offset: String(offset) });
    if (status) query.set("status", status);
    const page = await requestAuthenticatedJson({
      getAccessToken,
      missingTokenMessage: "Sign in again before viewing your submissions.",
      url: "/api/festival-" + type + "?" + query,
      errorMessage: "Submission request failed with status",
    });
    if (!Array.isArray(page)) throw new Error("Invalid submissions response.");
    for (const item of page) items.set(item.id, item);
    if (page.length < 100) return [...items.values()];
  }
}
async function fetchUserFestivalEdits(getAccessToken, status = "") {
  return fetchUserSubmissions(getAccessToken, "edits", status);
}
async function fetchUserFestivalCreates(getAccessToken, status = "") {
  return fetchUserSubmissions(getAccessToken, "creates", status);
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
