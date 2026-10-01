import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";

test("a delayed pending-count response cannot repopulate Settings after sign-out", async ({
  page,
}) => {
  await stubMobileApp(page);
  await page.route("**/src/lib/auth.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
    let session = { user: { id: "reviewer", email: "test@example.com" }, access_token: "token" };
    export const isAuthConfigured = () => true;
    export const getCurrentSession = async () => session;
    export const getCurrentProfile = async () => ({ username: "Tester", role: "admin" });
    export const onAuthStateChange = () => {};
    export const signInWithPassword = async () => {};
    export const signOut = async () => { session = null; };
    export const signUpWithPassword = async () => {};
    export const updateCurrentAvatar = async () => {};
      export const updateCurrentProfile = async () => {};
    export const updateCurrentEmail = async () => {};
    export const updateCurrentPassword = async () => {};
  `,
    }),
  );
  let release;
  let started;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const requested = new Promise((resolve) => {
    started = resolve;
  });
  await page.route("**/api/admin/festival-edits?*", async (route) => {
    started();
    await gate;
    await route.fulfill({
      json: [{ id: "old", status: "pending", createdAt: "2026-01-01" }],
    });
  });
  await page.route("**/api/admin/festival-creates?*", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/api/v1/**schedule-submissions**", (route) =>
    route.fulfill({ json: { items: [], nextOffset: null } }),
  );
  await page.goto("/");
  await page.locator("#accountOpenBtn").click();
  await requested;
  await page.getByRole("button", { name: "Open account", exact: true }).click();
  await page.locator("#authSignOutBtn").click();
  await expect(page.locator("#authEmail")).toBeVisible();
  const response = page.waitForResponse((url) =>
    url.url().includes("/api/admin/festival-edits?"),
  );
  release();
  await (await response).finished();
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(resolve)),
      ),
  );
  await expect(page.locator("#settingsReviewPendingCount")).toHaveText("0");
  await page.locator("#settingsAccountBackBtn").click();
  await expect(page.locator("#settingsReviewOpenBtn")).toBeHidden();
});
