import { test, expect } from "@playwright/test";
import trf from "./fixtures/trf-2026-schedule.json";

test("TRF presents eight expandable themes with all 17 daily records", async ({
  page,
}, info) => {
  await page.route("**/api/v1/festivals/1/seasons?*", (r) =>
    r.fulfill({ json: { items: [trf.season], nextOffset: null } }),
  );
  await page.route("**/api/v1/seasons/*/dates?*", (r) =>
    r.fulfill({ json: { items: trf.openings, nextOffset: null } }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/test/e2e/fixtures/schedule-display-harness.html");
  await page.getByRole("button", { name: "First festival" }).click();
  await expect(page.locator(".publicScheduleGroup")).toHaveCount(8);
  await expect(page.getByLabel("Festival season")).toHaveCount(0);
  await expect(page.locator(".publicScheduleOpening")).toHaveCount(17);
  await page.getByText("Celtic Christmas", { exact: true }).click();
  const christmas = page.locator("details").filter({ hasText: "Celtic Christmas" });
  await expect(christmas.locator(".publicScheduleOpening")).toHaveCount(3);
  await expect(christmas).toContainText("Nov 27, 2026");
  await expect(christmas).toContainText("Opens 9:00 AM · Closes 8:00 PM");
  expect(
    await page.evaluate(() => globalThis.document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.screenshot({
    path: info.outputPath("trf-schedule-mobile.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.screenshot({
    path: info.outputPath("trf-schedule-desktop.png"),
    fullPage: true,
  });
});

const season = (id, extra = {}) => ({
  id,
  label: id,
  start_date: "2027-10-02",
  end_date: "2027-10-03",
  event_status: "scheduled",
  timezone: "America/Chicago",
  schedule_completeness: "partial",
  ...extra,
});
const opening = (extra = {}) => ({
  start_date: "2027-10-02",
  end_date: "2027-10-02",
  opening_time: "10:00:00",
  closing_time: "18:00:00",
  event_type: "general_admission",
  event_status: "scheduled",
  admission_type: "unknown",
  theme: "Harvest weekend",
  ...extra,
});
const pageResult = (items) => ({ items, nextOffset: null });
const harness = "/test/e2e/fixtures/schedule-display-harness.html";

test("shows varying hours, themes and cancellation without converting the range to opening days", async ({
  page,
}, info) => {
  await page.route("**/api/v1/festivals/1/seasons?*", (r) =>
    r.fulfill({
      json: pageResult([
        season("current"),
        season("future", { label: "Next season", start_date: null, end_date: null }),
      ]),
    }),
  );
  await page.route("**/api/v1/seasons/current/dates?*", (r) =>
    r.fulfill({
      json: pageResult([
        opening(),
        opening({
          start_date: "2027-10-03",
          end_date: "2027-10-03",
          closing_time: "17:00:00",
          event_status: "cancelled",
          theme: "<script>untrusted</script>",
        }),
      ]),
    }),
  );
  await page.route("**/api/v1/seasons/future/dates?*", (r) =>
    r.fulfill({ json: pageResult([]) }),
  );
  await page.goto(harness);
  await page.getByRole("button", { name: "First festival" }).click();
  await expect(page.getByText("Harvest weekend")).toBeVisible();
  await expect(page.getByText("Opens 10:00 AM · Closes 6:00 PM")).toBeVisible();
  await expect(page.getByText("Opens 10:00 AM · Closes 5:00 PM")).toBeVisible();
  await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();
  await expect(page.locator("#schedule script")).toHaveCount(0);
  await page.screenshot({
    path: info.outputPath("schedule-desktop.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => globalThis.document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.screenshot({ path: info.outputPath("schedule-mobile.png"), fullPage: true });
  await page.getByLabel("Festival season").selectOption("future");
  await expect(page.getByText(/Daily schedule coming soon/)).toBeVisible();
  await expect(page.getByText("Harvest weekend")).toHaveCount(0);
});

test("retries failed requests without displaying missing data as an empty schedule", async ({
  page,
}) => {
  let calls = 0;
  await page.route("**/api/v1/festivals/1/seasons?*", (r) =>
    r.fulfill({ json: pageResult([season("current")]) }),
  );
  await page.route("**/api/v1/seasons/current/dates?*", (r) =>
    r.fulfill(
      ++calls === 1
        ? { status: 503, json: { error: "unavailable" } }
        : { json: pageResult([opening()]) },
    ),
  );
  await page.goto(harness);
  await page.getByRole("button", { name: "First festival" }).click();
  await page.getByRole("button", { name: "Retry opening days" }).click();
  await expect(page.getByText("Harvest weekend")).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry opening days" })).toHaveCount(0);
});

test("ignores an older festival response after navigation", async ({ page }) => {
  let release;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/festivals/1/seasons?*", async (r) => {
    await pending;
    await r.fulfill({ json: pageResult([season("Old festival")]) });
  });
  await page.route("**/api/v1/festivals/2/seasons?*", (r) =>
    r.fulfill({ json: pageResult([]) }),
  );
  await page.goto(harness);
  await page.getByRole("button", { name: "First festival" }).click();
  await page.getByRole("button", { name: "Second festival" }).click();
  await expect(page.getByText("No season schedule is available yet.")).toBeVisible();
  const response = page.waitForResponse((r) => r.url().includes("/festivals/1/seasons"));
  release();
  await response;
  await expect(page.getByLabel("Festival season")).toHaveCount(0);
});
