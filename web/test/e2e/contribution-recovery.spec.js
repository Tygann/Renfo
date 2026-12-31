import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";

test("actual Add New Festival resumes one keyed create and only the remaining attachment after reload", async ({
  page,
}) => {
  test.setTimeout(45000);
  await stubMobileApp(page, { standaloneApp: true });
  await page.route("**/src/lib/auth.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
  const session={user:{id:"fixture-owner",email:"owner@example.invalid"},access_token:"fixture-token"};
  export const isAuthConfigured=()=>true; export const getCurrentSession=async()=>session;
  export const getCurrentProfile=async()=>({username:"Fixture",role:"user"}); export const onAuthStateChange=()=>{};
  export const signInWithPassword=async()=>{}; export const signOut=async()=>{}; export const signUpWithPassword=async()=>{};
  export const updateCurrentAvatar=async()=>{}; export const updateCurrentProfile=async()=>{}; export const updateCurrentPassword=async()=>{}; export const updateCurrentEmail=async()=>{};
  `,
    }),
  );
  await page.route("**/api/festival-badges", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/friends", (r) => r.fulfill({ json: { enabled: true } }));
  const keys = [],
    payloads = [],
    uploaded = [];
  await page.route("**/api/festival-creates", async (route) => {
    const key = route.request().headers()["idempotency-key"];
    expect(key).toMatch(/^[0-9a-f-]{36}$/i);
    expect(route.request().headers().authorization).toBe("Bearer fixture-token");
    keys.push(key);
    payloads.push(route.request().postDataJSON());
    if (keys.length === 1) return route.abort();
    return route.fulfill({ json: { id: key, status: "pending" } });
  });
  await page.route("**/api/festival-creates/*/assets", async (route) => {
    const body = route.request().postData();
    const type = /name="assetType"\r\n\r\n(logo|map)/.exec(body)?.[1];
    expect(type).toBeTruthy();
    expect(route.request().url()).toContain(keys[0]);
    uploaded.push(type);
    if (uploaded.length === 2)
      return route.fulfill({ status: 503, json: { message: "Fixture interrupted map" } });
    return route.fulfill({
      json: {
        assetType: type,
        status: "uploaded",
        previewPath: `/api/submission-assets/create/${keys[0]}/${type}`,
      },
    });
  });
  async function open() {
    await page.locator("#accountOpenBtn").click();
    await page.locator("#settingsNewFestivalOpenBtn").click();
    await expect(page.locator("#settingsNewFestivalTitle")).toBeVisible();
  }
  await page.goto("/");
  await open();
  await page.locator("#newFestivalName").fill("Fictional faire recovery");
  await page.locator("#newFestivalAddress").fill("123 Fixture Lane");
  await page.locator("#newFestivalCity").fill("Fixture City");
  await page.locator("#newFestivalState").selectOption("TX");
  await page.locator("#newFestivalZip").fill("78201");
  const buffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  await page
    .locator("#newFestivalLogoFile")
    .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer });
  await page
    .locator("#newFestivalMapFile")
    .setInputFiles({ name: "map.png", mimeType: "image/png", buffer });
  await page.locator("#newFestivalSubmitBtn").click();
  await expect(page.locator("#newFestivalRecoveryStatus")).toContainText(
    "result has not been confirmed",
  );
  await expect(page.locator("#newFestivalForm")).toBeHidden();
  await page.reload();
  await open();
  await expect(page.locator("#newFestivalResume")).toBeVisible();
  await expect(page.locator("#newFestivalForm")).toBeHidden();
  await page.locator("#newFestivalResume").click();
  await expect(page.locator("#newFestivalRecoveryStatus")).toContainText(
    "1 selected file(s) remaining",
  );
  expect(keys).toEqual([keys[0], keys[0]]);
  expect(payloads[1]).toEqual(payloads[0]);
  await expect(page.locator("#newFestivalForm")).toBeHidden();
  await page.reload();
  await open();
  await expect(page.locator("#newFestivalResume")).toBeVisible();
  await expect(page.locator("#newFestivalForm")).toBeHidden();
  await page.locator("#newFestivalResume").click();
  await expect(page.locator("#newFestivalForm")).toBeVisible();
  await expect(page.locator("#newFestivalRecovery")).toBeHidden();
  expect(keys).toHaveLength(2);
  expect(uploaded).toEqual(["logo", "map", "map"]);
});
