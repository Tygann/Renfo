import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";
import { festivalsPayload } from "./fixtures/app-fixture-data.mjs";

const banner = readFileSync("test/e2e/fixtures/fictional-card-banner.png");
const logo = readFileSync("test/e2e/fixtures/fictional-card-logo.png");
const known = {
  ...festivalsPayload[0],
  name: "Fictional Faire",
  slug: "fictional-faire",
  abbreviation: "fictional",
  state: "WI",
  established: 1990,
  logoKey: "festivals/1/logo.fixture.png",
  description: "A fictional renaissance festival for card export testing.",
};
const missing = {
  ...festivalsPayload[1],
  name: "Unknown Artwork Faire",
  slug: "unknown-artwork-faire",
  abbreviation: "missing",
  established: null,
  dateBegin: null,
  dateEnd: null,
  description: "",
  logoKey: "festivals/2/logo.missing.png",
};

async function setup(
  page,
  { width = 1280, share = "unsupported", missingArt = false } = {},
) {
  await page.setViewportSize({ width, height: 844 });
  await page.emulateMedia({
    colorScheme: width < 500 ? "dark" : "light",
    reducedMotion: "reduce",
  });
  await stubMobileApp(page, { standaloneApp: width < 500 });
  await page.route("**/api/festivals", (route) =>
    route.fulfill({ json: [known, missing] }),
  );
  const writes = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/") && request.method() !== "GET")
      writes.push(request.method() + " " + new URL(request.url()).pathname);
  });
  const imageCalls = [];
  let provideArt = !missingArt;
  await page.route("https://assets.renfo.app/**", (route) => {
    const url = new URL(route.request().url());
    imageCalls.push({
      path: url.pathname,
      resourceType: route.request().resourceType(),
    });
    if (
      provideArt &&
      (url.pathname === "/wi-fictional-banner.png" ||
        url.pathname === "/festivals/1/logo.fixture.png")
    ) {
      return route.fulfill({
        status: 200,
        contentType: "image/png",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: url.pathname.includes("banner") ? banner : logo,
      });
    }
    // Playwright fulfillment synthesizes CORS permission in Firefox even
    // without an ACAO header. Model a browser-denied cross-origin fetch as a
    // network rejection, while ordinary no-cors display can still load it.
    if (url.pathname === "/festivals/2/logo.missing.png")
      return route.request().resourceType() === "fetch"
        ? route.abort("failed")
        : route.fulfill({ status: 200, contentType: "image/png", body: logo });
    return route.fulfill({ status: 404, body: "Not found" });
  });
  await page.addInitScript(
    ({ share }) => {
      globalThis.__cardShares = [];
      globalThis.__cardAssetFetches = [];
      const nativeFetch = globalThis.fetch;
      globalThis.fetch = (input, init) => {
        const url = new URL(
          input instanceof Request ? input.url : input,
          globalThis.location.href,
        );
        if (url.origin === "https://assets.renfo.app") {
          const request = new Request(input, init);
          globalThis.__cardAssetFetches.push({
            path: new URL(request.url).pathname,
            mode: request.mode,
            credentials: request.credentials,
            redirect: request.redirect,
          });
        }
        return nativeFetch.call(globalThis, input, init);
      };
      Object.defineProperty(navigator, "canShare", {
        configurable: true,
        value: (data) =>
          share !== "unsupported" &&
          data.files?.length === 1 &&
          data.files[0].type === "image/png",
      });
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: async (data) => {
          const file = data.files[0];
          const bytes = new DataView(await file.arrayBuffer());
          globalThis.__cardShares.push({
            name: file.name,
            type: file.type,
            width: bytes.getUint32(16),
            height: bytes.getUint32(20),
          });
          if (share === "cancel" && globalThis.__cardShares.length === 1)
            throw new DOMException("cancelled", "AbortError");
        },
      });
    },
    { share },
  );
  return {
    writes,
    imageCalls,
    restoreArt() {
      provideArt = true;
    },
  };
}

