import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";

test("React schedule review refuses loading/stale versions and sends a single verified fixture approval", async ({
  page,
}) => {
  await stubMobileApp(page);
  await page.route("**/src/lib/auth.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
 export const isAuthConfigured=()=>true;
 export const getCurrentSession=async()=>({user:{id:"owner",email:"test@example.com"},access_token:"fixture-token"});
 export const getCurrentProfile=async()=>({username:"Tester",role:"admin"});
 export const onAuthStateChange=()=>{};
 export const signInWithPassword=async()=>{};
 export const signOut=async()=>{};
 export const signUpWithPassword=async()=>{};
 export const updateCurrentAvatar=async()=>{};
 export const updateCurrentProfile=async()=>{};
 export const updateCurrentEmail=async()=>{};
 export const updateCurrentPassword=async()=>{};
 `,
    }),
  );
  await page.route("**/api/admin/festival-edits?*", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/api/admin/festival-creates?*", (route) =>
    route.fulfill({ json: [] }),
  );
  const submission = {
    id: "fixture-schedule",
    festival_id: 1,
    status: "pending",
    created_at: "2026-12-01",
    submitted_by: "fixture",
    proposal: {
      seasonId: null,
      expectedVersion: 2,
      season: { label: "New Season", startDate: "2027-03-01", endDate: "2027-03-02" },
      dates: [{ startDate: "2027-03-01", openingTime: "12:00", closingTime: "18:00" }],
      evidence: [],
    },
  };
  let approvalCount = 0,
    version = 1,
    release;
  await page.route("**/api/v1/admin/schedule-submissions*", (route) =>
    route.fulfill({ json: { items: [submission], nextOffset: null } }),
  );
  await page.route(
    "**/api/v1/admin/schedule-submissions/fixture-schedule/approve",
    (route) => {
      approvalCount++;
      submission.status = "approved";
      return route.fulfill({ json: { status: "approved" } });
    },
  );
  await page.route("**/api/v1/festivals/1/seasons?*", async (route) => {
    if (version === 1)
      await new Promise((resolve) => {
        release = resolve;
      });
    await route.fulfill({
      json: { items: [], nextOffset: null, scheduleVersion: version },
    });
  });
  await page.goto("/");
  await page.locator("#accountOpenBtn").click();
  await page.locator("#settingsReviewOpenBtn").click();
  const card = page.locator("#reviewList .scheduleReview");
  await expect(card).toBeVisible();
  await expect(card.locator(".scheduleReviewChanges")).toHaveText(
    "Loading published schedule…",
  );
  await card.getByRole("button", { name: "Approve schedule" }).click();
  expect(approvalCount).toBe(0);
  await expect(page.locator("#reviewStatus")).toContainText("Refresh and review");
  await expect.poll(() => typeof release).toBe("function");
  release();
  await expect(card.locator(".scheduleReviewWarning")).toBeVisible();
  await card.getByRole("button", { name: "Approve schedule" }).click();
  expect(approvalCount).toBe(0);
  version = 2;
  await page.locator("[data-renfo-control=reviewMenuBtn]").click();
  await page.locator("#reviewRefreshBtn").click();
  await expect(card.locator(".scheduleReviewChanges")).toContainText("New New Season");
  await expect(card.locator(".scheduleReviewWarning")).toHaveCount(0);
  await card.getByRole("button", { name: "Approve schedule" }).click();
  await expect.poll(() => approvalCount).toBe(1);
});
