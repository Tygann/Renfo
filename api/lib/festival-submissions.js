import { formatSubmissionAssetsForResponse } from "./submission-assets.js";
import { getUsStateName, normalizeUsStateCode } from "./us-states.js";

const MAX_SUBMISSION_NOTES_LENGTH = 2000;
const MAX_REVIEW_NOTES_LENGTH = 2000;

const EDITABLE_FESTIVAL_FIELDS = new Set([
  "address",
  "attendance",
  "city",
  "dateBegin",
  "dateEnd",
  "discontinued",
  "description",
  "email",
  "established",
  "facebook",
  "instagram",
  "latitude",
  "longitude",
  "lostAndFound",
  "name",
  "phone",
  "placeId",
  "state",
  "stateName",
  "tickets",
  "timeBegin",
  "timeEnd",
  "website",
  "x",
  "youtube",
  "zip",
]);

const CREATABLE_FESTIVAL_FIELDS = new Set([
  "name",
  "abbreviation",
  "address",
  "attendance",
  "city",
  "dateBegin",
  "dateEnd",
  "description",
  "email",
  "established",
  "facebook",
  "instagram",
  "latitude",
  "longitude",
  "lostAndFound",
  "phone",
  "placeId",
  "state",
  "stateName",
  "tickets",
  "timeBegin",
  "timeEnd",
  "website",
  "x",
  "youtube",
  "zip",
]);

const REQUIRED_CREATE_SUBMISSION_FIELDS = ["name", "address", "city", "state", "zip"];

const CLEARABLE_EDIT_FESTIVAL_FIELDS = new Set([
  "description",
  "email",
  "facebook",
  "instagram",
  "lostAndFound",
  "phone",
  "tickets",
  "website",
  "x",
  "youtube",
]);

function normalizeFestivalBoolean(value) {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;

  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  if (!normalized) return null;
  if (["true", "t", "1", "yes", "y"].includes(normalized)) return true;
  if (["false", "f", "0", "no", "n"].includes(normalized)) return false;
  return null;
}

function normalizeFestivalLatitude(value) {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < -90 || parsed > 90) return null;
  return Number(parsed.toFixed(7));
}

function normalizeFestivalLongitude(value) {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < -180 || parsed > 180) return null;
  return Number(parsed.toFixed(7));
}

function normalizeFestivalEditableString(value, maxLength = 2000) {
  if (value == null) return null;
  const normalized = String(value).trim();
  if (!normalized) return null;
  return normalized.slice(0, maxLength);
}

function hasExplicitUriScheme(value) {
  return /^[a-z][a-z0-9+.-]*:/i.test(String(value ?? "").trim());
}

function normalizeFestivalLinkLikeValue(value, options = {}) {
  const { allowMailto = false, allowTel = false } = options;
  const normalized = normalizeFestivalEditableString(value);
  if (normalized == null) return null;

  if (!hasExplicitUriScheme(normalized)) {
    return normalized;
  }

  const lowered = normalized.toLowerCase();
  if (lowered.startsWith("http://") || lowered.startsWith("https://")) {
    return normalized;
  }
  if (allowMailto && lowered.startsWith("mailto:")) {
    return normalized;
  }
  if (allowTel && lowered.startsWith("tel:")) {
    return normalized;
  }

  return null;
}

function normalizeFestivalDate(value) {
  if (value == null) return null;
  const normalized = String(value).trim();
  if (!normalized) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(normalized) ? normalized : null;
}

function normalizeFestivalTime(value) {
  if (value == null) return null;
  const normalized = String(value).trim();
  if (!normalized) return null;
  return /^(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(normalized) ? normalized : null;
}

function normalizeFestivalEmail(value) {
  const normalized = normalizeFestivalEditableString(value, 320);
  if (normalized == null) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) ? normalized : null;
}

function normalizeFestivalZip(value) {
  if (value == null) return null;
  const normalized = String(value).trim();
  if (!normalized) return null;
  return /^[a-z0-9 -]{3,12}$/i.test(normalized) ? normalized : null;
}

