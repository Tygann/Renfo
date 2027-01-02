import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";
const friend = {
  id: "00000000-0000-4000-8000-000000000002",
  username: "Faire Friend",
  status: "friend",
};
async function openAccount(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubMobileApp(page, { standaloneApp: true });
  await page.route("**/src/lib/auth.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
 const session={user:{id:"owner",email:"owner@example.invalid"},access_token:"fixture-token"};
 export const isAuthConfigured=()=>true;export const getCurrentSession=async()=>session;
 export const getCurrentProfile=async()=>({username:"Fixture",role:"user"});export const onAuthStateChange=()=>{};
 export const signInWithPassword=async()=>{};export const signOut=async()=>{};export const signUpWithPassword=async()=>{};
 export const updateCurrentAvatar=async()=>{};export const updateCurrentProfile=async()=>{};export const updateCurrentPassword=async()=>{};export const updateCurrentEmail=async()=>{};
 `,
    }),
  );
  await page.route("**/api/festival-badges", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/friends", (r) =>
    r.fulfill({
      json:
        r.request().postDataJSON().op === "availability"
          ? { enabled: true }
          : { people: [friend], blocked: [] },
    }),
  );
  await page.route("**/api/guilds", (r) => r.fulfill({ json: {} }));
  await page.goto("/");
  await page.locator("#accountOpenBtn").click();
  await page.getByRole("button", { name: "Open account", exact: true }).click();
}
test("Faire Profile explicit sharing, exact retry and immediate stop through Account", async ({
  page,
}) => {
  test.setTimeout(45000);
  let profile = {
      revision: 0,
      persona: "",
      interests: "",
      homeFaire: null,
      favoriteFaires: [],
      shareProfile: false,
      shareVisitHistory: false,
    },
    first = null,
    writes = 0;
  await page.route("**/api/social-profile", (r) => {
    const b = r.request().postDataJSON();
    expect(r.request().headers().authorization).toBe("Bearer fixture-token");
    if (b.op === "read") return r.fulfill({ json: { profile } });
    if (b.op === "save") {
      writes++;
      first ??= b.requestId;
      expect(b.requestId).toBe(first);
      expect(b.revision).toBe(0);
      expect(b.persona).toBe("Fixture Baron");
      expect(b.shareProfile).toBe(true);
      expect(b.shareVisitHistory).toBe(true);
      profile = {
        ...profile,
        revision: 1,
        persona: b.persona,
        shareProfile: true,
        shareVisitHistory: true,
      };
      if (writes === 1)
        return r.fulfill({ status: 503, json: { message: "Fixture save interrupted" } });
      return r.fulfill({ json: { profile } });
    }
    if (b.op === "hide") {
      profile = {
        ...profile,
        revision: 2,
        shareProfile: false,
        shareVisitHistory: false,
      };
      return r.fulfill({ json: { profile } });
    }
    return r.fulfill({ status: 599, json: {} });
  });
  await openAccount(page);
  await page
    .locator("#settingsAccountView")
    .getByRole("button", { name: "Faire Profile", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Faire Profile" });
  const sharing = dialog.getByRole("checkbox", { name: "Share Profile with Friends" }),
    visits = dialog.getByRole("checkbox", { name: "Share Visit History" });
  await expect(sharing).not.toBeChecked();
  await expect(visits).toBeDisabled();
  await dialog.getByLabel("Faire Name or Persona").fill("Fixture Baron");
  await sharing.check();
  await visits.check();
  await dialog.getByRole("button", { name: "Save Profile" }).click();
  await expect(dialog.getByText("Fixture save interrupted")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Save Profile" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Retry same update" }).click();
  await expect(dialog.getByText("Profile saved.")).toBeVisible();
  await expect(sharing).toBeChecked();
  await expect(visits).toBeChecked();
  expect(writes).toBe(2);
  await dialog.getByRole("button", { name: "Stop Sharing Now" }).click();
  await expect(dialog.getByText("Sharing stopped.")).toBeVisible();
  await expect(sharing).not.toBeChecked();
  await expect(visits).not.toBeChecked();
  await expect(dialog.getByLabel("Faire Name or Persona")).toHaveValue("Fixture Baron");
});
test("friend profile clears minimized historical details when access is revoked", async ({
  page,
}) => {
  test.setTimeout(45000);
  let denied = false,
    reads = 0;
  await page.route("**/api/social-profile", (r) => {
    const b = r.request().postDataJSON();
    expect(b.op).toBe("friend");
    expect(b.targetId).toBe(friend.id);
    reads++;
    return denied
      ? r.fulfill({ status: 404, json: { message: "This profile is unavailable." } })
      : r.fulfill({
          json: {
            profile: {
              revision: 1,
              persona: "Fixture Baron",
              interests: "Music",
              homeFaire: null,
              favoriteFaires: [],
              visits: [{ id: 7, name: "Historical Faire", year: 2025 }],
            },
          },
        });
  });
  await openAccount(page);
  await page
    .locator("#settingsAccountView")
    .getByRole("button", { name: "Friends", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Friends" });
  await dialog
    .getByRole("button", { name: "View Faire Profile of Faire Friend" })
    .click();
  const card = dialog.getByRole("region", { name: "Friend Faire Profile" });
  await expect(card.getByText("Fixture Baron")).toBeVisible();
  await expect(card.getByText("Historical Faire · 2025")).toBeVisible();
  denied = true;
  await card.getByRole("button", { name: "Refresh Profile" }).click();
  await expect(card.getByText("This profile is unavailable.")).toBeVisible();
  await expect(card.getByText("Fixture Baron")).toHaveCount(0);
  expect(reads).toBe(2);
});
