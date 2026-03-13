const SUBMISSION_ASSET_TYPES = new Set(["logo", "map", "camp"]);
const SUBMISSION_ASSET_TYPE_TO_FIELD = new Map([
  ["logo", "logoKey"],
  ["map", "mapKey"],
  ["camp", "campKey"],
]);
const SUBMISSION_ASSET_PREVIEW_ROUTE_PREFIX = "/api/submission-assets";
const CONTENT_TYPE_TO_EXTENSION = new Map([
  ["image/png", "png"],
  ["image/jpeg", "jpg"],
  ["image/webp", "webp"],
]);
const EXTENSION_TO_CONTENT_TYPE = new Map([
  ["png", "image/png"],
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["webp", "image/webp"],
]);
const SUBMISSION_ASSET_LIMITS = {
  logo: 5 * 1024 * 1024,
  map: 25 * 1024 * 1024,
  camp: 25 * 1024 * 1024,
};

function normalizeSubmissionAssetType(value) {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  return SUBMISSION_ASSET_TYPES.has(normalized) ? normalized : "";
}

function getSubmissionAssetFieldName(assetType) {
  return (
    SUBMISSION_ASSET_TYPE_TO_FIELD.get(normalizeSubmissionAssetType(assetType)) ?? ""
  );
}

function normalizeSubmissionAssetContentType(value) {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  return CONTENT_TYPE_TO_EXTENSION.has(normalized) ? normalized : "";
}

function normalizeSubmissionAssetExtension(value) {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/^\./, "");
  return EXTENSION_TO_CONTENT_TYPE.has(normalized) ? normalized : "";
}

function inferSubmissionAssetExtension(filename = "", contentType = "") {
  const normalizedContentType = normalizeSubmissionAssetContentType(contentType);
  if (normalizedContentType) {
    return CONTENT_TYPE_TO_EXTENSION.get(normalizedContentType) ?? "";
  }

  const match = String(filename ?? "")
    .trim()
    .toLowerCase()
    .match(/\.([a-z0-9]+)$/);
  return match ? normalizeSubmissionAssetExtension(match[1]) : "";
}

function getSubmissionAssetContentTypeForExtension(extension = "") {
  return (
    EXTENSION_TO_CONTENT_TYPE.get(normalizeSubmissionAssetExtension(extension)) ?? ""
  );
}

function getSubmissionAssetMaxBytes(assetType) {
  return SUBMISSION_ASSET_LIMITS[normalizeSubmissionAssetType(assetType)] ?? 0;
}

async function hashSubmissionAssetBuffer(buffer) {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function buildPrivateSubmissionAssetKey(
  submissionType,
  submissionId,
  assetType,
  hash,
  extension,
) {
  const normalizedSubmissionType =
    submissionType === "create" || submissionType === "edit" ? submissionType : "";
  if (!normalizedSubmissionType) {
    throw new Error(`Unsupported submission type: ${submissionType}`);
  }

  const normalizedSubmissionId = String(submissionId ?? "")
    .trim()
    .toLowerCase();
  const normalizedAssetType = normalizeSubmissionAssetType(assetType);
  const normalizedHash = String(hash ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-f0-9]/g, "")
    .slice(0, 12);
  const normalizedExtension = normalizeSubmissionAssetExtension(extension);

  if (!normalizedSubmissionId) {
    throw new Error("Missing submission id for private asset key.");
  }
  if (!normalizedAssetType) {
    throw new Error(`Unsupported asset type: ${assetType}`);
  }
  if (!normalizedHash) {
    throw new Error("Missing asset content hash.");
  }
  if (!normalizedExtension) {
    throw new Error("Missing asset file extension.");
  }

  return `submission-assets/${normalizedSubmissionType}/${normalizedSubmissionId}/${normalizedAssetType}.${normalizedHash}.${normalizedExtension}`;
}

function buildPublishedSubmissionAssetKey(festivalId, assetType, hash, extension) {
  const normalizedFestivalId = String(festivalId ?? "").trim();
  const normalizedAssetType = normalizeSubmissionAssetType(assetType);
  const normalizedHash = String(hash ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-f0-9]/g, "")
    .slice(0, 12);
  const normalizedExtension = normalizeSubmissionAssetExtension(extension);

  if (!normalizedFestivalId) {
    throw new Error("Missing festival id for published asset key.");
  }
  if (!normalizedAssetType) {
    throw new Error(`Unsupported asset type: ${assetType}`);
  }
  if (!normalizedHash) {
    throw new Error("Missing asset content hash.");
  }
  if (!normalizedExtension) {
    throw new Error("Missing asset file extension.");
  }

  return `festivals/${normalizedFestivalId}/${normalizedAssetType}.${normalizedHash}.${normalizedExtension}`;
}

