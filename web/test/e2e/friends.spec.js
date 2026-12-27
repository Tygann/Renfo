import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";
const bob = {
  id: "00000000-0000-4000-8000-000000000002",
  username: "Faire Friend",
  status: "none",
  avatar_url: null,
};
for (const viewport of [
  { width: 390, height: 844 },
  { width: 951, height: 669 },
]) {
  test(`Friends account and map entry, retry and no location access at ${viewport.width}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await stubMobileApp(page, { standaloneApp: true });
    await page.route("**/src/lib/auth.js", (route) =>
      route.fulfill({
        contentType: "text/javascript",
        body: `
      const session={user:{id:"owner",email:"owner@example.invalid"},access_token:"fixture-token"};
      export const isAuthConfigured=()=>true; export const getCurrentSession=async()=>session;
      export const getCurrentProfile=async()=>({username:"Fixture",role:"user"}); export const onAuthStateChange=()=>{};
      export const signInWithPassword=async()=>{}; export const signOut=async()=>{}; export const signUpWithPassword=async()=>{};
      export const updateCurrentAvatar=async()=>{}; export const updateCurrentProfile=async()=>{}; export const updateCurrentPassword=async()=>{}; export const updateCurrentEmail=async()=>{};
    `,
      }),
    );
    await page.route("**/api/meetups", (route) =>
      route.fulfill({
        json: { groups: [], invitations: [], serverNow: new Date().toISOString() },
      }),
    );
    await page.route("**/api/festival-badges", (route) => route.fulfill({ json: [] }));
    let writes = 0;
    let firstId;
    let people = [];
    let blocked = [];
    await page.route("**/api/friends", async (route) => {
      const body = route.request().postDataJSON();
      expect(route.request().headers().authorization).toBe("Bearer fixture-token");
      expect(body).not.toHaveProperty("location");
      if (body.op === "availability") return route.fulfill({ json: { enabled: true } });
      if (body.op === "lookup") return route.fulfill({ json: { candidate: bob } });
      if (body.op === "request") {
        expect(body.targetId).toBe(bob.id);
        expect(body.username).toBe(bob.username);
        writes++;
        firstId ??= body.requestId;
        expect(body.requestId).toBe(firstId);
        people = [{ ...bob, status: "outgoing" }];
        if (writes === 1)
          return route.fulfill({
            status: 503,
            json: { message: "Fixture connection interrupted" },
          });
      }
      if (body.op === "block") {
        expect(body.targetId).toBe(bob.id);
        expect(body).not.toHaveProperty("username");
        people = [];
        blocked = [{ ...bob, status: "blocked" }];
      }
      return route.fulfill({ json: { people, blocked } });
    });
    await page.goto("/");
    await page.locator("#accountOpenBtn").click();
    await page.getByRole("button", { name: "Open account", exact: true }).click();
    await page
      .locator("#settingsAccountView")
      .getByRole("button", { name: "Friends", exact: true })
      .click();
    const dialog = page.getByRole("dialog", { name: "Friends" });
    await expect(dialog.getByText("No friends yet.")).toBeVisible();
    await dialog.getByLabel("Username").fill("Faire Friend");
    await dialog.getByRole("button", { name: "Search" }).click();
    await dialog.getByRole("button", { name: "Add Friend Faire Friend" }).click();
    await expect(dialog.getByRole("alert")).toContainText(
      "Fixture connection interrupted",
    );
    await dialog.getByRole("button", { name: "Retry" }).click();
    await expect(
      dialog.getByRole("button", { name: "Cancel request Faire Friend" }),
    ).toBeVisible();
    expect(writes).toBe(2);
    await dialog.getByRole("button", { name: "Block Faire Friend" }).click();
    await expect(
      dialog.getByRole("button", { name: "Unblock Faire Friend" }),
    ).toBeVisible();
    await dialog.getByRole("button", { name: "Close Friends" }).click();
    await expect(dialog).toBeHidden();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(page.locator("#authModal")).toBeHidden();
    await page.locator("#mapFriendsBtn").click();
    await expect(dialog.getByText("No active meetups.")).toBeVisible();
    await dialog.getByRole("button", { name: "Friends", exact: true }).click();
    await expect(
      dialog.getByRole("button", { name: "Unblock Faire Friend" }),
    ).toBeVisible();
  });
}

test("non-enrolled signed-in account cannot open or use Friends; deep link reports unavailability", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubMobileApp(page, { standaloneApp: true });
  await page.route("**/src/lib/auth.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
    const session={user:{id:"outside",email:"outside@example.invalid"},access_token:"outside-fixture-token"};
    export const isAuthConfigured=()=>true; export const getCurrentSession=async()=>session;
    export const getCurrentProfile=async()=>({username:"Outside",role:"user"}); export const onAuthStateChange=()=>{};
    export const signInWithPassword=async()=>{}; export const signOut=async()=>{}; export const signUpWithPassword=async()=>{};
    export const updateCurrentAvatar=async()=>{}; export const updateCurrentProfile=async()=>{}; export const updateCurrentPassword=async()=>{}; export const updateCurrentEmail=async()=>{};
  `,
    }),
  );
  await page.route("**/api/festival-badges", (r) => r.fulfill({ json: [] }));
  let availability = 0,
    dataCalls = 0;
  await page.route("**/api/friends", (r) => {
    if (r.request().postDataJSON().op === "availability") {
      availability++;
      return r.fulfill({ json: { enabled: false } });
    }
    dataCalls++;
    return r.fulfill({ status: 403, json: { message: "Unavailable" } });
  });
  await page.route("**/api/meetups", (r) => {
    dataCalls++;
    return r.fulfill({ status: 403, json: { message: "Unavailable" } });
  });
  await page.goto("/#meetup=" + "a".repeat(32));
  const dialog = page.getByRole("dialog", { name: "Friends" });
  await expect(
    dialog.getByText("Friends and meetups are not available for this account."),
  ).toBeVisible();
  await expect(page.locator("#mapFriendsBtn")).toBeHidden();
  expect(availability).toBeGreaterThan(0);
  expect(dataCalls).toBe(0);
  await dialog.getByRole("button", { name: "Close Friends" }).click();
  await page.locator("#accountOpenBtn").click();
  await page.getByRole("button", { name: "Open account", exact: true }).click();
  await expect(
    page
      .locator("#settingsAccountView")
      .getByRole("button", { name: "Friends", exact: true }),
  ).toHaveCount(0);
  expect(dataCalls).toBe(0);
});
