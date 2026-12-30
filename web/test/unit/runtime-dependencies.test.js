import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("uses matching exact SDK versions in the page and offline cache", () => {
  const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
  const worker = readFileSync(
    new URL("../../service-worker.js", import.meta.url),
    "utf8",
  );
  const urls = [
    ...html.matchAll(
      /src="(https:\/\/(?:unpkg\.com|cdn\.jsdelivr\.net|cdn\.apple-mapkit\.com)[^"]+)"/g,
    ),
  ].map((match) => match[1]);
  expect(urls).toHaveLength(2);
  expect(urls).toEqual(
    expect.arrayContaining([
      expect.stringContaining("cdn.apple-mapkit.com"),
      expect.stringContaining("cdn.jsdelivr.net/npm/@supabase/supabase-js"),
    ]),
  );
  expect(html).not.toContain("unpkg.com/lucide");
  expect(worker).not.toContain("unpkg.com/lucide");
  const lock = JSON.parse(
    readFileSync(new URL("../../../package-lock.json", import.meta.url), "utf8"),
  );
  expect(lock.packages["node_modules/@phosphor-icons/core"]).toMatchObject({
    version: "2.1.1",
    integrity:
      "sha512-v4ARvrip4qBCImOE5rmPUylOEK4iiED9ZyKjcvzuezqMaiRASCHKcRIuvvxL/twvLpkfnEODCOJp5dM4eZilxQ==",
  });
  for (const url of urls) {
    expect(url).not.toMatch(/@latest|@2$|\.x/);
    expect(url).toMatch(/(?:@|\/mk\/)\d+\.\d+\.\d+/);
    expect(worker).toContain(`"${url}"`);
  }
});
