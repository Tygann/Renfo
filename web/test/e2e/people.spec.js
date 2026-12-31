import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";
import { mapkitStubScript } from "./fixtures/app-fixture-data.mjs";
const id = "00000000-0000-4000-8000-000000000002",
  rev = "00000000-0000-4000-8000-000000000004",
  next = "00000000-0000-4000-8000-000000000005";
async function fixture(page, { denied = false, live = true, delayStart = false } = {}) {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubMobileApp(page, { standaloneApp: true });
  await page.route("https://cdn.apple-mapkit.com/**", (r) =>
    r.fulfill({
      contentType: "application/javascript",
      body: mapkitStubScript.replace(
        "deselectAnnotation() {}",
        "deselectAnnotation() {} selectForTest(annotation) { for (const listener of listenerStore.get(this).get('select') || []) listener({annotation}); }",
      ),
    }),
  );
  await page.route("**/src/lib/auth.js", (r) =>
    r.fulfill({
      contentType: "text/javascript",
      body: `
  let session={user:{id:"owner",email:"owner@example.invalid"},access_token:"fixture-token"};
  export const isAuthConfigured=()=>true;export const getCurrentSession=async()=>session;export const getCurrentProfile=async()=>({username:"Fixture",role:"user"});export const onAuthStateChange=cb=>{globalThis.switchPeopleFixtureOwner=()=>{session={user:{id:"other-owner",email:"other@example.invalid"},access_token:"second-fixture-token"};return cb(session);};};export const signInWithPassword=async()=>{};export const signOut=async()=>{};export const signUpWithPassword=async()=>{};export const updateCurrentAvatar=async()=>{};export const updateCurrentProfile=async()=>{};export const updateCurrentPassword=async()=>{};export const updateCurrentEmail=async()=>{};
  `,
    }),
  );
  await page.route("**/api/festival-badges", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/friends", (r) =>
    r.fulfill({
      json:
        r.request().postDataJSON().op === "availability"
          ? { enabled: true, peopleEnabled: true }
          : { people: [], blocked: [] },
    }),
  );
  await page.route("**/api/meetups", (r) =>
    r.fulfill({
      json: {
        groups: [],
        invitations: [],
        serverNow: new Date().toISOString(),
      },
    }),
  );
  await page.addInitScript((denied) => {
    globalThis.peoplePositionRequests = 0;
    Object.defineProperty(navigator, "permissions", {
      configurable: true,
      value: {
        query: async () => ({
          get state() {
            return denied
              ? "denied"
              : globalThis.peoplePositionRequests
                ? "granted"
                : "prompt";
          },
          addEventListener() {},
          removeEventListener() {},
        }),
      },
    });
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition(success, error) {
          globalThis.peoplePositionRequests++;
          if (denied) error({ code: 1 });
          else
            success({
              coords: {
                latitude: 30.123456,
                longitude: -97.123456,
                accuracy: 50,
              },
              timestamp: Date.now(),
            });
        },
      },
    });
  }, denied);
  let releaseStart;
  const heldStart = new Promise((resolve) => {
    releaseStart = resolve;
  });
  let failRead = false;
  let outgoing = false,
    revision = rev,
    counts = { state: 0, start: 0, location: 0, stop: 0 };
  await page.route("**/api/people", async (r) => {
    const body = r.request().postDataJSON();
    if (r.request().headers().authorization === "Bearer second-fixture-token") {
      expect(body.op).toBe("state");
      return r.fulfill({ json: { serverNow: new Date().toISOString(), members: [] } });
    }
    expect(r.request().headers().authorization).toBe("Bearer fixture-token");
    if (body.op === "state") {
      counts.state++;
      if (failRead)
        return r.fulfill({ status: 503, json: { message: "Fixture unavailable" } });
    }
    if (body.op === "start") {
      counts.start++;
      expect(body).toEqual({ op: "start", targetId: id, revision: rev });
      if (delayStart) await heldStart;
      // A stop rotates the old disarmed revision, even when no start has committed.
      if (body.revision !== revision)
        return r
          .fulfill({ status: 409, json: { message: "Refresh required" } })
          .catch(() => {});
      outgoing = true;
      revision = next;
    }
    if (body.op === "location") {
      counts.location++;
      expect(body).toMatchObject({
        targetId: id,
        revision: next,
        latitude: 30.123,
        longitude: -97.123,
      });
      expect(body.ageMs).toBeLessThanOrEqual(10000);
      expect(body).not.toHaveProperty("accuracy");
    }
    if (body.op === "stop" || body.op === "stop_all") {
      counts.stop++;
      outgoing = false;
      revision = "00000000-0000-4000-8000-000000000006";
    }
    const now = Date.now(),
      date = (ms) => new Date(now + ms).toISOString();
    return r.fulfill({
      json: {
        serverNow: date(0),
        members: [
          {
            id,
            alias: "Faire Friend",
            avatar_url: "/api/avatars/" + id,
            revision,
            leaseUntil: outgoing ? date(35000) : null,
            grantUntil: outgoing ? date(14400000) : null,
            sharing: live,
            location: live
              ? { latitude: 30.124, longitude: -97.124, expiresAt: date(20000) }
              : null,
          },
        ],
      },
    });
  });
  await page.goto("/");
  await page.locator("#mapFriendsBtn").click();
  const dialog = page.locator("#authDialog");
  await expect(dialog).toHaveAttribute("aria-label", "People");
  await expect(dialog.getByRole("button", { name: /Faire Friend/ })).toBeVisible();
  return {
    dialog,
    counts,
    releaseStart,
    failReads: () => {
      failRead = true;
    },
    outgoing: () => outgoing,
  };
}
test("passive incoming friend and explicit share, stop on hiding without automatic restart", async ({
  page,
}) => {
  const { dialog, counts } = await fixture(page);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          globalThis.__mockMapInstances?.[0]?.annotations.filter(
            (a) => a.data?.peopleMemberId,
          ).length ?? 0,
      ),
    )
    .toBe(1);
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await page.evaluate(() => {
    const map = globalThis.__mockMapInstances[0];
    map.selectForTest(map.annotations.find((a) => a.data?.peopleMemberId));
  });
  expect(await page.evaluate(() => globalThis.peoplePositionRequests)).toBe(0);
  await expect(dialog.getByText("Approximate location live")).toBeVisible();
  await dialog.getByRole("button", { name: "Share My Location" }).click();
  expect(counts.start).toBe(0);
  await dialog.getByRole("button", { name: "Share Location", exact: true }).click();
  await expect(dialog.getByText("Sharing approximate location.")).toBeVisible();
  expect(counts.start).toBe(1);
  expect(counts.location).toBeGreaterThan(0);
  await page.evaluate(() => {
    Object.defineProperty(globalThis.document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    globalThis.document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => counts.stop).toBe(1);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          globalThis.__mockMapInstances[0].annotations.filter(
            (a) => a.data?.peopleMemberId,
          ).length,
      ),
    )
    .toBe(0);
  await page.evaluate(() => {
    Object.defineProperty(globalThis.document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    globalThis.document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(dialog.getByRole("button", { name: "Share My Location" })).toBeVisible();
  expect(counts.start).toBe(1);
});
test("permission denied does not initiate grant; Parties remain distinct", async ({
  page,
}) => {
  const { dialog, counts } = await fixture(page, { denied: true, live: false });
  await dialog.getByRole("button", { name: /Faire Friend/ }).click();
  await dialog.getByRole("button", { name: "Share My Location" }).click();
  await dialog.getByRole("button", { name: "Share Location", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("Location permission is denied");
  expect(counts.start).toBe(0);
  expect(counts.location).toBe(0);
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await dialog.getByRole("button", { name: "Parties", exact: true }).click();
  await expect(dialog).toHaveAttribute("aria-label", "Meetups");
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await expect(dialog).toHaveAttribute("aria-label", "People");
});

test("stop while start is in flight invalidates stale start and prevents location upload", async ({
  page,
}) => {
  const { dialog, counts, releaseStart, outgoing } = await fixture(page, {
    delayStart: true,
  });
  await dialog.getByRole("button", { name: /Faire Friend/ }).click();
  await dialog.getByRole("button", { name: "Share My Location" }).click();
  await dialog.getByRole("button", { name: "Share Location", exact: true }).click();
  await expect.poll(() => counts.start).toBe(1);
  await dialog.getByRole("button", { name: "Stop Sharing", exact: true }).click();
  await expect.poll(() => counts.stop).toBe(1);
  releaseStart();
  await expect(dialog.getByRole("button", { name: "Share My Location" })).toBeVisible();
  expect(counts.location).toBe(0);
  expect(outgoing()).toBe(false);
  expect(counts.start).toBe(1);
});
test("poll failure clears incoming marker and private location without prompting", async ({
  page,
}) => {
  const { dialog, failReads } = await fixture(page);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          globalThis.__mockMapInstances[0].annotations.filter(
            (a) => a.data?.peopleMemberId,
          ).length,
      ),
    )
    .toBe(1);
  failReads();
  await expect(dialog.getByRole("alert")).toContainText("People unavailable", {
    timeout: 10000,
  });
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          globalThis.__mockMapInstances[0].annotations.filter(
            (a) => a.data?.peopleMemberId,
          ).length,
      ),
    )
    .toBe(0);
  expect(await page.evaluate(() => globalThis.peoplePositionRequests)).toBe(0);
});

test("account switch revokes old owner's grant with old bearer and clears old friend pin", async ({
  page,
}) => {
  const { dialog, counts } = await fixture(page);
  await dialog.getByRole("button", { name: /Faire Friend/ }).click();
  await dialog.getByRole("button", { name: "Share My Location" }).click();
  await dialog.getByRole("button", { name: "Share Location", exact: true }).click();
  await expect(dialog.getByText("Sharing approximate location.")).toBeVisible();
  await page.evaluate(() => globalThis.switchPeopleFixtureOwner());
  await expect.poll(() => counts.stop).toBe(1);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          globalThis.__mockMapInstances[0].annotations.filter(
            (a) => a.data?.peopleMemberId,
          ).length,
      ),
    )
    .toBe(0);
  await page.locator("#mapFriendsBtn").click();
  await expect(dialog.getByText("No friends yet")).toBeVisible();
  expect(counts.start).toBe(1);
});