function buildSubmissionAssetPreviewPath(submissionType, submissionId, assetType) {
  const normalizedSubmissionType =
    submissionType === "create" || submissionType === "edit" ? submissionType : "";
  const normalizedSubmissionId = String(submissionId ?? "")
    .trim()
    .toLowerCase();
  const normalizedAssetType = normalizeSubmissionAssetType(assetType);
  if (!normalizedSubmissionType || !normalizedSubmissionId || !normalizedAssetType) {
    return "";
  }
  return `${SUBMISSION_ASSET_PREVIEW_ROUTE_PREFIX}/${normalizedSubmissionType}/${encodeURIComponent(normalizedSubmissionId)}/${encodeURIComponent(normalizedAssetType)}`;
}

function normalizeSubmissionAssetUploadRecord(rawAsset, assetType = "") {
  if (!rawAsset || typeof rawAsset !== "object" || Array.isArray(rawAsset)) {
    return null;
  }

  const normalizedAssetType = normalizeSubmissionAssetType(
    rawAsset.assetType || assetType,
  );
  if (!normalizedAssetType) return null;

  return {
    assetType: normalizedAssetType,
    status:
      String(rawAsset.status ?? "")
        .trim()
        .toLowerCase() || "uploaded",
    originalFilename: rawAsset.originalFilename ?? null,
    contentType: rawAsset.contentType ?? null,
    fileExtension: rawAsset.fileExtension ?? null,
    byteSize: Number(rawAsset.byteSize ?? 0) || 0,
    contentHash: rawAsset.contentHash ?? null,
    privateObjectKey: rawAsset.privateObjectKey ?? null,
    publishedObjectKey: rawAsset.publishedObjectKey ?? null,
    promotedFestivalId: Number(rawAsset.promotedFestivalId ?? 0) || null,
    promotedAt: rawAsset.promotedAt ?? null,
    createdAt: rawAsset.createdAt ?? null,
    updatedAt: rawAsset.updatedAt ?? null,
  };
}

function readSubmissionAssetUploads(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  const uploads = {};
  for (const assetType of SUBMISSION_ASSET_TYPES) {
    const normalizedAsset = normalizeSubmissionAssetUploadRecord(
      value[assetType],
      assetType,
    );
    if (normalizedAsset) {
      uploads[assetType] = normalizedAsset;
    }
  }
  return uploads;
}

function writeSubmissionAssetUpload(existingUploads, assetType, nextAssetRecord) {
  const normalizedAssetType = normalizeSubmissionAssetType(assetType);
  if (!normalizedAssetType) {
    throw new Error(`Unsupported asset type: ${assetType}`);
  }

  const uploads = readSubmissionAssetUploads(existingUploads);
  const normalizedAsset = normalizeSubmissionAssetUploadRecord(
    nextAssetRecord,
    normalizedAssetType,
  );
  if (!normalizedAsset) {
    delete uploads[normalizedAssetType];
    return uploads;
  }

  uploads[normalizedAssetType] = normalizedAsset;
  return uploads;
}

function formatSubmissionAssetForResponse(asset, submissionType, submissionId) {
  const normalizedAsset = normalizeSubmissionAssetUploadRecord(asset, asset?.assetType);
  if (!normalizedAsset) return null;

  return {
    id: `${submissionType}:${String(submissionId ?? "")
      .trim()
      .toLowerCase()}:${normalizedAsset.assetType}`,
    assetType: normalizedAsset.assetType,
    fieldName: getSubmissionAssetFieldName(normalizedAsset.assetType) || null,
    status: normalizedAsset.status,
    originalFilename: normalizedAsset.originalFilename,
    contentType: normalizedAsset.contentType,
    byteSize: normalizedAsset.byteSize,
    contentHash: normalizedAsset.contentHash,
    privateObjectKey: normalizedAsset.privateObjectKey,
    publishedObjectKey: normalizedAsset.publishedObjectKey,
    promotedFestivalId: normalizedAsset.promotedFestivalId,
    promotedAt: normalizedAsset.promotedAt,
    createdAt: normalizedAsset.createdAt,
    updatedAt: normalizedAsset.updatedAt,
    previewPath: buildSubmissionAssetPreviewPath(
      submissionType,
      submissionId,
      normalizedAsset.assetType,
    ),
  };
}

function formatSubmissionAssetsForResponse(submissionType, submissionId, assetUploads) {
  return Object.values(readSubmissionAssetUploads(assetUploads))
    .map((asset) => formatSubmissionAssetForResponse(asset, submissionType, submissionId))
    .filter(Boolean);
}

export {
  SUBMISSION_ASSET_TYPES,
  buildPrivateSubmissionAssetKey,
  buildPublishedSubmissionAssetKey,
  buildSubmissionAssetPreviewPath,
  formatSubmissionAssetForResponse,
  formatSubmissionAssetsForResponse,
  getSubmissionAssetContentTypeForExtension,
  getSubmissionAssetFieldName,
  getSubmissionAssetMaxBytes,
  hashSubmissionAssetBuffer,
  inferSubmissionAssetExtension,
  normalizeSubmissionAssetContentType,
  normalizeSubmissionAssetExtension,
  normalizeSubmissionAssetType,
  normalizeSubmissionAssetUploadRecord,
  readSubmissionAssetUploads,
  writeSubmissionAssetUpload,
};
