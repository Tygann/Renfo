import { describe, expect, it } from "vitest";

import { getSocialIconSvg, getWeatherIconSvg } from "../../src/features/icons.js";
import {
  appIconNames,
  getIconDefinition,
  getIconMarkup,
} from "../../src/features/app-icons";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

describe("social icons", () => {
  it.each(["facebook", "instagram", "twitter", "youtube"])(
    "renders a self-contained %s SVG",
    (platform) => {
      const markup = getSocialIconSvg(platform);

      expect(markup).toContain('<svg viewBox="0 0 24 24"');
      expect(markup).not.toContain("data-renfo-icon");
      expect(markup).toMatch(/<(path|rect|circle)\b/);
      expect(markup).toContain('fill="currentColor"');
      expect(markup).toContain('stroke="none"');
    },
  );

  it("uses the X mark for the legacy twitter data field", () => {
    const markup = getSocialIconSvg("twitter");

    expect(markup).toContain("M18.9 1.2h3.7");
    expect(markup).not.toContain("M23.4 4.8");
    expect(markup).toContain("scale(.82)");
  });
});

describe("local Phosphor catalog", () => {
  it("every declared semantic and weight resolves to the exact published upstream vector", () => {
    expect(appIconNames.length).toBeGreaterThanOrEqual(74);
    for (const name of appIconNames) {
      for (const requested of ["regular", "bold", "fill", "duotone"]) {
        const def = getIconDefinition(name, requested);
        expect(def.key).toBe(name);
        const suffix = def.weight === "regular" ? "" : "-" + def.weight;
        const file = require.resolve(
          "@phosphor-icons/core/assets/" +
            def.weight +
            "/" +
            def.provider +
            suffix +
            ".svg",
        );
        const original = readFileSync(file, "utf8")
          .replace(/^\s*<svg\b[^>]*>/, "")
          .replace(/<\/svg>\s*$/, "");
        expect(def.markup).toBe(original);
        expect(def.markup).toContain("<path");
        expect(def.markup).not.toMatch(/<svg|<script|href=/i);
      }
    }
  });
  it("falls back to a local safe question icon for unknown data without injecting markup", () => {
    const markup = getIconMarkup("<script>alert(1)</script>");
    expect(markup).toContain('data-phosphor-icon="question"');
    expect(markup).not.toContain("<script");
  });
  it("uses iOS-aligned and state-specific glyphs, without changing legacy emblem IDs", () => {
    const expected = {
      "map-pin-check": "seal-check",
      "badge-gallery": "seal-check",
      "layers-3": "globe-hemisphere-west",
      navigation: "navigation-arrow",
      "share-2": "export",
      "square-pen": "note-pencil",
      "guilds-navigation": "shield-checkered",
      "crest-oak": "tree",
      "crest-crown": "crown",
      "crest-stag": "horse",
      "crest-rose": "flower",
      "crest-moon": "moon",
      "crest-sun": "sun",
    };
    for (const [key, provider] of Object.entries(expected)) {
      expect(getIconDefinition(key, "fill").provider).toBe(provider);
    }
    expect(getIconDefinition("navigation", "fill").weight).toBe("fill");
    expect(getIconDefinition("navigation", "regular").weight).toBe("regular");
    expect(getIconDefinition("users", "fill").weight).toBe("fill");
  });
  it("uses local full-color decorative forecast artwork, not a second generic icon family", () => {
    const colors = {
      sun: "#ffd66b",
      moon: "#dce2ff",
      cloud: "#f8fbff",
      "cloud-sun": "#ffd66b",
      "cloud-moon": "#dce2ff",
      "cloud-rain": "#6ab9ff",
      "cloud-lightning": "#ffd65a",
      "cloud-fog": "#ccd9eb",
      wind: "#d3dff2",
      snowflake: "#a8deff",
    };
    for (const [name, color] of Object.entries(colors)) {
      const result = getWeatherIconSvg(name);
      expect(result).toContain(
        '<svg class="weatherIconSvg" viewBox="0 0 24 24" aria-hidden="true">',
      );
      expect(result).toContain(color);
      expect(result).not.toMatch(
        /data-phosphor|data-renfo-icon|data-lucide|<script|href=/i,
      );
      expect(appIconNames).not.toContain(name);
    }
    expect(getWeatherIconSvg("  CLOUD-SUN  ")).toBe(getWeatherIconSvg("cloud-sun"));
    for (const invalid of ["invalid", "", null, "<script>alert(1)</script>"]) {
      expect(getWeatherIconSvg(invalid)).toBe(getWeatherIconSvg("cloud"));
    }
    expect(getIconDefinition("crest-sun", "fill").provider).toBe("sun");
    expect(getIconDefinition("crest-moon", "fill").provider).toBe("moon");
  });
  it("retains the exact published MIT notice with normalized line endings", () => {
    const installedPackage = require.resolve("@phosphor-icons/core");
    const path = new URL("../LICENSE", "file://" + installedPackage);
    const official = readFileSync(path, "utf8").replace(/\r\n/g, "\n");
    expect(
      readFileSync(
        new URL("../../assets/licenses/phosphor-MIT.txt", import.meta.url),
        "utf8",
      ).replace(/\r\n/g, "\n"),
    ).toBe(official);
  });
});
