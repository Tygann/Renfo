import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  GlassButton,
  GlassMenu,
  GlassScene,
  GlassSearchField,
  GlassSelectPopup,
  GlassSegmented,
  GlassToolbar,
} from "@tygann/glasskit/react";
import { GlassLiveToolbar, GlassLiveToolbarButton } from "@tygann/glasskit/live";
import { GlassInlineSettingsPicker } from "@tygann/glasskit/settings";
import {
  glassControlThemes,
  glassMenuProfiles,
  glassControlGlyphSizes,
  glassControlTypography,
  glassToolbarGlyphSize,
  applyGlassControlTheme,
} from "@tygann/glasskit/theme";
describe("stock optical material provenance", () => {
  it("pins the reviewed immutable GlassKit source and bundled original engine", () => {
    const root = JSON.parse(
      readFileSync(new URL("../../package-lock.json", import.meta.url), "utf8"),
    );
    expect(root.packages["web"].dependencies["@tygann/glasskit"]).toBe(
      "github:Tygann/GlassKit#1b551d74ebc6440466b2d417c074856f684cfcff",
    );
    expect(root.packages["node_modules/@tygann/glasskit"].version).toBe("0.2.6-dev.11");
    expect(root.packages["node_modules/@tygann/glasskit"].resolved).toBe(
      "git+ssh://git@github.com/Tygann/GlassKit.git#1b551d74ebc6440466b2d417c074856f684cfcff",
    );
    expect(
      root.packages["node_modules/@tygann/glasskit/node_modules/@moerat/liquid-glass"]
        .version,
    ).toBe("0.1.0-ba3c57d7");
    for (const component of [
      GlassScene,
      GlassSearchField,
      GlassSelectPopup,
      GlassInlineSettingsPicker,
      GlassButton,
      GlassMenu,
      GlassSegmented,
      GlassToolbar,
      GlassLiveToolbar,
      GlassLiveToolbarButton,
    ])
      expect(typeof component).toBe("function");
    const css = readFileSync(new URL("../styles/base.css", import.meta.url), "utf8");
    expect(css).not.toContain("--panel-material-");
    expect(css).not.toContain("--lg-button-padding:");
    expect(css).not.toContain("--lg-toolbar-gap:");
    expect(css).not.toContain("--lg-menu-row:");
    expect(css).not.toContain("--lg-menu-font:");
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
    expect(entry).toContain('import "@tygann/glasskit/search-font.css"');
    expect(glassToolbarGlyphSize).toBe(23);
    expect(glassControlGlyphSizes.menuTrigger).toBe(24);
    expect(glassMenuProfiles.actions.popup).toEqual({ "--lg-menu-width": "max-content" });
    expect(glassMenuProfiles.actions.row).toEqual({ paddingInlineStart: "16px" });
    expect(glassMenuProfiles.submenu.row).toEqual({});
    expect(glassControlGlyphSizes.menu).toBe(16);
    expect(glassControlThemes.menu["--lg-menu-row"]).toBe("36px");
    expect(glassControlTypography.searchField).toMatchObject({
      fontFamily: expect.stringContaining("Inter Variable"),
      fontWeight: 460,
      letterSpacing: "normal",
    });
  });
});
