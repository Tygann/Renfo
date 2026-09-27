import { expect, test } from "@playwright/test";

test("retains existing opening IDs and reuses the request key after an uncertain response", async ({
  page,
}, testInfo) => {
  await page.route("**/api/v1/festivals/1/seasons?*", (route) =>
    route.fulfill({
      json: {
        scheduleVersion: 4,
        items: [
          {
            id: "10000000-0000-4000-8000-000000000001",
            label: "2027 season",
            year: 2027,
            start_date: "2027-10-02",
            end_date: "2027-10-02",
            date_status: "confirmed",
            event_status: "scheduled",
            schedule_completeness: "partial",
            timezone: "America/Chicago",
          },
        ],
        nextOffset: null,
      },
    }),
  );
  await page.route("**/api/v1/seasons/*/dates?*", (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: 17,
            start_date: "2027-10-02",
            end_date: "2027-10-02",
            opening_time: null,
            closing_time: null,
            last_entry_time: null,
            event_type: "general_admission",
            event_status: "scheduled",
            admission_type: "unknown",
          },
        ],
        nextOffset: null,
      },
    }),
  );
  const requests = [];
  await page.route("**/api/v1/schedule-submissions", async (route) => {
    requests.push({
      key: route.request().headers()["idempotency-key"],
      body: route.request().postDataJSON(),
    });
    await route.fulfill(
      requests.length === 1
        ? { status: 503, json: { error: "schedule_service_unavailable" } }
        : { json: { id: "saved" } },
    );
  });
  await page.goto("/test/e2e/fixtures/schedule-ui-harness.html");
  await page.getByRole("button", { name: "Edit schedule" }).click();
  await page
    .locator("[data-season]")
    .selectOption("10000000-0000-4000-8000-000000000001");
  await expect(page.getByText("Existing opening #17")).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove opening" })).toHaveCount(0);
  await page.locator('[data-field="status"]').selectOption("cancelled");
  await page
    .getByLabel("Official announcement URL")
    .fill("https://example.org/announcement");
  await page.getByLabel("Announcement excerpt").fill("The October 2 event is cancelled.");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("dialog")).toBeVisible();
  const bounds = await page.getByRole("dialog").boundingBox();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
  await page.screenshot({
    path: testInfo.outputPath("schedule-editor-mobile.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(page.getByRole("status")).toContainText("Submission failed");
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(page.locator("#result")).toHaveText("Submitted");
  expect(requests[1]).toEqual(requests[0]);
  expect(requests[0].body.dates[0]).toMatchObject({
    id: 17,
    status: "cancelled",
    openingTime: null,
  });
  expect(requests[0].body.expectedVersion).toBe(4);
});
