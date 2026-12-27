import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
const folder = new URL("../assets/materials/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("manifest.json", folder), "utf8"));

describe("baked optical material provenance", () => {
  it("pins the same exact renderer contract as Screenshot Studio", () => {
    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.upstream).toMatchObject({
      repo: "https://github.com/bilalgursen/liquid-glass",
      commit: "38ed8b9b2792e80cc6878230f395318a9c1d4d61",
      engineSha256: "beeeb83fdb04e202d2fefb368f3be6272c4118016dae7e0c04d51346022f10f2",
      faceSourceSha256:
        "041a906cc855bdc4af64aa8320c2a4b7730fbbf9e69ab93cfb554a581c71f3a5",
      material: "frosted",
      dpr: 2,
    });
    expect(manifest.entries).toHaveLength(15);
    expect(new Set(manifest.entries.map((item) => item.output.path)).size).toBe(15);
    expect(
      manifest.entries
        .filter((item) => item.shape === "pill-44x88")
        .map((item) => item.theme),
    ).toEqual(["dark", "dark-raised", "light"]);
    for (const item of manifest.entries.filter((item) => item.shape === "pill-44x88")) {
      expect(item.geometry).toMatchObject({ width: 44, height: 88, radius: 22 });
      expect(item.centerRGBA).toEqual(
        manifest.entries.find(
          (circle) => circle.theme === item.theme && circle.shape === "circle-44",
        ).centerRGBA,
      );
    }
    let totalBytes = 0;
    for (const entry of manifest.entries) {
      const bytes = readFileSync(new URL(entry.output.path, folder));
      expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
      expect(bytes.toString("ascii", 8, 12)).toBe("WEBP");
      expect(bytes.length).toBe(entry.output.bytes);
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(entry.output.sha256);
      expect(entry.output.width).toBe(entry.geometry.width * 2);
      expect(entry.output.height).toBe(entry.geometry.height * 2);
      expect(entry.centerRGBA[0]).toBe(entry.centerRGBA[1]);
      expect(entry.centerRGBA[1]).toBe(entry.centerRGBA[2]);
      totalBytes += bytes.length;
    }
    expect(totalBytes).toBeLessThan(26000);
  });
});
