import { jsonResponse } from "../lib/http.js";
import { normalizeSubmissionId } from "../lib/festival-submissions.js";
import {
  buildPrivateSubmissionAssetKey,
  buildPublishedSubmissionAssetKey,
  getSubmissionAssetFieldName,
  getSubmissionAssetMaxBytes,
  hashSubmissionAssetBuffer,
  inferSubmissionAssetExtension,
  normalizeSubmissionAssetContentType,
  normalizeSubmissionAssetType,
  readSubmissionAssetUploads,
  writeSubmissionAssetUpload,
} from "../lib/submission-assets.js";
import { getReviewerProfile, isReviewerRole } from "./auth.js";
import {
  fetchFestivalCreateSubmissionById,
  fetchFestivalEditSubmissionById,
  updateSubmissionAssetUploads,
} from "./submissions.js";

export const PRIVATE_SUBMISSION_ASSET_CACHE_CONTROL = "private, no-store";

export function getSubmissionAssetsPrivateBucket(env) {
  const bucket = env?.SUBMISSION_ASSETS_PRIVATE;
  if (
    bucket &&
    typeof bucket.get === "function" &&
    typeof bucket.put === "function" &&
    typeof bucket.delete === "function"
  ) {
    return bucket;
  }
  return null;
}

export function getFestivalAssetsPublicBucket(env) {
  const bucket = env?.FESTIVAL_ASSETS_PUBLIC;
  if (
    bucket &&
    typeof bucket.get === "function" &&
    typeof bucket.put === "function" &&
    typeof bucket.delete === "function"
  ) {
    return bucket;
  }
  return null;
}

export function getPendingSubmissionOwnerId(submission) {
  return String(submission?.submitted_by ?? "").trim();
}

export function isPendingSubmission(submission) {
  return (
    String(submission?.status ?? "")
      .trim()
      .toLowerCase() === "pending"
  );
}

function getSubmissionAssetUploads(submission) {
  return readSubmissionAssetUploads(submission?.asset_uploads);
}

export function getSubmissionAssetUpload(submission, assetType) {
  return (
    getSubmissionAssetUploads(submission)[normalizeSubmissionAssetType(assetType)] ?? null
  );
}

export function buildSubmissionAssetUploadRecord(
  existingAsset,
  uploadedAsset,
  privateObjectKey,
) {
  const now = new Date().toISOString();
  return {
    assetType: uploadedAsset.assetType,
    status: "uploaded",
    originalFilename: uploadedAsset.originalFilename,
    contentType: uploadedAsset.contentType,
    fileExtension: uploadedAsset.extension,
    byteSize: uploadedAsset.byteSize,
    contentHash: uploadedAsset.contentHash,
    privateObjectKey,
    publishedObjectKey: null,
    promotedFestivalId: null,
    promotedAt: null,
    createdAt: existingAsset?.createdAt ?? now,
    updatedAt: now,
  };
}

export function buildSubmissionAssetUploadsPatch(submission, assetType, assetRecord) {
  return writeSubmissionAssetUpload(submission?.asset_uploads, assetType, assetRecord);
}

export function buildSubmissionAssetStatusPatch(submission, nextStatus) {
  const uploads = getSubmissionAssetUploads(submission);
  if (!Object.keys(uploads).length) return uploads;

  const now = new Date().toISOString();
  for (const asset of Object.values(uploads)) {
    asset.status = nextStatus;
    asset.updatedAt = now;
  }

  return uploads;
}

export function hasUploadedSubmissionAssets(submission) {
  return Object.values(getSubmissionAssetUploads(submission)).some(
    (asset) =>
      String(asset?.status ?? "")
        .trim()
        .toLowerCase() === "uploaded",
  );
}

export function createBucketConfigErrorResponse(corsHeaders) {
  return jsonResponse(
    500,
    {
      error: "submission_asset_bucket_config_missing",
      message: "Submission asset buckets are not configured on the worker environment.",
    },
    corsHeaders,
  );
}

