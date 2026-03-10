// @ts-check

const REVIEW_FIELD_ORDER = [
  "name",
  "abbreviation",
  "latitude",
  "longitude",
  "placeId",
  "phone",
  "email",
  "website",
  "dateBegin",
  "dateEnd",
  "timeBegin",
  "timeEnd",
  "attendance",
  "established",
  "status",
  "discontinued",
  "address",
  "city",
  "state",
  "zip",
  "tickets",
  "lostAndFound",
  "facebook",
  "instagram",
  "x",
  "youtube",
  "description",
];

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
    stateName: "State Name",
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

function getOrderedReviewEntries(proposedChanges) {
  return Object.entries(proposedChanges ?? {}).sort(([fieldA], [fieldB]) => {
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
  formatSubmissionStatusLabel,
  normalizeSubmissionsFilter,
  getOrderedReviewEntries,
};
