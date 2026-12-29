import { expect } from "@playwright/test";

// Actual same-frame optical text, sampled inside the DOM text range against the
// nearby painted face. Never hide or recolor the label to estimate contrast:
// that changes the adaptive renderer and can manufacture a passing result.
export async function assertRenderedStockText(page, selector, info, name) {
  await expect(page.locator(selector)).toBeVisible();
  const end = Date.now() + 1140;
  let result, prior, frame;
  await expect
    .poll(
      async () => {
        frame = await page.screenshot({ animations: "disabled" });
        result = await page.evaluate(
          async ({ png, selector }) => {
            const element = globalThis.document.querySelector(selector);
            const walker = globalThis.document.createTreeWalker(
              element,
              globalThis.NodeFilter.SHOW_TEXT,
            );
            const nodes = [];
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              if (node.textContent.trim()) nodes.push(node);
            }
            if (!nodes.length) throw new Error("No actual visible text in " + selector);
            const image = new globalThis.Image();
            image.src = "data:image/png;base64," + png;
            await image.decode();
            const screen = globalThis.document.createElement("canvas");
            screen.width = image.width;
            screen.height = image.height;
            const ctx = screen.getContext("2d");
            ctx.drawImage(image, 0, 0);
            const { data } = ctx.getImageData(0, 0, image.width, image.height);
            const scale = image.width / globalThis.innerWidth;
            const pixel = (x, y) => {
              const i = (y * image.width + x) * 4;
              return [data[i], data[i + 1], data[i + 2]];
            };
            const rgbMedian = (values) =>
              [0, 1, 2].map((i) => {
                const sorted = values.map((rgb) => rgb[i]).sort((a, b) => a - b);
                return sorted[Math.floor(sorted.length / 2)];
              });
            const linear = (channel) => {
              const v = channel / 255;
              return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
            };
            const lum = (rgb) =>
              rgb.reduce((s, v, i) => s + [0.2126, 0.7152, 0.0722][i] * linear(v), 0);
            const contrasts = [];
            const backgrounds = [];
            const glyphs = [];
            for (const node of nodes) {
              const range = globalThis.document.createRange();
              range.selectNodeContents(node);
              const style = globalThis.getComputedStyle(node.parentElement);
              // CSS color identifies foreground polarity; measurements themselves
              // come only from actual rendered pixels (including the glass face).
              ctx.fillStyle = style.color;
              ctx.fillRect(0, 0, 1, 1);
              const color = [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)];
              for (const rect of range.getClientRects()) {
                const x0 = Math.ceil(rect.left * scale),
                  x1 = Math.floor(rect.right * scale);
                const y0 = Math.ceil(rect.top * scale),
                  y1 = Math.floor(rect.bottom * scale);
                if (x1 - x0 < 2 || y1 - y0 < 2) continue;
                const inside = (x, y) =>
                  x >= x0 &&
                  x < x1 &&
                  y >= y0 &&
                  y < y1 &&
                  x >= 0 &&
                  y >= 0 &&
                  x < image.width &&
                  y < image.height;
                for (let y = y0; y < y1; y++)
                  for (let x = x0; x < x1; x++) {
                    if (!inside(x, y)) continue;
                    const fg = pixel(x, y),
                      neighbors = [];
                    const r = Math.max(3, Math.ceil(4 * scale));
                    for (let dy = -r; dy <= r; dy++)
                      for (let dx = -r; dx <= r; dx++) {
                        if (Math.abs(dx) + Math.abs(dy) < r || !inside(x + dx, y + dy))
                          continue;
                        neighbors.push(pixel(x + dx, y + dy));
                      }
                    if (neighbors.length < 5) continue;
                    const bg = rgbMedian(neighbors),
                      f = lum(fg),
                      b = lum(bg);
                    if (Math.max(...fg.map((v, i) => Math.abs(v - bg[i]))) < 25) continue;
                    if (color && lum(color) > b !== f > b) continue;
                    contrasts.push((Math.max(f, b) + 0.05) / (Math.min(f, b) + 0.05));
                    backgrounds.push(bg);
                    glyphs.push(fg);
                  }
              }
            }
            contrasts.sort((a, b) => b - a);
            return {
              text: element.textContent.trim(),
              count: contrasts.length,
              contrast: contrasts[3] ?? 0,
              background: backgrounds.length ? rgbMedian(backgrounds) : [0, 0, 0],
              foreground: glyphs.length ? rgbMedian(glyphs) : [0, 0, 0],
            };
          },
          { png: frame.toString("base64"), selector },
        );
        const diff = prior ? Math.abs(prior.contrast - result.contrast) : Infinity;
        prior = result;
        return Date.now() < end ? Infinity : diff;
      },
      { timeout: 12000, message: "Wait for real optical label contrast to settle" },
    )
    .toBeLessThanOrEqual(0.25);
  await info.attach(name, { body: frame, contentType: "image/png" });
  console.log("STOCK_TEXT_CONTRAST", JSON.stringify({ selector, name, ...result }));
  expect(result.count, "Actual text pixels sampled").toBeGreaterThan(8);
  expect(result.contrast, name + " actual ordinary text contrast").toBeGreaterThanOrEqual(
    4.5,
  );
}
