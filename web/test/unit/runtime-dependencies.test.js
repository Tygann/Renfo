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
  expect(urls).toHaveLength(3);
  for (const url of urls) {
    expect(url).not.toMatch(/@latest|@2$|\.x/);
    expect(url).toMatch(/(?:@|\/mk\/)\d+\.\d+\.\d+/);
    expect(worker).toContain(`"${url}"`);
  }
});
