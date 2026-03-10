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

async function requestAuthenticatedJson(options) {
  const {
    getAccessToken,
    missingTokenMessage,
    url,
    method = "GET",
    body = undefined,
    errorMessage,
  } = options;

  const accessToken = await getAccessToken();
  if (!accessToken) {
    throw new Error(missingTokenMessage);
  }

  const headers = {
    Authorization: `Bearer ${accessToken}`,
  };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json; charset=utf-8";
  }

  const response = await fetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const { parsed } = await parseJsonResponse(response);

  if (!response.ok) {
    throw new Error(
      String(parsed?.message ?? parsed?.error ?? `${errorMessage} ${response.status}.`),
    );
  }

  return parsed;
}

function buildStatusQuery(status = "") {
  const query = new URLSearchParams({ limit: "50" });
  if (status) {
    query.set("status", status);
  }
  return query.toString();
}

async function fetchAdminFestivalEdits(getAccessToken) {
  const parsed = await requestAuthenticatedJson({
    getAccessToken,
    missingTokenMessage: "Sign in again before reviewing edit submissions.",
    url: "/api/admin/festival-edits?status=pending",
    errorMessage: "Review request failed with status",
  });

  return Array.isArray(parsed) ? parsed : [];
}

async function fetchAdminFestivalCreates(getAccessToken) {
  const parsed = await requestAuthenticatedJson({
    getAccessToken,
    missingTokenMessage: "Sign in again before reviewing create submissions.",
    url: "/api/admin/festival-creates?status=pending",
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

async function submitFestivalEdit(getAccessToken, payload) {
  return requestAuthenticatedJson({
    getAccessToken,
    missingTokenMessage: "Sign in again before submitting an edit suggestion.",
    url: "/api/festival-edits",
    method: "POST",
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

export {
  fetchAdminFestivalCreates,
  fetchAdminFestivalEdits,
  fetchUserFestivalCreates,
  fetchUserFestivalEdits,
  submitFestivalCreate,
  submitFestivalCreateReview,
  submitFestivalEdit,
  submitFestivalEditReview,
};