export async function readUploadedSubmissionAsset(request) {
  const formData = await request.formData();
  const assetType = normalizeSubmissionAssetType(formData.get("assetType"));
  if (!assetType) {
    return { error: "Select whether this upload is a logo, map, or campground map." };
  }

  const file = formData.get("file");
  if (!file || typeof file !== "object" || typeof file.arrayBuffer !== "function") {
    return { error: "Choose an image file before uploading." };
  }

  const contentType = normalizeSubmissionAssetContentType(file.type);
  if (!contentType) {
    return {
      error: "Only PNG, JPEG, and WEBP festival assets are supported right now.",
    };
  }

  const extension = inferSubmissionAssetExtension(file.name, contentType);
  if (!extension) {
    return {
      error: "Unable to determine a supported file extension for this upload.",
    };
  }

  const maxBytes = getSubmissionAssetMaxBytes(assetType);
  const byteSize = Number(file.size ?? 0);
  if (!Number.isFinite(byteSize) || byteSize <= 0) {
    return { error: "The selected file appears to be empty." };
  }
  if (byteSize > maxBytes) {
    const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    return {
      error: `${assetType === "logo" ? "Logo" : "Map"} uploads must be ${maxMb} MB or smaller.`,
    };
  }

  const buffer = await file.arrayBuffer();
  const contentHash = await hashSubmissionAssetBuffer(buffer);

  return {
    value: {
      assetType,
      byteSize,
      buffer,
      contentHash,
      contentType,
      extension,
      originalFilename: String(file.name ?? "upload").slice(0, 255),
    },
    error: null,
  };
}

export async function fetchSubmissionRecordForUpload(
  env,
  submissionType,
  normalizedSubmissionId,
) {
  return submissionType === "create"
    ? fetchFestivalCreateSubmissionById(env, normalizedSubmissionId)
    : fetchFestivalEditSubmissionById(env, normalizedSubmissionId);
}

function normalizedSubmissionIdForMetadata(submissionId) {
  return String(submissionId ?? "")
    .trim()
    .toLowerCase();
}

export async function uploadSubmissionAssetToPrivateBucket(
  env,
  submissionType,
  submissionId,
  uploadedAsset,
) {
  const privateBucket = getSubmissionAssetsPrivateBucket(env);
  if (!privateBucket) {
    throw new Error("submission_asset_bucket_config_missing");
  }

  const privateObjectKey = buildPrivateSubmissionAssetKey(
    submissionType,
    submissionId,
    uploadedAsset.assetType,
    uploadedAsset.contentHash,
    uploadedAsset.extension,
  );

  await privateBucket.put(privateObjectKey, uploadedAsset.buffer, {
    httpMetadata: { contentType: uploadedAsset.contentType },
    customMetadata: {
      assetType: uploadedAsset.assetType,
      submissionId: normalizedSubmissionIdForMetadata(submissionId),
      submissionType,
    },
  });

  return privateObjectKey;
}

export async function rollbackPromotedSubmissionAssets(env, promotedAssets) {
  const publicBucket = getFestivalAssetsPublicBucket(env);
  if (!publicBucket || !Array.isArray(promotedAssets) || promotedAssets.length === 0) {
    return;
  }

  await Promise.all(
    promotedAssets.map((entry) =>
      publicBucket.delete(entry.publishedObjectKey).catch((error) => {
        console.error("Failed to roll back promoted submission asset.", error);
      }),
    ),
  );
}

