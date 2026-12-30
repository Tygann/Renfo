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
      "layers-3": "globe-hemisphere-west",
      navigation: "navigation-arrow",
      "share-2": "export",
      "square-pen": "note-pencil",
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
  it("uses actual upstream duotone weather vectors, with stable theme color classes", () => {
    for (const name of [
      "sun",
      "moon",
      "cloud",
      "cloud-sun",
      "cloud-moon",
      "cloud-rain",
      "cloud-lightning",
      "cloud-fog",
      "wind",
      "snowflake",
    ]) {
      const result = getWeatherIconSvg(name);
      expect(result).toContain('data-phosphor-icon="' + name + '"');
      expect(result).toContain('data-phosphor-weight="duotone"');
      expect(result).toContain("weatherIconSvg--" + name);
      expect(result).not.toContain("http://unpkg");
    }
    expect(getWeatherIconSvg("invalid")).toContain('data-phosphor-icon="cloud"');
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
