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
    let searches = 0;
    let discoverable = false;
    let searchErrors = 0;
    const other = {
      ...bob,
      id: "00000000-0000-4000-8000-000000000009",
      username: "Faire Other",
    };
    await page.route("**/api/friends", async (route) => {
      const body = route.request().postDataJSON();
      expect(route.request().headers().authorization).toBe("Bearer fixture-token");
      expect(body).not.toHaveProperty("location");
      if (body.op === "availability") return route.fulfill({ json: { enabled: true } });
      if (body.op === "discoverability") return route.fulfill({ json: { discoverable } });
      if (body.op === "set_discoverability") {
        expect(typeof body.discoverable).toBe("boolean");
        discoverable = body.discoverable;
        return route.fulfill({ json: { discoverable } });
      }
      if (body.op === "search") {
        searches++;
        const q = body.username.trim().toLowerCase();
        expect(q.length).toBeGreaterThanOrEqual(1);
        if (q === "err" && searchErrors++ === 0)
          return route.fulfill({
            status: 503,
            json: { message: "Fixture search unavailable" },
          });
        if (q === "fa") await new Promise((resolve) => setTimeout(resolve, 150));
        const candidates = [bob, other].filter((p) =>
          p.username.toLowerCase().startsWith(q),
        );
        return route.fulfill({ json: { candidates } });
      }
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
    await dialog.getByText("Friend Discovery", { exact: true }).click();
    const discovery = dialog.getByRole("checkbox", { name: "Allow username search" });
    await expect(discovery).not.toBeChecked();
    await discovery.click();
    await expect(discovery).toBeChecked();
    await discovery.click();
    await expect(discovery).not.toBeChecked();
    await dialog.getByText("Friend Discovery", { exact: true }).click();
    const username = dialog.getByRole("searchbox", { name: "Username", exact: true });
    await username.fill("F");
    await expect(
      dialog.getByRole("button", { name: "Search", exact: true }),
    ).toBeEnabled();
    await expect(
      dialog.getByRole("button", { name: "Add Friend Faire Other" }),
    ).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "Add Friend Faire Friend" }),
    ).toBeVisible();
    expect(searches).toBe(1);
    await username.fill("   ");
    await expect(
      dialog.getByRole("button", { name: "Search", exact: true }),
    ).toBeDisabled();
    await expect(
      dialog.getByRole("button", { name: "Add Friend Faire Other" }),
    ).toHaveCount(0);
    await username.fill("Fa");
    await expect.poll(() => searches).toBe(2);
    await username.fill("zz");
    await expect(dialog.getByText("No matching usernames.")).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "Add Friend Faire Other" }),
    ).toHaveCount(0);
    await username.fill("err");
    await expect(dialog.getByRole("alert")).toContainText("Fixture search unavailable");
    await dialog.getByRole("button", { name: "Retry search" }).click();
    await expect(dialog.getByText("No matching usernames.")).toBeVisible();
    await username.fill("Faire Friend");
    await dialog.getByRole("button", { name: "Search", exact: true }).click();
    await expect(
      dialog.getByRole("button", { name: "Add Friend Faire Other" }),
    ).toHaveCount(0);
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

test("friend links are explicit, scoped, revocable and retry the same request", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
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
  const token = "a".repeat(32);
  let writes = 0,
    receipt,
    issued,
    people = [],
    previews = 0;
  await page.route("**/api/friends", async (route) => {
    const body = route.request().postDataJSON();
    expect(route.request().headers().authorization).toBe("Bearer fixture-token");
    const timing = {
      serverNow: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 300000).toISOString(),
    };
    if (body.op === "availability") return route.fulfill({ json: { enabled: true } });
    if (body.op === "discoverability")
      return route.fulfill({ json: { discoverable: false } });
    if (body.op === "issue_link") {
      expect(body.linkToken).toMatch(/^[a-f0-9]{32}$/);
      issued = body.linkToken;
      return route.fulfill({ json: timing });
    }
    if (body.op === "revoke_link") {
      issued = undefined;
      return route.fulfill({ json: { revoked: true } });
    }
    if (body.op === "preview_link") {
      previews++;
      if (body.linkToken !== token)
        return route.fulfill({ status: 404, json: { message: "Fixture expired link" } });
      return route.fulfill({ json: { ...timing, candidate: bob } });
    }
    if (body.op === "request_link") {
      expect(body.linkToken).toBe(token);
      expect(body.targetId).toBe(bob.id);
      expect(body).not.toHaveProperty("username");
      expect(body).not.toHaveProperty("location");
      writes++;
      receipt ??= body.requestId;
      expect(body.requestId).toBe(receipt);
      people = [{ ...bob, status: "outgoing" }];
      if (writes === 1)
        return route.fulfill({
          status: 503,
          json: { message: "Fixture request interrupted" },
        });
    }
    return route.fulfill({ json: { people, blocked: [] } });
  });
  await page.goto("/#friend=" + token);
  const dialog = page.getByRole("dialog", { name: "Friends" });
  const links = dialog.getByRole("region", { name: "Friend Links" });
  await expect(links).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");
  expect(previews).toBe(0);
  expect(writes).toBe(0);
  await expect(links.getByLabel("Friend link", { exact: true })).toHaveValue(
    "https://web.renfo.app/#friend=" + token,
  );
  await page.evaluate(() => {
    globalThis.location.hash = "#friend=" + "c".repeat(32);
  });
  await expect(links.getByLabel("Friend link", { exact: true })).toHaveValue(
    "https://web.renfo.app/#friend=" + "c".repeat(32),
  );
  expect(new URL(page.url()).hash).toBe("");
  expect(previews).toBe(0);
  expect(writes).toBe(0);
  await page.evaluate(() => globalThis.dispatchEvent(new Event("pagehide")));
  await expect(links.getByLabel("Friend link", { exact: true })).toHaveValue("");
  await links.getByRole("button", { name: "Generate Friend Link" }).click();
  await expect(links.getByLabel("Share Friend Link")).toHaveValue(
    new RegExp("^https://web\\.renfo\\.app/#friend=[a-f0-9]{32}$"),
  );
  expect(issued).toBeTruthy();
  await links.getByRole("button", { name: "Revoke Friend Link" }).click();
  await expect(links.getByLabel("Share Friend Link")).toHaveCount(0);
  expect(issued).toBeUndefined();
  const input = links.getByLabel("Friend link", { exact: true });
  await input.fill("https://example.invalid/#friend=" + token);
  await expect(links.getByRole("button", { name: "Preview Friend" })).toBeDisabled();
  await input.fill("https://web.renfo.app/#friend=" + "b".repeat(32));
  await links.getByRole("button", { name: "Preview Friend" }).click();
  await expect(links.getByRole("alert")).toContainText("Fixture expired link");
  await input.fill("https://web.renfo.app/#friend=" + token);
  await links.getByRole("button", { name: "Preview Friend" }).click();
  await expect(links.getByText(bob.username)).toBeVisible();
  expect(writes).toBe(0);
  await links.getByRole("button", { name: "Add Friend" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Fixture request interrupted");
  await dialog.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(
    dialog.getByRole("button", { name: "Cancel request Faire Friend" }),
  ).toBeVisible();
  expect(writes).toBe(2);
});
