// @ts-check

const SUBMISSION_ASSET_CONFIG = {
  logo: {
    label: "Logo",
    statusLabel: "Published",
    uploadHint: "PNG, JPG, or WEBP up to 5 MB",
    maxBytes: 5 * 1024 * 1024,
  },
  map: {
    label: "Festival Map",
    statusLabel: "Published",
    uploadHint: "PNG, JPG, or WEBP up to 25 MB",
    maxBytes: 25 * 1024 * 1024,
  },
  camp: {
    label: "Campground Map",
    statusLabel: "Published",
    uploadHint: "PNG, JPG, or WEBP up to 25 MB",
    maxBytes: 25 * 1024 * 1024,
  },
};

const ALLOWED_CONTENT_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const ALLOWED_EXTENSIONS = new Set(["png", "jpg", "jpeg", "webp"]);
const ASSETS_BASE_URL = String(
  globalThis.window?.RENFO_CONFIG?.ASSETS_BASE_URL || "https://assets.renfo.app",
).replace(/\/+$/, "");

function normalizeSubmissionAssetType(value) {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  return Object.hasOwn(SUBMISSION_ASSET_CONFIG, normalized) ? normalized : "";
}

function getSubmissionAssetLabel(assetType) {
  const normalizedAssetType = normalizeSubmissionAssetType(assetType);
  return SUBMISSION_ASSET_CONFIG[normalizedAssetType]?.label ?? "Festival Asset";
}

function getSubmissionAssetUploadHint(assetType) {
  const normalizedAssetType = normalizeSubmissionAssetType(assetType);
  return SUBMISSION_ASSET_CONFIG[normalizedAssetType]?.uploadHint ?? "";
}

function getSubmissionAssetMaxBytes(assetType) {
  const normalizedAssetType = normalizeSubmissionAssetType(assetType);
  return SUBMISSION_ASSET_CONFIG[normalizedAssetType]?.maxBytes ?? 0;
}

function formatSubmissionAssetBytes(byteSize) {
  const normalizedBytes = Number(byteSize);
  if (!Number.isFinite(normalizedBytes) || normalizedBytes <= 0) {
    return "Unknown size";
  }

  if (normalizedBytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(normalizedBytes / 1024))} KB`;
  }

  return `${(normalizedBytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, "")} MB`;
}

function formatSubmissionAssetStatusLabel(status) {
  const normalizedStatus = String(status ?? "")
    .trim()
    .toLowerCase();
  if (normalizedStatus === "uploaded") return "Uploaded";
  if (normalizedStatus === "promoted") return "Published";
  if (normalizedStatus === "rejected") return "Rejected";
  if (normalizedStatus === "withdrawn") return "Withdrawn";
  return "Unknown";
}

function getFilenameExtension(filename = "") {
  const match = String(filename ?? "")
    .trim()
    .toLowerCase()
    .match(/\.([a-z0-9]+)$/);
  return match ? match[1] : "";
}

function validateSubmissionAssetFile(assetType, file) {
  const normalizedAssetType = normalizeSubmissionAssetType(assetType);
  if (!normalizedAssetType) {
    return "Choose a supported festival asset type before uploading.";
  }

  if (!file) {
    return `${getSubmissionAssetLabel(normalizedAssetType)} file is missing.`;
  }

  const byteSize = Number(file.size ?? 0);
  if (!Number.isFinite(byteSize) || byteSize <= 0) {
    return `${getSubmissionAssetLabel(normalizedAssetType)} file appears to be empty.`;
  }

  const contentType = String(file.type ?? "")
    .trim()
    .toLowerCase();
  const extension = getFilenameExtension(file.name);
  if (!ALLOWED_CONTENT_TYPES.has(contentType) && !ALLOWED_EXTENSIONS.has(extension)) {
    return `${getSubmissionAssetLabel(normalizedAssetType)} must be a PNG, JPEG, or WEBP image.`;
  }

  const maxBytes = getSubmissionAssetMaxBytes(normalizedAssetType);
  if (maxBytes && byteSize > maxBytes) {
    const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    return `${getSubmissionAssetLabel(normalizedAssetType)} must be ${maxMb} MB or smaller.`;
  }

  return "";
}

function buildSubmissionAssetPublicUrl(objectKey) {
  const normalizedObjectKey = String(objectKey ?? "")
    .trim()
    .replace(/^\/+/, "");
  if (!normalizedObjectKey) return "";
  if (/^https?:\/\//i.test(normalizedObjectKey)) return normalizedObjectKey;
  return `${ASSETS_BASE_URL}/${normalizedObjectKey}`;
}

export {
  buildSubmissionAssetPublicUrl,
  formatSubmissionAssetBytes,
  formatSubmissionAssetStatusLabel,
  getSubmissionAssetLabel,
  getSubmissionAssetMaxBytes,
  getSubmissionAssetUploadHint,
  normalizeSubmissionAssetType,
  validateSubmissionAssetFile,
};
