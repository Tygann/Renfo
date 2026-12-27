import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";

test("signed-out account clears React monitor history and ignores delayed previous-account audits", async ({
  page,
}) => {
  await stubMobileApp(page);
  await page.route("**/src/lib/auth.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
 let session={user:{id:"old-admin",email:"test@example.com"},access_token:"fixture-token"};
 export const isAuthConfigured=()=>true;
 export const getCurrentSession=async()=>session;
 export const getCurrentProfile=async()=>({username:"Tester",role:"admin"});
 export const onAuthStateChange=()=>{};
 export const signInWithPassword=async()=>{};
 export const signOut=async()=>{session=null;};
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
  await page.route("**/api/v1/**schedule-submissions*", (route) =>
    route.fulfill({ json: { items: [], nextOffset: null } }),
  );
  await page.route("**/api/admin/monitoring/progress", (route) =>
    route.fulfill({ json: { run: null } }),
  );
  let release, started;
  const requestStarted = new Promise((resolve) => {
    started = resolve;
  });
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("**/api/admin/monitoring/audits", async (route) => {
    started();
    await gate;
    await route.fulfill({
      json: {
        audits: [
          {
            id: "old-audit",
            outcome: "open",
            open: true,
            ready: true,
            checked: 4,
            total: 8,
            startedAt: "2026-12-01",
          },
        ],
      },
    });
  });
  await page.goto("/");
  await page.locator("#accountOpenBtn").click();
  await page.locator("#settingsMonitorOpenBtn").click();
  await requestStarted;
  await page.locator("#settingsMonitorBackBtn").click();
  await page.getByRole("button", { name: "Open account", exact: true }).click();
  await page.locator("#authSignOutBtn").click();
  await expect(page.locator("#authEmail")).toBeVisible();
  const response = page.waitForResponse((url) =>
    url.url().endsWith("/api/admin/monitoring/audits"),
  );
  release();
  await (await response).finished();
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(resolve)),
      ),
  );
  await expect(page.locator("#reviewMonitorRunList [data-run-kind]")).toHaveCount(0);
  await expect(page.locator("#reviewMonitorPanel")).toBeHidden();
  await page.locator("#settingsAccountBackBtn").click();
  await expect(page.locator("#settingsMonitorOpenBtn")).toBeHidden();
});
