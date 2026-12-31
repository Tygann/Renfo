import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";

const sampleFace = async (page, face) => {
  const rect = await face.boundingBox();
  const bytes = await page.screenshot();
  return page.evaluate(
    async ({ data, rect }) => {
      const im = new globalThis.Image();
      im.src = "data:image/png;base64," + data;
      await im.decode();
      const canvas = globalThis.document.createElement("canvas");
      canvas.width = im.width;
      canvas.height = im.height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(im, 0, 0);
      const sx = im.width / globalThis.innerWidth;
      const sy = im.height / globalThis.innerHeight;
      const points = [
        [0.23, 0.22],
        [0.75, 0.22],
        [0.23, 0.78],
        [0.75, 0.78],
        [0.5, 0.15],
        [0.5, 0.85],
      ];
      return points.map(([x, y]) =>
        Array.from(
          ctx.getImageData(
            Math.round((rect.x + rect.width * x) * sx),
            Math.round((rect.y + rect.height * y) * sy),
            1,
            1,
          ).data,
        ).slice(0, 3),
      );
    },
    { data: bytes.toString("base64"), rect },
  );
};
const difference = (a, b) =>
  a.map((rgb, i) => Math.hypot(...rgb.map((v, j) => v - b[i][j]))).sort((a, b) => a - b)[
    Math.floor(a.length / 2)
  ];

