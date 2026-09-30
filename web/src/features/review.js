// @ts-check

import {
  SUBMISSION_MODES,
  getSubmissionFieldKeys,
} from "./festival-submission-schema.js";

const REVIEW_FIELD_ORDER = getSubmissionFieldKeys(SUBMISSION_MODES.review);

const HIDDEN_REVIEW_FIELDS = new Set(["status"]);

const REVIEW_FIELD_ORDER_INDEX = new Map(
  REVIEW_FIELD_ORDER.map((fieldName, index) => [fieldName, index]),
);

function formatReviewFieldLabel(fieldName) {
  const labels = {
    dateBegin: "Start Date",
    dateEnd: "End Date",
    timeBegin: "Start Time",
    timeEnd: "End Time",
    website: "Website",
    tickets: "Tickets",
    name: "Festival Name",
    abbreviation: "Abbreviation",
    latitude: "Latitude",
    longitude: "Longitude",
    email: "Email",
    phone: "Phone",
    lostAndFound: "Lost & Found",
    description: "Description",
    placeId: "Apple Place ID",
    discontinued: "Discontinued",
  };
  return labels[fieldName] ?? fieldName;
}

function formatReviewFieldValue(value) {
  if (value === null) return "Cleared";
  if (value === undefined || value === "") return "Not provided";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

function formatReviewTimestamp(value) {
  const parsed = new Date(String(value ?? ""));
  if (!Number.isFinite(parsed.getTime())) return "Unknown time";
  return parsed.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatSubmissionStatusLabel(status) {
  const normalized = String(status ?? "")
    .trim()
    .toLowerCase();
  if (!normalized) return "Unknown";
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

function normalizeSubmissionsFilter(value) {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  return normalized === "pending" ||
    normalized === "approved" ||
    normalized === "rejected"
    ? normalized
    : "all";
}

function getSubmissionFilterLabel(filterValue) {
  switch (normalizeSubmissionsFilter(filterValue)) {
    case "pending":
      return "pending";
    case "approved":
      return "approved";
    case "rejected":
      return "rejected";
    default:
      return "";
  }
}

function normalizeReviewFilter(value) {
  return ["all", "reviewed", "approved", "rejected"].includes(value) ? value : "pending";
}

function normalizeSubmissionCount(count) {
  const numericCount = Number(count);
  if (!Number.isFinite(numericCount)) return 0;
  return Math.max(0, Math.trunc(numericCount));
}

function formatSubmissionSummary(count, filterValue) {
  const normalizedCount = normalizeSubmissionCount(count);
  const filterLabel = getSubmissionFilterLabel(filterValue);
  return `${normalizedCount} ${filterLabel ? `${filterLabel} ` : ""}submission${normalizedCount === 1 ? "" : "s"}.`;
}

function formatSubmissionEmptyState(filterValue) {
  const filterLabel = getSubmissionFilterLabel(filterValue);
  return `No ${filterLabel ? `${filterLabel} ` : ""}submissions yet.`;
}

export function getReviewCounts(submissions) {
  return {
    pending: submissions.filter((item) => item.status === "pending").length,
    reviewed: getReviewedSubmissions(submissions).length,
    all: submissions.length,
  };
}

export function getReviewedSubmissions(submissions) {
  return submissions.filter(
    (item) => item.status === "approved" || item.status === "rejected",
  );
}

function formatReviewSummary(count, filterValue) {
  const normalizedCount = normalizeSubmissionCount(count);
  if (normalizeReviewFilter(filterValue) === "reviewed")
    return `${normalizedCount} reviewed submission${normalizedCount === 1 ? "" : "s"}.`;
  if (normalizeReviewFilter(filterValue) === "all") {
    return `${normalizedCount} review submission${normalizedCount === 1 ? "" : "s"}.`;
  }
  return `${normalizedCount} submission${normalizedCount === 1 ? "" : "s"} awaiting review.`;
}

function formatReviewEmptyState(filterValue) {
  if (["approved", "rejected"].includes(filterValue))
    return `No ${filterValue} submissions yet.`;
  if (normalizeReviewFilter(filterValue) === "reviewed")
    return "No reviewed submissions yet.";
  return normalizeReviewFilter(filterValue) === "all"
    ? "No review submissions yet."
    : "No submissions are awaiting review.";
}

function getOrderedReviewEntries(proposedChanges) {
  return Object.entries(proposedChanges ?? {})
    .filter(([fieldName]) => !HIDDEN_REVIEW_FIELDS.has(fieldName))
    .sort(([fieldA], [fieldB]) => {
      const indexA = REVIEW_FIELD_ORDER_INDEX.get(fieldA);
      const indexB = REVIEW_FIELD_ORDER_INDEX.get(fieldB);

      if (indexA != null && indexB != null) return indexA - indexB;
      if (indexA != null) return -1;
      if (indexB != null) return 1;

      return fieldA.localeCompare(fieldB);
    });
}

export {
  formatReviewFieldLabel,
  formatReviewFieldValue,
  formatReviewTimestamp,
  formatReviewEmptyState,
  formatReviewSummary,
  formatSubmissionEmptyState,
  formatSubmissionSummary,
  formatSubmissionStatusLabel,
  getSubmissionFilterLabel,
  normalizeSubmissionsFilter,
  normalizeReviewFilter,
  getOrderedReviewEntries,
};