function normalizeFestivalInteger(value, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (value == null || value === "") return null;
  if (typeof value === "string" && !/^-?\d+$/.test(value.trim())) return null;

  const normalized = Number(value);
  if (!Number.isInteger(normalized) || normalized < min || normalized > max) {
    return null;
  }
  return normalized;
}

function canonicalizeEditableFieldName(key) {
  const normalized = String(key ?? "").trim();
  if (normalized === "placeID") return "placeId";
  return normalized;
}

function normalizeSubmissionId(value) {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  if (!normalized) return null;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
    normalized,
  )
    ? normalized
    : null;
}

function normalizeEditableFieldValue(key, value) {
  switch (key) {
    case "name":
      return normalizeFestivalEditableString(value, 200);
    case "abbreviation":
      return normalizeFestivalEditableString(value, 40);
    case "address":
    case "city":
    case "description":
    case "phone":
    case "placeId":
      return normalizeFestivalEditableString(value);
    case "state":
      return normalizeUsStateCode(value) || null;
    case "stateName": {
      const code = normalizeUsStateCode(value);
      return code ? getUsStateName(code) : null;
    }
    case "website":
      return normalizeFestivalLinkLikeValue(value);
    case "tickets":
    case "lostAndFound":
      return normalizeFestivalLinkLikeValue(value, {
        allowMailto: true,
        allowTel: true,
      });
    case "facebook":
    case "instagram":
    case "x":
    case "youtube":
      return normalizeFestivalLinkLikeValue(value);
    case "dateBegin":
    case "dateEnd":
      return normalizeFestivalDate(value);
    case "email":
      return normalizeFestivalEmail(value);
    case "discontinued":
      return normalizeFestivalBoolean(value);
    case "timeBegin":
    case "timeEnd":
      return normalizeFestivalTime(value);
    case "zip":
      return normalizeFestivalZip(value);
    case "attendance":
      return normalizeFestivalInteger(value, 0, 1000000000);
    case "established":
      return normalizeFestivalInteger(value, 1000, 2500);
    case "latitude":
      return normalizeFestivalLatitude(value);
    case "longitude":
      return normalizeFestivalLongitude(value);
    default:
      return undefined;
  }
}

function normalizeFestivalId(value) {
  return normalizeFestivalInteger(value, 1, Number.MAX_SAFE_INTEGER);
}

function sanitizeSubmissionNotes(value) {
  if (value == null) return null;
  const normalized = String(value).trim();
  if (!normalized) return null;
  return normalized.slice(0, MAX_SUBMISSION_NOTES_LENGTH);
}

function sanitizeReviewNotes(value) {
  if (value == null) return null;
  const normalized = String(value).trim();
  if (!normalized) return null;
  return normalized.slice(0, MAX_REVIEW_NOTES_LENGTH);
}

function isExplicitClearableEditValue(key, value) {
  if (!CLEARABLE_EDIT_FESTIVAL_FIELDS.has(key)) return false;
  if (value === null) return true;
  return typeof value === "string" && !value.trim();
}

function sanitizeProposedChanges(rawChanges, options = {}) {
  const { allowEmpty = false } = options;
  if (!rawChanges || typeof rawChanges !== "object" || Array.isArray(rawChanges)) {
    return { value: null, error: "proposedChanges must be a JSON object." };
  }

  const entries = Object.entries(rawChanges);
  if (entries.length === 0) {
    if (allowEmpty) {
      return { value: {}, error: null };
    }
    return { value: null, error: "At least one changed field is required." };
  }

  const proposedChanges = {};
  for (const [rawKey, rawValue] of entries) {
    const key = canonicalizeEditableFieldName(rawKey);
    if (!EDITABLE_FESTIVAL_FIELDS.has(key)) {
      return {
        value: null,
        error: `Field "${rawKey}" is not allowed in festival edit submissions.`,
      };
    }

    if (isExplicitClearableEditValue(key, rawValue)) {
      proposedChanges[key] = null;
      continue;
    }

    const normalizedValue = normalizeEditableFieldValue(key, rawValue);
    if (normalizedValue === undefined || normalizedValue === null) {
      return {
        value: null,
        error: `Field "${rawKey}" has an invalid value.`,
      };
    }

    proposedChanges[key] = normalizedValue;
  }

  const normalizedStateCode = normalizeUsStateCode(
    proposedChanges.state ?? proposedChanges.stateName,
  );
  if (normalizedStateCode) {
    proposedChanges.state = normalizedStateCode;
    proposedChanges.stateName = getUsStateName(normalizedStateCode);
  }

  return { value: proposedChanges, error: null };
}

