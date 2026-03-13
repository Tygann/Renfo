import { describe, expect, it } from "vitest";

import {
  buildPrivateSubmissionAssetKey,
  buildPublishedSubmissionAssetKey,
  formatSubmissionAssetsForResponse,
  formatSubmissionAssetForResponse,
  readSubmissionAssetUploads,
} from "../../cloudflare/lib/submission-assets.js";

describe("submission asset worker helpers", () => {
  it("builds deterministic private and published object keys", () => {
    expect(
      buildPrivateSubmissionAssetKey(
        "create",
        "123E4567-E89B-12D3-A456-426614174000",
        "logo",
        "aabbccddeeff00112233",
        "png",
      ),
    ).toBe(
      "submission-assets/create/123e4567-e89b-12d3-a456-426614174000/logo.aabbccddeeff.png",
    );

    expect(
      buildPublishedSubmissionAssetKey(42, "map", "00112233445566778899", "webp"),
    ).toBe("festivals/42/map.001122334455.webp");
  });

  it("formats embedded submission assets for API responses", () => {
    expect(
      formatSubmissionAssetForResponse(
        {
          assetType: "camp",
          status: "promoted",
        },
        "edit",
        "123e4567-e89b-12d3-a456-426614174000",
      ),
    ).toEqual(
      expect.objectContaining({
        id: "edit:123e4567-e89b-12d3-a456-426614174000:camp",
        assetType: "camp",
        fieldName: "campKey",
        status: "promoted",
        previewPath:
          "/api/submission-assets/edit/123e4567-e89b-12d3-a456-426614174000/camp",
      }),
    );

    expect(
      formatSubmissionAssetsForResponse("create", "create-1", {
        logo: {
          status: "uploaded",
          originalFilename: "logo.png",
          contentType: "image/png",
          byteSize: 2048,
          privateObjectKey: "submission-assets/create/create-1/logo.abc123.png",
        },
      }),
    ).toEqual([
      expect.objectContaining({
        assetType: "logo",
        previewPath: "/api/submission-assets/create/create-1/logo",
      }),
    ]);

    expect(
      readSubmissionAssetUploads({
        logo: { assetType: "logo", status: "uploaded" },
        ignored: { assetType: "other" },
      }),
    ).toEqual({
      logo: expect.objectContaining({ assetType: "logo", status: "uploaded" }),
    });
  });
});