export async function promoteSubmissionAssetsForApproval(
  env,
  submissionType,
  submissionId,
  targetFestivalId,
  submission = null,
) {
  const privateBucket = getSubmissionAssetsPrivateBucket(env);
  const publicBucket = getFestivalAssetsPublicBucket(env);
  if (!privateBucket || !publicBucket) {
    throw new Error("submission_asset_bucket_config_missing");
  }

  const submissionRecord =
    submission ??
    (await fetchSubmissionRecordForUpload(env, submissionType, submissionId));
  const rawAssets = Object.values(getSubmissionAssetUploads(submissionRecord));
  if (rawAssets.length === 0) {
    return { promotedAssets: [], assetKeyPatch: {} };
  }

  const promotedAssets = [];
  const assetKeyPatch = {};

  for (const asset of rawAssets) {
    if (String(asset.status ?? "").toLowerCase() !== "uploaded") continue;

    const privateObject = await privateBucket.get(asset.privateObjectKey);
    if (!privateObject) {
      throw new Error(`submission_asset_missing:${asset.assetType}`);
    }

    const publishedObjectKey = buildPublishedSubmissionAssetKey(
      targetFestivalId,
      asset.assetType,
      asset.contentHash,
      asset.fileExtension,
    );

    await publicBucket.put(publishedObjectKey, await privateObject.arrayBuffer(), {
      httpMetadata: { contentType: asset.contentType },
      customMetadata: {
        sourceSubmissionAssetType: asset.assetType,
        sourceSubmissionType: submissionType,
        sourceSubmissionId: normalizedSubmissionIdForMetadata(submissionId),
      },
    });

    const fieldName = getSubmissionAssetFieldName(asset.assetType);
    if (fieldName) {
      assetKeyPatch[fieldName] = publishedObjectKey;
    }
    promotedAssets.push({
      assetType: asset.assetType,
      privateObjectKey: asset.privateObjectKey,
      publishedObjectKey,
    });
  }

  return { promotedAssets, assetKeyPatch };
}

export async function finalizePromotedSubmissionAssets(
  env,
  submissionType,
  submission,
  promotedAssets,
  festivalId,
) {
  if (!Array.isArray(promotedAssets) || promotedAssets.length === 0) {
    return submission;
  }

  const privateBucket = getSubmissionAssetsPrivateBucket(env);
  const assetUploads = getSubmissionAssetUploads(submission);
  const now = new Date().toISOString();

  for (const entry of promotedAssets) {
    const asset = assetUploads[entry.assetType];
    if (!asset) continue;
    asset.status = "promoted";
    asset.publishedObjectKey = entry.publishedObjectKey;
    asset.promotedFestivalId = festivalId;
    asset.promotedAt = now;
    asset.updatedAt = now;
  }

  const updatedSubmission = await updateSubmissionAssetUploads(
    env,
    submissionType,
    normalizeSubmissionId(submission?.id),
    assetUploads,
  );

  await Promise.all(
    promotedAssets.map(async (entry) => {
      if (!privateBucket) return;
      await privateBucket.delete(entry.privateObjectKey).catch((error) => {
        console.error("Failed to delete promoted private submission asset.", error);
      });
    }),
  );

  return updatedSubmission ?? submission;
}

export async function authorizeSubmissionAssetViewer(env, submission, userId) {
  if (getPendingSubmissionOwnerId(submission) === String(userId ?? "").trim()) {
    return true;
  }
  const reviewerProfile = await getReviewerProfile(env, userId);
  return isReviewerRole(reviewerProfile?.role);
}

export const submissionAssetService = {
  authorizeSubmissionAssetViewer,
  buildSubmissionAssetStatusPatch,
  buildSubmissionAssetUploadRecord,
  buildSubmissionAssetUploadsPatch,
  createBucketConfigErrorResponse,
  fetchSubmissionRecordForUpload,
  finalizePromotedSubmissionAssets,
  getFestivalAssetsPublicBucket,
  getPendingSubmissionOwnerId,
  getSubmissionAssetUpload,
  getSubmissionAssetsPrivateBucket,
  hasUploadedSubmissionAssets,
  isPendingSubmission,
  privateSubmissionAssetCacheControl: PRIVATE_SUBMISSION_ASSET_CACHE_CONTROL,
  promoteSubmissionAssetsForApproval,
  readUploadedSubmissionAsset,
  rollbackPromotedSubmissionAssets,
  uploadSubmissionAssetToPrivateBucket,
};