function sanitizeProposedFestivalForCreate(rawFestival) {
  if (!rawFestival || typeof rawFestival !== "object" || Array.isArray(rawFestival)) {
    return { value: null, error: "proposedFestival must be a JSON object." };
  }

  const entries = Object.entries(rawFestival);
  if (entries.length === 0) {
    return { value: null, error: "At least one festival field is required." };
  }

  const proposedFestival = {};
  for (const [rawKey, rawValue] of entries) {
    const key = canonicalizeEditableFieldName(rawKey);
    if (!CREATABLE_FESTIVAL_FIELDS.has(key)) {
      return {
        value: null,
        error: `Field "${rawKey}" is not allowed in new festival submissions.`,
      };
    }

    const normalizedValue = normalizeEditableFieldValue(key, rawValue);
    if (normalizedValue === undefined || normalizedValue === null) {
      return {
        value: null,
        error: `Field "${rawKey}" has an invalid value.`,
      };
    }

    proposedFestival[key] = normalizedValue;
  }

  const normalizedStateCode = normalizeUsStateCode(
    proposedFestival.state ?? proposedFestival.stateName,
  );
  if (normalizedStateCode) {
    proposedFestival.state = normalizedStateCode;
    proposedFestival.stateName = getUsStateName(normalizedStateCode);
  }

  for (const requiredField of REQUIRED_CREATE_SUBMISSION_FIELDS) {
    if (!proposedFestival[requiredField]) {
      return {
        value: null,
        error: `Field "${requiredField}" is required for new festival submissions.`,
      };
    }
  }

  const hasLatitude = Object.hasOwn(proposedFestival, "latitude");
  const hasLongitude = Object.hasOwn(proposedFestival, "longitude");
  if (hasLatitude !== hasLongitude) {
    return {
      value: null,
      error: "Provide both latitude and longitude together, or leave both blank.",
    };
  }

  return { value: proposedFestival, error: null };
}

function getSubmissionProposalValue(submission, proposalKey) {
  const proposal = submission?.[proposalKey];
  return proposal && typeof proposal === "object" ? proposal : {};
}

function buildSubmissionBase(submission, submissionType, festivalId, proposalKey) {
  return {
    submissionType,
    id: submission.id,
    festivalId,
    status: submission.status,
    proposedChanges: getSubmissionProposalValue(submission, proposalKey),
    submissionNotes: submission.submission_notes ?? null,
    reviewNotes: submission.review_notes ?? null,
    reviewedAt: submission.reviewed_at ?? null,
    createdAt: submission.created_at ?? null,
    updatedAt: submission.updated_at ?? null,
    assets: formatSubmissionAssetsForResponse(
      submissionType,
      submission?.id,
      submission?.asset_uploads,
    ),
  };
}

function buildFestivalSummaryMap(festivals) {
  return new Map(
    (Array.isArray(festivals) ? festivals : []).map((festival) => [
      String(festival.id),
      {
        id: festival.id,
        name: festival.name ?? null,
        city: festival.city ?? null,
        state:
          normalizeUsStateCode(festival.state ?? festival.stateName) ||
          (festival.state ?? null),
        stateName:
          getUsStateName(festival.state ?? festival.stateName) ||
          (festival.stateName ?? null),
      },
    ]),
  );
}

function buildProfileSummaryMap(profiles) {
  return new Map(
    (Array.isArray(profiles) ? profiles : []).map((profile) => [
      String(profile.id),
      {
        id: profile.id,
        username: profile.username ?? null,
        email: profile.email ?? null,
        role: profile.role ?? null,
      },
    ]),
  );
}

