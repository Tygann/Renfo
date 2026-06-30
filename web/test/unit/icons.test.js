import { describe, expect, it } from "vitest";

import { getSocialIconSvg } from "../../src/features/icons.js";

describe("social icons", () => {
  it.each(["facebook", "instagram", "twitter", "youtube"])(
    "renders a self-contained %s SVG",
    (platform) => {
      const markup = getSocialIconSvg(platform);

      expect(markup).toContain('<svg viewBox="0 0 24 24"');
      expect(markup).not.toContain("data-lucide");
      expect(markup).toMatch(/<(path|rect|circle)\b/);
    },
  );
});
