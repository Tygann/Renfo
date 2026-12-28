import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  GlassButton,
  GlassMenu,
  GlassScene,
  GlassSegmented,
  GlassToolbar,
} from "@tygann/glasskit/react";
describe("stock optical material provenance", () => {
  it("pins the reviewed immutable GlassKit source and bundled original engine", () => {
    const root = JSON.parse(
      readFileSync(new URL("../../package-lock.json", import.meta.url), "utf8"),
    );
    expect(root.packages["web"].dependencies["@tygann/glasskit"]).toBe(
      "github:Tygann/GlassKit#5321183f05db482099851d00bf6942a7b0583ca2",
    );
    expect(root.packages["node_modules/@tygann/glasskit"].version).toBe("0.2.0");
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
  });
});
