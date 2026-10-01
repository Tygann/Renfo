import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";

test("email changes retry safely and retain the current email until confirmation", async ({
  page,
}) => {
  await stubMobileApp(page);
  await page.route("**/src/lib/auth.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
      const session = { user: { id: "owner", email: "owner@example.com" }, access_token: "token" };
      let requests = 0;
      export const isAuthConfigured = () => true;
      export const getCurrentSession = async () => session;
      export const getCurrentProfile = async () => ({ username: "Tester", role: "user" });
      export const onAuthStateChange = (callback) => {
        window.addEventListener("test-auth-update", () => callback(session));
      };
      export const signInWithPassword = async () => {};
      export const signOut = async () => {};
      export const signUpWithPassword = async () => {};
      export const updateCurrentAvatar = async () => {};
      export const updateCurrentProfile = async () => {};
      export const updateCurrentPassword = async () => { throw new Error("Password should remain unchanged"); };
      export const updateCurrentEmail = async (email, owner) => {
        if (email !== "new@example.com" || owner !== "owner") throw new Error("Wrong email or account");
        if (++requests === 1) throw new Error("Email change unavailable");
      };
    `,
    }),
  );
  await page.goto("/");
  await page.locator("#accountOpenBtn").click();
  await page.getByRole("button", { name: "Open account", exact: true }).click();
  await page.getByRole("button", { name: "Edit account", exact: true }).click();
  await page.locator("#accountEmail").fill("New@Example.com");
  const save = page.getByRole("button", { name: "Save account changes", exact: true });
  await save.click();
  await expect(page.locator("#authStatus")).toHaveText("Email change unavailable");
  await expect(page.locator("#accountEmail")).toHaveValue("New@Example.com");
  await save.click();
  await expect(page.locator("#authStatus")).toContainText("Email change requested.");
  await expect(page.locator("#authUserEmail")).toHaveText("owner@example.com");
  await page.evaluate(() => {
    globalThis.dispatchEvent(new Event("test-auth-update"));
    return new Promise((resolve) =>
      globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(resolve)),
    );
  });
  await expect(page.locator("#authStatus")).toContainText("Email change requested.");
});

for (const viewport of [
  { width: 1280, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`password setup validates, retries, and clears private inputs at ${viewport.width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    await stubMobileApp(page);
    await page.route("**/src/lib/auth.js", (route) =>
      route.fulfill({
        contentType: "text/javascript",
        body: `
          let session = { user: { id: "owner", email: "owner@example.com" }, access_token: "token" };
          let updates = 0;
          export const isAuthConfigured = () => true;
          export const getCurrentSession = async () => session;
          export const getCurrentProfile = async () => ({ username: "Tester", role: "user" });
          export const onAuthStateChange = () => {};
          export const signInWithPassword = async () => {};
          export const signOut = async () => { session = null; };
          export const signUpWithPassword = async () => {};
          export const updateCurrentAvatar = async () => {};
      export const updateCurrentProfile = async () => {};
    export const updateCurrentEmail = async () => {};
          export const updateCurrentPassword = async () => {
            updates++;
            if (updates === 1) throw new Error("Reauthentication required");
          };
        `,
      }),
    );
    await page.goto("/");
    await page.locator("#accountOpenBtn").click();
    await page.getByRole("button", { name: "Open account", exact: true }).click();
    await expect(page.locator("#accountNewPassword")).toBeHidden();
    await page.getByRole("button", { name: "Edit account", exact: true }).click();
    await page.screenshot({ path: testInfo.outputPath("edit-account.png") });
    const password = page.getByLabel("New password", { exact: true });
    const confirmation = page.getByLabel("Confirm password", { exact: true });
    const save = page.getByRole("button", { name: "Save account changes", exact: true });
    await password.fill("example-password");
    await confirmation.fill("different-password");
    await save.click();
    await expect(page.locator("#authStatus")).toHaveText("Passwords do not match.");
    await expect(confirmation).toBeFocused();
    await confirmation.fill("example-password");
    await save.click();
    await expect(page.locator("#authStatus")).toHaveText("Reauthentication required");
    await save.click();
    await expect(page.locator("#authStatus")).toContainText("Password saved.");
    await expect(password).toHaveValue("");
    await expect(confirmation).toHaveValue("");
    await page.getByRole("button", { name: "Edit account", exact: true }).click();
    await password.fill("unsaved-password");
    await confirmation.fill("unsaved-password");
    await page.locator("#settingsAccountBackBtn").click();
    await page.locator("#authSignOutBtn").click();
    await expect(page.locator("#authEmail")).toBeVisible();
    await expect(password).toHaveValue("");
    await expect(confirmation).toHaveValue("");
    await expect(page.locator("#authStatus")).toHaveText("Signed out.");
  });
}
