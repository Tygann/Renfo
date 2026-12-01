import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";

test("monitor disclosures keep leads out of the pending queue and link new proposals", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await stubMobileApp(page);
  await page.route("**/src/lib/auth.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
        export const isAuthConfigured = () => true;
        export const getCurrentSession = async () => ({ user: { id: "reviewer" }, access_token: "test" });
        export const getCurrentProfile = async () => ({ username: "Reviewer", role: "editor" });
        export const onAuthStateChange = () => {};
        export const signInWithPassword = () => {};
        export const signOut = () => {};
        export const signUpWithPassword = () => {};
        export const updateCurrentAvatar = () => {};
        export const updateCurrentProfile = () => {};
        export const updateCurrentPassword = () => {};
        export const updateCurrentEmail = () => {};
      `,
    }),
  );
  const proposal = {
    id: "new-proposal",
    status: "pending",
    proposedChanges: { name: "Verified Faire" },
  };
  let submitted = false;
  let batchStarted = false;
  let batchResumed = false;
  const batchId = "784773be-829e-4d38-a30d-a75317d890c4";
  await page.route("**/api/admin/festival-edits?*", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/api/admin/festival-creates?*", (route) =>
    route.fulfill({ json: submitted ? [proposal] : [] }),
  );
  await page.route("**/api/v1/admin/schedule-submissions*", (route) =>
    route.fulfill({ json: { items: [] } }),
  );
  await page.route("**/api/admin/monitoring/progress", (route) =>
    route.fulfill({
      json: {
        run: batchStarted
          ? {
              id: batchId,
              complete: batchResumed ? 3 : 1,
              total: 3,
              queued: batchResumed ? 0 : 2,
              running: 0,
              blocked: 0,
              finishedAt: batchResumed ? "2026-12-01" : null,
              festivalTotal: 2,
              festivalSettled: batchResumed ? 2 : 1,
              proposalIds: [],
            }
          : { complete: 1, total: 1, blocked: 0, finishedAt: "2026-11-30" },
      },
    }),
  );
  await page.route("**/api/admin/monitoring/run", (route) => {
    batchStarted = true;
    return route.fulfill({ status: 202, json: { batch: { id: batchId } } });
  });
  await page.route(`**/api/admin/monitoring/run?batch=${batchId}`, (route) => {
    batchResumed = true;
    return route.fulfill({ status: 202, json: { batch: { id: batchId } } });
  });
  await page.route("**/api/admin/monitoring/run?mode=discovery", (route) => {
    if (submitted)
      return route.fulfill({
        json: { discovery: { outcome: "submitted_for_review", proposalId: proposal.id } },
      });
    submitted = true;
    return route.fulfill({
      json: {
        discovery: {
          outcome: "leads_need_verification",
          leads: [
            {
              name: "Unverified Faire",
              city: "Austin",
              state: "TX",
              url: "https://example.com/faire",
            },
          ],
          directories: [{ name: "Directory", status: "checked" }],
        },
      },
    });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Open settings", exact: true }).click();
  await page.locator("#settingsReviewOpenBtn").click();
  const menu = page.getByRole("button", { name: "Review options" });
  const find = page.getByRole("button", { name: "Find New Festivals" });
  await expect(page.locator("#reviewMonitorPanel")).toBeHidden();
  await expect(find).toBeHidden();
  await menu.click();
  await expect(
    page.getByRole("button", { name: "Check for Festival Updates" }),
  ).toBeVisible();
  await find.click();
  await expect(find).toBeHidden();
  await expect(page.locator("#reviewMonitorResult")).toHaveText(
    "1 lead needs verification · 1 directory checked",
  );
  const link = page.getByRole("link", { name: /Unverified Faire/ });
  await expect(link).toBeHidden();
  await page.getByText("View 1 lead", { exact: true }).click();
  await expect(link).toBeVisible();
  await expect(page.locator("#reviewList")).not.toContainText("Unverified Faire");

  await menu.click();
  await find.click();
  await expect(page.locator("#reviewMonitorResult")).toHaveText(
    "1 proposal ready for review",
  );
  await expect(link).toBeHidden();
  await page.getByRole("button", { name: "View proposal" }).click();
  await expect(page.locator('[data-submission-id="new-proposal"]')).toBeFocused();

  await menu.click();
  await page.getByRole("button", { name: "Check for Festival Updates" }).click();
  await expect(page.locator("#reviewMonitorResult")).toHaveText(
    "2 of 2 festivals processed",
  );
  expect(batchResumed).toBe(true);
});
