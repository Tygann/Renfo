import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  GlassButton,
  GlassMenu,
  GlassScene,
  GlassSegmented,
  GlassToolbar,
} from "@tygann/glasskit/react";
import {
  glassControlThemes,
  glassToolbarGlyphSize,
  applyGlassControlTheme,
} from "@tygann/glasskit/theme";
describe("stock optical material provenance", () => {
  it("pins the reviewed immutable GlassKit source and bundled original engine", () => {
    const root = JSON.parse(
      readFileSync(new URL("../../package-lock.json", import.meta.url), "utf8"),
    );
    expect(root.packages["web"].dependencies["@tygann/glasskit"]).toBe(
      "github:Tygann/GlassKit#fd693861219d13af23ecd0a8768d771506ea0b0a",
    );
    expect(root.packages["node_modules/@tygann/glasskit"].version).toBe("0.2.2");
    expect(
      root.packages["node_modules/@tygann/glasskit/node_modules/@moerat/liquid-glass"]
        .version,
    ).toBe("0.1.0-ba3c57d7");
    for (const component of [
      GlassScene,
      GlassButton,
      GlassMenu,
      GlassSegmented,
      GlassToolbar,
    ])
      expect(typeof component).toBe("function");
    const css = readFileSync(new URL("../styles/base.css", import.meta.url), "utf8");
    expect(css).not.toContain("--panel-material-");
    expect(css).not.toContain("--lg-button-padding:");
    expect(css).not.toContain("--lg-toolbar-gap:");
    const properties = new Map();
    const props = {
      style: { setProperty: (name, value) => properties.set(name, value) },
    };
    applyGlassControlTheme(props, "touchToolbar");
    expect(Object.fromEntries(properties)).toEqual(glassControlThemes.touchToolbar);
    expect(glassControlThemes.touchToolbar).toEqual({ "--lg-toolbar-item-size": "44px" });
    expect(glassControlThemes.touchButton).toEqual({ "--lg-button-height": "44px" });
    expect(glassControlThemes.touchSegmented).toEqual({ "--lg-segment-height": "44px" });
    const entry = readFileSync(
      new URL("../src/react-entry.tsx", import.meta.url),
      "utf8",
    );
    expect(entry).not.toContain("applyGlassControlTheme(document.documentElement)");
    expect(glassToolbarGlyphSize).toBe(23);
  });
});
