import { describe, expect, it } from "vitest";

import {
  buildSubmissionAssetPublicUrl,
  formatSubmissionAssetBytes,
  formatSubmissionAssetStatusLabel,
  getSubmissionAssetLabel,
  validateSubmissionAssetFile,
} from "../../src/features/submission-assets.js";

describe("submission asset helpers", () => {
  it("formats asset labels and statuses for the UI", () => {
    expect(getSubmissionAssetLabel("camp")).toBe("Campground Map");
    expect(formatSubmissionAssetStatusLabel("promoted")).toBe("Published");
  });

  it("builds public asset URLs from relative keys", () => {
    expect(buildSubmissionAssetPublicUrl("festivals/12/logo.abc123.png")).toBe(
      "https://assets.renfo.app/festivals/12/logo.abc123.png",
    );
  });

  it("validates file type and size", () => {
    const tooLargeLogo = {
      name: "logo.png",
      type: "image/png",
      size: 6 * 1024 * 1024,
    };

    expect(validateSubmissionAssetFile("logo", tooLargeLogo)).toMatch(/5 MB or smaller/i);
    expect(formatSubmissionAssetBytes(1536)).toBe("2 KB");
  });
});
