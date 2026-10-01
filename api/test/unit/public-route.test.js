import { describe, expect, it } from "vitest";

import { sanitizeFestivalRow } from "../../routes/public.js";

describe("public festival row sanitization", () => {
  it("exposes catalog artwork only for assigned festivals", () => {
    expect(sanitizeFestivalRow({ id: 7 }).badgeKey).toBe("badges/maryland-enamel-v1.png");
    expect(sanitizeFestivalRow({ id: 999 })).not.toHaveProperty("badgeKey");
  });
  it("preserves the persisted database slug", () => {
    const festival = sanitizeFestivalRow({
      id: 2,
      name: "King Richard's Faire",
      city: "Carver",
      state: "MA",
      slug: "king-richards-faire",
    });

    expect(festival).toMatchObject({
      id: 2,
      state: "MA",
      slug: "king-richards-faire",
    });
  });

  it("does not synthesize a slug when the database does not provide one", () => {
    const festival = sanitizeFestivalRow({
      id: 2,
      name: "King Richard's Faire",
      city: "Carver",
      state: "MA",
    });

    expect(festival).not.toHaveProperty("slug");
  });
});
