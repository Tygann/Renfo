import { describe, expect, test } from "vitest";
import {
  crestPresets,
  emblemColors,
  emblemShapes,
  effectiveEmblem,
  type GuildCrest,
  type EmblemColor,
  type EmblemShape,
} from "../../src/ui/account/GuildIdentity";

describe("guild emblem identifiers", () => {
  test("all 144 independent combinations round-trip without coupling", () => {
    for (const crest of Object.keys(crestPresets) as GuildCrest[])
      for (const emblemColor of Object.keys(emblemColors) as EmblemColor[])
        for (const emblemShape of Object.keys(emblemShapes) as EmblemShape[])
          expect(effectiveEmblem({ crest, emblemColor, emblemShape })).toEqual({
            crest,
            emblemColor,
            emblemShape,
          });
  });
  test("legacy missing or partial pair keeps its original preset color and shield", () => {
    for (const crest of Object.keys(crestPresets) as GuildCrest[]) {
      expect(effectiveEmblem({ crest })).toEqual({
        crest,
        emblemColor: crestPresets[crest].color,
        emblemShape: "shield",
      });
      expect(effectiveEmblem({ crest, emblemColor: "ocean" })).toEqual(
        effectiveEmblem({ crest }),
      );
    }
    expect(effectiveEmblem({ crest: "moon", emblemShape: "hexagon" })).toEqual({
      crest: "moon",
      emblemColor: "indigo",
      emblemShape: "shield",
    });
  });
  test("white symbols have WCAG AA contrast against every exact palette color", () => {
    expect(Object.values(emblemColors).map((x) => x.hex)).toEqual([
      "#255B39",
      "#75520B",
      "#754530",
      "#8C2F46",
      "#3C427D",
      "#805116",
      "#155B70",
      "#4B5563",
    ]);
    for (const { hex } of Object.values(emblemColors)) {
      const linear = hex
        .slice(1)
        .match(/../g)!
        .map((x) => parseInt(x, 16) / 255)
        .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
      expect(
        1.05 / (0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2] + 0.05),
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});
