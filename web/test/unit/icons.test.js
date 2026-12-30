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
  it.each([
    ["facebook", "facebook-logo", "fill"],
    ["instagram", "instagram-logo", "bold"],
    ["x", "x-logo", "regular"],
    ["youtube", "youtube-logo", "fill"],
  ])(
    "renders %s from the exact pinned official %s vector",
    (platform, provider, weight) => {
      const markup = getSocialIconSvg(platform);
      const suffix = weight === "regular" ? "" : "-" + weight;
      const official = readFileSync(
        require.resolve(
          "@phosphor-icons/core/assets/" + weight + "/" + provider + suffix + ".svg",
        ),
        "utf8",
      )
        .replace(/^\s*<svg\b[^>]*>/, "")
        .replace(/<\/svg>\s*$/, "");
      expect(markup).toContain('data-phosphor-icon="' + provider + '"');
      expect(markup).toContain('data-phosphor-weight="' + weight + '"');
      expect(markup).toContain(official);
      expect(markup).toContain('aria-hidden="true"');
      expect(markup).toContain('focusable="false"');
      expect(markup).not.toMatch(/<script|data-lucide|href=/i);
    },
  );
  it("retains legacy Twitter and unknown icon fallback as the official current X mark", () => {
    expect(getSocialIconSvg("twitter")).toBe(getSocialIconSvg("x"));
    expect(getSocialIconSvg("<script>")).toBe(getSocialIconSvg("x"));
  });
});

describe("local Phosphor catalog", () => {
  it("every declared semantic and weight resolves to the exact published upstream vector", () => {
    expect(appIconNames.length).toBeGreaterThanOrEqual(80);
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
      "corner-up-right": "arrow-bend-up-right",
      "schedule-calendar": "calendar-dots",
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
