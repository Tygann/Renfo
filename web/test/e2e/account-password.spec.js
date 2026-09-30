import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";

for (const viewport of [
  { width: 1280, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`password setup validates, retries, and clears private inputs at ${viewport.width}px`, async ({
    page,
  }) => {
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
          export const updateCurrentProfile = async () => {};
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
    await page.getByText("Set or Change Password", { exact: true }).click();
    const password = page.getByLabel("New password", { exact: true });
    const confirmation = page.getByLabel("Confirm password", { exact: true });
    const save = page.getByRole("button", { name: "Save Password", exact: true });
    await password.fill("example-password");
    await confirmation.fill("different-password");
    await save.click();
    await expect(page.locator("#accountPasswordStatus")).toHaveText(
      "Passwords do not match.",
    );
    await expect(confirmation).toBeFocused();
    await confirmation.fill("example-password");
    await save.click();
    await expect(page.locator("#accountPasswordStatus")).toHaveText(
      "Reauthentication required",
    );
    await save.click();
    await expect(page.locator("#accountPasswordStatus")).toContainText("Password saved.");
    await expect(password).toHaveValue("");
    await expect(confirmation).toHaveValue("");
    await password.fill("unsaved-password");
    await confirmation.fill("unsaved-password");
    await page.locator("#authSignOutBtn").click();
    await expect(page.locator("#authEmail")).toBeVisible();
    await expect(password).toHaveValue("");
    await expect(confirmation).toHaveValue("");
    await expect(page.locator("#accountPasswordStatus")).toBeHidden();
  });
}