async function openCard(page) {
  const menu = page.getByRole("button", { name: "Open festival actions" });
  await expect(menu).toBeVisible();
  await menu.click();
  await page.getByRole("menuitem", { name: "Festival Card", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Festival Card", exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Close festival card" })).toBeFocused();
  return dialog;
}

async function selectFromCatalog(page, width) {
  await page.goto("/");
  const row = page.locator('#list [data-id="1"]');
  await expect(row).toBeVisible();
  if (width < 500) {
    const shell = page.locator("#mobileSheetShell");
    const offset = await shell.evaluate((el) =>
      Number.parseFloat(el.style.getPropertyValue("--mobile-sheet-offset")),
    );
    if (offset > 12) {
      const b = await page.locator("#listHeader").boundingBox();
      const x = b.x + b.width / 2,
        y = b.y + Math.min(40, b.height / 2);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + 12 - offset, { steps: 12 });
      await page.mouse.up();
      await expect(shell).toHaveAttribute("data-snap", "full");
      await expect(shell).not.toHaveClass(/is-animating/);
    }
  }
  await expect(row).toBeInViewport();
  await row.click();
  await expect(page.locator("#detailTitle")).toHaveText("Fictional Faire");
}

async function pngPreview(dialog) {
  const preview = dialog.getByRole("img", { name: /Festival card for/ });
  await expect(preview).toBeVisible();
  await expect
    .poll(() =>
      preview.evaluate(
        (img) => img.complete && img.naturalWidth === 750 && img.naturalHeight === 1050,
      ),
    )
    .toBe(true);
  return preview;
}