function collectUniqueFestivalIds(submissions, readFestivalId) {
  return [
    ...new Set(
      submissions
        .map((submission) => normalizeFestivalId(readFestivalId(submission)))
        .filter((value) => value != null),
    ),
  ];
}

function collectUniqueProfileIds(submissions) {
  return [
    ...new Set(
      submissions
        .flatMap((submission) => [submission?.submitted_by, submission?.reviewed_by])
        .map((value) => String(value ?? "").trim())
        .filter(Boolean),
    ),
  ];
}

function formatSubmissionForAdmin(submission, festivalsById, profilesById) {
  const formatted = buildSubmissionBase(
    submission,
    "edit",
    submission.festival_id,
    "proposed_changes",
  );

  return {
    ...formatted,
    submittedBy: submission.submitted_by,
    reviewedBy: submission.reviewed_by ?? null,
    festival: festivalsById.get(String(submission.festival_id)) ?? null,
    submitter: profilesById.get(String(submission.submitted_by)) ?? null,
    reviewer: submission.reviewed_by
      ? (profilesById.get(String(submission.reviewed_by)) ?? null)
      : null,
  };
}

function formatCreateSubmissionForAdmin(submission, festivalsById, profilesById) {
  const createdFestivalId = normalizeFestivalId(submission?.created_festival_id);
  const formatted = buildSubmissionBase(
    submission,
    "create",
    createdFestivalId,
    "proposed_festival",
  );

  return {
    ...formatted,
    submittedBy: submission.submitted_by,
    reviewedBy: submission.reviewed_by ?? null,
    festival:
      createdFestivalId != null
        ? (festivalsById.get(String(createdFestivalId)) ?? null)
        : null,
    submitter: profilesById.get(String(submission.submitted_by)) ?? null,
    reviewer: submission.reviewed_by
      ? (profilesById.get(String(submission.reviewed_by)) ?? null)
      : null,
  };
}

function formatSubmissionForUser(submission, festivalsById) {
  const formatted = buildSubmissionBase(
    submission,
    "edit",
    submission.festival_id,
    "proposed_changes",
  );

  return {
    ...formatted,
    festival: festivalsById.get(String(submission.festival_id)) ?? null,
  };
}

function formatCreateSubmissionForUser(submission, festivalsById) {
  const createdFestivalId = normalizeFestivalId(submission?.created_festival_id);
  const formatted = buildSubmissionBase(
    submission,
    "create",
    createdFestivalId,
    "proposed_festival",
  );

  return {
    ...formatted,
    festival:
      createdFestivalId != null
        ? (festivalsById.get(String(createdFestivalId)) ?? null)
        : null,
  };
}

export {
  buildFestivalSummaryMap,
  buildProfileSummaryMap,
  canonicalizeEditableFieldName,
  CLEARABLE_EDIT_FESTIVAL_FIELDS,
  collectUniqueFestivalIds,
  collectUniqueProfileIds,
  CREATABLE_FESTIVAL_FIELDS,
  EDITABLE_FESTIVAL_FIELDS,
  formatCreateSubmissionForAdmin,
  formatCreateSubmissionForUser,
  formatSubmissionForAdmin,
  formatSubmissionForUser,
  hasExplicitUriScheme,
  isExplicitClearableEditValue,
  normalizeEditableFieldValue,
  normalizeFestivalBoolean,
  normalizeFestivalDate,
  normalizeFestivalEditableString,
  normalizeFestivalEmail,
  normalizeFestivalId,
  normalizeFestivalInteger,
  normalizeFestivalLatitude,
  normalizeFestivalLinkLikeValue,
  normalizeFestivalLongitude,
  normalizeFestivalTime,
  normalizeFestivalZip,
  normalizeSubmissionId,
  REQUIRED_CREATE_SUBMISSION_FIELDS,
  sanitizeProposedChanges,
  sanitizeProposedFestivalForCreate,
  sanitizeReviewNotes,
  sanitizeSubmissionNotes,
};
