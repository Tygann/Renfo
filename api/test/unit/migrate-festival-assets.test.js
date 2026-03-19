import { describe, expect, it } from "vitest";

import migrationScript from "../../scripts/migrate-festival-assets.js";

const {
  buildFestivalAssetUpdateStatements,
  buildFestivalMatchKey,
  buildPublishedAssetKey,
  buildSha256Hex,
  normalizeLegacyAssetToken,
  parseLegacyAssetKey,
} = migrationScript;

describe("festival asset migration helpers", () => {
  it("parses legacy asset keys into normalized parts", () => {
    expect(parseLegacyAssetKey("tx-af-logo.png")).toEqual({
      key: "tx-af-logo.png",
      state: "tx",
      abbreviation: "af",
      assetType: "logo",
      extension: "png",
    });
  });

  it("ignores non-legacy or nested asset keys", () => {
    expect(parseLegacyAssetKey("festivals/31/logo.hash.webp")).toBeNull();
    expect(parseLegacyAssetKey("not-a-match.txt")).toBeNull();
  });

  it("builds hashed published asset keys", () => {
    expect(buildPublishedAssetKey(31, "logo", "9f3a1c2d", "webp")).toBe(
      "festivals/31/logo.9f3a1c2d.webp",
    );
  });

  it("builds grouped SQL updates by festival id", () => {
    const sql = buildFestivalAssetUpdateStatements([
      {
        festivalId: 31,
        assetType: "logo",
        targetKey: "festivals/31/logo.9f3a1c2d.webp",
      },
      {
        festivalId: 31,
        assetType: "map",
        targetKey: "festivals/31/map.a84d21f0.png",
      },
      {
        festivalId: 40,
        assetType: "camp",
        targetKey: "festivals/40/camp.6c1f02ab.png",
      },
    ]);

    expect(sql).toContain(`"logoKey" = 'festivals/31/logo.9f3a1c2d.webp'`);
    expect(sql).toContain(`"mapKey" = 'festivals/31/map.a84d21f0.png'`);
    expect(sql).toContain(`where id = 31;`);
    expect(sql).toContain(`"campKey" = 'festivals/40/camp.6c1f02ab.png'`);
    expect(sql).toContain(`where id = 40;`);
  });

  it("normalizes legacy tokens and festival match keys consistently", () => {
    expect(normalizeLegacyAssetToken("TX ")).toBe("tx");
    expect(buildFestivalMatchKey("TX", "AF")).toBe("tx::af");
  });

  it("hashes file bytes deterministically", () => {
    expect(buildSha256Hex(Buffer.from("renfo"))).toBe(
      "f44ed73c56aa7990f921aa721b50b4a135424282ab0727244a521522e8b77ab3",
    );
  });
});