async function checkExactDownload(page, dialog, preview, name) {
  const bytes = await preview.evaluate(async (img) => {
    const blob = await (await fetch(img.src)).arrayBuffer();
    return Array.from(new Uint8Array(blob));
  });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Download PNG", exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(name);
  const file = readFileSync(await download.path());
  expect(file.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(file.readUInt32BE(16)).toBe(750);
  expect(file.readUInt32BE(20)).toBe(1050);
  expect(createHash("sha256").update(file).digest("hex")).toBe(
    createHash("sha256").update(Buffer.from(bytes)).digest("hex"),
  );
}

for (const width of [390, 1280])
  test(`Festival Card actual catalog entry, CORS artwork and exact PNG at ${width}`, async ({
    page,
  }, info) => {
    const fixture = await setup(page, {
      width,
      share: width === 390 ? "cancel" : "unsupported",
    });
    await selectFromCatalog(page, width);
    const dialog = await openCard(page);
    const preview = await pngPreview(dialog);
    await expect(dialog.getByText("Approximately", { exact: false })).toHaveCount(1);
    await expect(
      dialog.getByText("Festival artwork is unavailable", { exact: false }),
    ).toHaveCount(0);
    expect(
      fixture.imageCalls.some(
        (x) => x.path === "/wi-fictional-banner.png" && x.resourceType === "fetch",
      ),
    ).toBe(true);
    expect(
      fixture.imageCalls.some(
        (x) => x.path === "/festivals/1/logo.fixture.png" && x.resourceType === "fetch",
      ),
    ).toBe(true);
    expect(await page.evaluate(() => globalThis.__cardAssetFetches)).toEqual(
      expect.arrayContaining(
        ["/wi-fictional-banner.png", "/festivals/1/logo.fixture.png"].map((path) => ({
          path,
          mode: "cors",
          credentials: "omit",
          redirect: "error",
        })),
      ),
    );
    const box = await preview.boundingBox();
    expect(box.width).toBeLessThanOrEqual(width - 16);
    expect(box.height / box.width).toBeCloseTo(1050 / 750, 2);
    const transform = await preview.evaluate(
      (img) => globalThis.getComputedStyle(img).transform,
    );
    expect(transform).toBe("none");
    if (width === 390) {
      await dialog.getByRole("button", { name: "Share PNG" }).click();
      await expect(dialog.getByText("Sharing cancelled.")).toBeVisible();
      await dialog.getByRole("button", { name: "Share PNG" }).click();
      await expect(dialog.getByText("Share completed.")).toBeVisible();
      const files = await page.evaluate(() => globalThis.__cardShares);
      expect(files).toEqual(
        [1, 2].map(() => ({
          name: "renfo-fictional-faire-card.png",
          type: "image/png",
          width: 750,
          height: 1050,
        })),
      );
    } else {
      await expect(dialog.getByRole("button", { name: "Share PNG" })).toHaveCount(0);
    }
    await page.screenshot({
      path: info.outputPath(`festival-card-${width}.png`),
      animations: "disabled",
    });
    await checkExactDownload(page, dialog, preview, "renfo-fictional-faire-card.png");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(page.locator("#detailTitle")).toHaveText("Fictional Faire");
    await expect(
      page.getByRole("button", { name: "Open festival actions" }),
    ).toBeFocused();
    const again = await openCard(page);
    await page.goBack();
    await expect(again).toHaveCount(0);
    await expect(page.locator("#detailTitle")).toHaveText("Fictional Faire");
    await expect(
      page.getByRole("button", { name: "Open festival actions" }),
    ).toBeFocused();
    expect(fixture.writes).toEqual([]);
  });

test("missing details and non-CORS image render an honest downloadable neutral card", async ({
  page,
}, info) => {
  const fixture = await setup(page, { width: 390 });
  await page.goto("/f/unknown-artwork-faire");
  await expect(page.locator("#detailTitle")).toHaveText("Unknown Artwork Faire");
  const dialog = await openCard(page);
  const preview = await pngPreview(dialog);
  await expect(
    dialog.getByText(
      "Festival artwork is unavailable. The card uses neutral Renfo artwork.",
    ),
  ).toBeVisible();
  await expect(dialog.getByText("Dates not listed.", { exact: false })).toHaveCount(1);
  await expect(
    dialog.getByText("Established year not listed.", { exact: false }),
  ).toHaveCount(1);
  await expect(
    dialog.getByText("No festival description available.", { exact: false }),
  ).toHaveCount(1);
  await expect(dialog.getByText("Approximately", { exact: false })).toHaveCount(0);
  expect(
    fixture.imageCalls.some(
      (x) => x.path === "/festivals/2/logo.missing.png" && x.resourceType === "fetch",
    ),
  ).toBe(true);
  expect(await page.evaluate(() => globalThis.__cardAssetFetches)).toContainEqual({
    path: "/festivals/2/logo.missing.png",
    mode: "cors",
    credentials: "omit",
    redirect: "error",
  });
  await expect(dialog.getByRole("button", { name: "Share PNG" })).toHaveCount(0);
  await checkExactDownload(page, dialog, preview, "renfo-unknown-artwork-faire-card.png");
  await page.screenshot({
    path: info.outputPath("festival-card-neutral.png"),
    animations: "disabled",
  });
  expect(fixture.writes).toEqual([]);
});

test("artwork lookup failure and image-export failure recover safely without duplicate requests", async ({
  page,
}) => {
  const fixture = await setup(page, { missingArt: true });
  // Fail only the 750x1050 card export once, not MapKit or other canvases.
  await page.addInitScript(() => {
    const original = globalThis.HTMLCanvasElement.prototype.toBlob;
    let once = true;
    globalThis.HTMLCanvasElement.prototype.toBlob = function (callback, ...rest) {
      if (once && this.width === 750 && this.height === 1050) {
        once = false;
        callback(null);
        return;
      }
      return original.call(this, callback, ...rest);
    };
  });
  await selectFromCatalog(page, 1280);
  const dialog = await openCard(page);
  await expect(dialog.getByText("Could not make the festival card.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Download PNG" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Retry", exact: true }).click();
  await pngPreview(dialog);
  await expect(
    dialog.getByText(
      "Festival artwork is unavailable. The card uses neutral Renfo artwork.",
    ),
  ).toBeVisible();
  fixture.restoreArt();
  await dialog.getByRole("button", { name: "Retry artwork" }).click();
  await pngPreview(dialog);
  await expect(
    dialog.getByText("Festival artwork is unavailable", { exact: false }),
  ).toHaveCount(0);
  expect(fixture.writes).toEqual([]);
});