for (const [name, viewport, hasTouch] of [
  ["desktop", { width: 1280, height: 900 }, false],
  ["touch", { width: 390, height: 844 }, true],
]) {
  test.describe(name, () => {
    test.use({ viewport, hasTouch });
    for (const theme of ["light", "dark"])
      test(
        "native live faces remain browser-composited " + theme,
        async ({ page }, info) => {
          await stubMobileApp(page);
          await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
          await page.goto("/");
          await page.locator("#list .rowTitle").first().waitFor();
          const search = page.locator("[data-lg-field=search]").first();
          const settings = page.getByRole("button", { name: "Open settings" });
          const toolbar = settings.locator("xpath=ancestor::*[@data-lg-toolbar][1]");
          const more = page.getByRole("button", {
            name: "Display grouping and sorting options",
          });
          const faceInfo = async (face) =>
            face.evaluate((e) => {
              const s = globalThis.getComputedStyle(e);
              return {
                fill: s.backgroundColor,
                depth: s.boxShadow,
                hostMask: s.maskImage || s.webkitMaskImage,
                sheen: globalThis.getComputedStyle(e, "::before").boxShadow,
                mask:
                  globalThis.getComputedStyle(e, "::before").maskImage ||
                  globalThis.getComputedStyle(e, "::before").webkitMaskImage,
                rim: globalThis.getComputedStyle(e, "::before").backgroundImage,
                filter: s.backdropFilter || s.webkitBackdropFilter,
                canvas: [...e.querySelectorAll(":scope > [data-lg-canvas]")].map(
                  (c) => globalThis.getComputedStyle(c).visibility,
                ),
              };
            });
          const expectedFill =
            theme === "dark" ? "rgba(63, 63, 63, 0.63)" : "rgba(248, 248, 248, 0.55)";
          await expect.poll(async () => (await faceInfo(search)).fill).toBe(expectedFill);
          const early = await faceInfo(search);
          await page.waitForTimeout(800);
          await expect.poll(async () => (await faceInfo(search)).fill).toBe(expectedFill);
          const mapToolbar = page.locator(".mobileMapControlGroup");
          const mapCheck = page.locator(".mapCheckInToolbar");
          const neutralMaterial = await faceInfo(search);
          const neutralDepth = neutralMaterial.depth;
          const neutralSheen = neutralMaterial.sheen;
          // The V14 intensity, offsets and blur remain exact; V15 only
          // feathers the decoration, never the face or accessible content.
          expect(neutralSheen).toContain(
            theme === "dark" ? "rgba(245, 252, 255, 0.165)" : "rgba(255, 255, 255, 0.39)",
          );
          expect(neutralSheen).toContain(
            theme === "dark" ? "rgba(235, 251, 255, 0.145)" : "rgba(255, 255, 255, 0.33)",
          );
          for (const face of [search, toolbar, mapToolbar, mapCheck]) {
            const m = await faceInfo(face);
            expect(m.filter).toContain("blur(10px)");
            expect(m.depth).toMatch(/0px 3px 9px/);
            expect(m.depth).not.toContain("inset");
            expect(m.sheen).toBe(neutralSheen);
            expect(m.mask).toContain("linear-gradient");
            expect(m.hostMask).toBe("none");
            expect(m.depth).toBe(neutralDepth);
            expect(m.fill).toBe(expectedFill);
            expect(m.rim).toBe("none");
            expect(m.canvas.every((v) => v === "hidden")).toBe(true);
          }
          await page.evaluate(() => {
            const map = globalThis.document.getElementById("map");
            const f = globalThis.document.createElement("iframe");
            f.id = "proof-live-map";
            f.srcdoc =
              "<body style='margin:0;background:#005b5e;min-height:100vh'></body>";
            Object.assign(f.style, {
              position: "absolute",
              inset: "0",
              width: "100%",
              height: "100%",
              border: "0",
              pointerEvents: "none",
              zIndex: 1,
            });
            map.append(f);
          });
          await page.frameLocator("#proof-live-map").locator("body").waitFor();
          const paint = async (color) => {
            await page.locator("#proof-live-map").evaluate((f, c) => {
              f.contentDocument.body.style.background = c;
            }, color);
            await page.waitForTimeout(250);
          };
          await paint("#005b5e");
          const s1 = await sampleFace(page, search),
            t1 = await sampleFace(page, toolbar);
          await page.screenshot({ path: info.outputPath("teal-native-panel.png") });
          await paint("#ed297b");
          const s2 = await sampleFace(page, search),
            t2 = await sampleFace(page, toolbar);
          console.log(
            "NATIVE_PANEL_PAINT",
            JSON.stringify({
              name,
              theme,
              early,
              settled: await faceInfo(search),
              searchDelta: difference(s1, s2),
              toolbarDelta: difference(t1, t2),
              s1,
              s2,
              t1,
              t2,
            }),
          );
          // The desktop light panel intentionally has an 88%-opaque white backing;
          // test an additional full-range backdrop rather than assume a minimum
          // response to two mid-tone colors behind every panel.
          await paint("#000000");
          const searchBlack = await sampleFace(page, search);
          const toolbarBlack = await sampleFace(page, toolbar);
          await paint("#ffffff");
          const searchWhite = await sampleFace(page, search);
          const toolbarWhite = await sampleFace(page, toolbar);
          console.log(
            "NATIVE_FULL_RANGE",
            name,
            theme,
            difference(searchBlack, searchWhite),
            difference(toolbarBlack, toolbarWhite),
          );
          // Desktop light has an intentionally nearly opaque nested panel. Its
          // measured full-range signal is one channel level per channel;
          // the optical material itself must still retain exact fill/filter.
          const minimumTransmission = name === "desktop" && theme === "light" ? 1 : 2;
          expect(difference(searchBlack, searchWhite)).toBeGreaterThan(
            minimumTransmission,
          );
          expect(difference(toolbarBlack, toolbarWhite)).toBeGreaterThan(
            minimumTransmission,
          );
          await paint("#005b5e");
          await page.evaluate(() => {
            delete globalThis.document.documentElement.dataset.gkLiveNative;
          });
          await page.waitForTimeout(800);
          await page.screenshot({ path: info.outputPath("teal-stock-panel.png") });
          console.log(
            "STOCK_PANEL_PAINT",
            name,
            theme,
            JSON.stringify(await faceInfo(search)),
            await sampleFace(page, search),
          );
          await page.evaluate(() => {
            globalThis.document.documentElement.dataset.gkLiveNative =
              globalThis.document.documentElement.dataset.effectiveTheme;
          });
          await expect.poll(async () => (await faceInfo(search)).fill).toBe(expectedFill);
          await paint("#ed297b");
          await page.screenshot({ path: info.outputPath("pink-native-panel.png") });
          await more.click();
          const menu = page.locator("[data-renfo-menu=optionsMenu]:not([inert])");
          await expect(menu).toBeVisible();
          await expect.poll(async () => (await faceInfo(menu)).fill).toBe(expectedFill);
          const menuMaterial = await faceInfo(menu);
          expect(menuMaterial.depth).toBe(neutralDepth);
          expect(menuMaterial.sheen).toBe(neutralSheen);
          expect(menuMaterial.mask).toContain("linear-gradient");
          expect(menuMaterial.rim).toBe("none");
          await page.screenshot({ path: info.outputPath("native-live-menu.png") });
          await page.keyboard.press("Escape");
          await expect(menu).toBeHidden();
          await expect(more).toBeFocused();
          await page.locator('[data-id="1"]').first().click();
          const detail = page.locator("#detailActionDirections");
          await expect(detail).toBeVisible();
          await expect.poll(async () => (await faceInfo(detail)).fill).toBe(expectedFill);
          const detailMaterial = await faceInfo(detail);
          expect(detailMaterial.depth).toBe(neutralDepth);
          expect(detailMaterial.sheen).toBe(neutralSheen);
          expect(detailMaterial.mask).toContain("linear-gradient");
          expect(detailMaterial.rim).toBe("none");
          expect((await detail.boundingBox()).width).toBe(44);
          await page.screenshot({ path: info.outputPath("native-live-detail.png") });
          await expect(detail).toHaveRole("link");
        },
      );
  });
}
