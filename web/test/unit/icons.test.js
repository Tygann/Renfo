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
