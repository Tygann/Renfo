import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { stubMobileApp } from "./fixtures/app-fixture.js";
const person = "00000000-0000-4000-8000-000000000002",
  member = "00000000-0000-4000-8000-000000000003",
  revision = "00000000-0000-4000-8000-000000000004";
async function fixture(page, denied = false, sessionDelay = 0, peerLease = 20000) {
  await stubMobileApp(page, { standaloneApp: true });
  await page.route("**/src/lib/auth.js", (r) =>
    r.fulfill({
      contentType: "text/javascript",
      body: `
    const session={user:{id:"owner",email:"owner@example.invalid"},access_token:"fixture-token"};
    export const isAuthConfigured=()=>true;export const getCurrentSession=async()=>{await new Promise(r=>setTimeout(r,${sessionDelay}));return session;};export const getCurrentProfile=async()=>({username:"Fixture",role:"user"});export const onAuthStateChange=()=>{};
    export const signInWithPassword=async()=>{};export const signOut=async()=>{};export const signUpWithPassword=async()=>{};export const updateCurrentAvatar=async()=>{};export const updateCurrentProfile=async()=>{};export const updateCurrentPassword=async()=>{};export const updateCurrentEmail=async()=>{};
  `,
    }),
  );
  await page.route("**/api/festival-badges", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/friends", (r) =>
    r.request().postDataJSON().op === "availability"
      ? r.fulfill({ json: { enabled: true } })
      : r.fulfill({
          json: {
            people: [{ id: person, username: "Fixture Friend", status: "friend" }],
            blocked: [],
          },
        }),
  );
  await page.addInitScript((denied) => {
    globalThis.meetupLocationRequests = 0;
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition(success, error) {
          globalThis.meetupLocationRequests++;
          if (denied) error({ code: 1 });
          else
            success({
              coords: { latitude: 30.1234567, longitude: -97.1234567, accuracy: 50 },
              timestamp: Date.now(),
            });
        },
      },
    });
  }, denied);
  const counts = { start: 0, location: 0, stop: 0, invite: 0 };
  let gid,
    sharing = false;
  await page.route("**/api/meetups", async (r) => {
    const body = r.request().postDataJSON();
    expect(r.request().headers().authorization).toBe("Bearer fixture-token");
    const now = new Date(),
      ends = new Date(now.getTime() + 4 * 3600000).toISOString();
    if (body.op === "list")
      return r.fulfill({
        json: {
          groups: gid ? [{ id: gid, name: "Fixture Meetup", expiresAt: ends }] : [],
          invitations: [],
          serverNow: now.toISOString(),
        },
      });
    if (body.op === "create") {
      expect(body.name).toBe("Fixture Meetup");
      gid = body.groupId;
    }
    expect(body.groupId).toBe(gid);
    if (body.op === "coordination")
      return r.fulfill({
        json: {
          groupId: gid,
          memberId: member,
          isOwner: true,
          meetingRevision: revision,
          arrivalRevision: revision,
          rendezvous: null,
          serverNow: now.toISOString(),
          expiresAt: ends,
          members: [
            { id: member, alias: "Fixture", arrived: false },
            { id: person, alias: "Fixture Friend", arrived: false },
          ],
        },
      });
    if (body.op === "start") {
      counts.start++;
      sharing = true;
      expect(body.revision).toBe(revision);
    }
    if (body.op === "location") {
      counts.location++;
      expect(body.latitude).toBe(30.123);
      expect(body.longitude).toBe(-97.123);
      expect(body.ageMs).toBeLessThanOrEqual(10000);
      expect(body).not.toHaveProperty("accuracy");
    }
    if (body.op === "invite") {
      counts.invite++;
      expect(body.targetId).toBe(person);
      expect(body.inviteToken).toMatch(/^[a-f0-9]{32}$/);
    }
    if (body.op === "stop") {
      counts.stop++;
      sharing = false;
    }
    return r.fulfill({
      json: {
        id: gid,
        name: "Fixture Meetup",
        isOwner: true,
        revision,
        nearbyRevision: revision,
        memberId: member,
        expiresAt: ends,
        serverNow: now.toISOString(),
        leaseUntil: sharing ? new Date(now.getTime() + 35000).toISOString() : null,
        members: [
          { id: member, alias: "Fixture", sharing, location: null },
          {
            id: person,
            alias: "Fixture Friend",
            sharing,
            location:
              sharing && body.op === "location"
                ? {
                    latitude: 30.124,
                    longitude: -97.124,
                    expiresAt: new Date(now.getTime() + peerLease).toISOString(),
                  }
                : null,
          },
        ],
      },
    });
  });
  return counts;
}
for (const viewport of [
  { width: 390, height: 844 },
  { width: 951, height: 669 },
])
  test(`explicit coarse meetup sharing and stop on background at ${viewport.width}`, async ({
    page,
  }, info) => {
    await page.setViewportSize(viewport);
    const counts = await fixture(page);
    await page.goto("/");
    await page.locator("#mapFriendsBtn").click();
    const dialog = page.locator("#authDialog");
    await expect(dialog).toHaveAttribute("aria-label", "Meetups");
    await expect(dialog.getByText("No active meetups.")).toBeVisible();
    expect(await page.evaluate(() => globalThis.meetupLocationRequests)).toBe(0);
    await dialog.getByRole("button", { name: "Create Meetup", exact: true }).click();
    await dialog.getByLabel("Meetup name").fill("Fixture Meetup");
    await dialog.getByRole("button", { name: "Create Meetup" }).click();
    await dialog.getByRole("button", { name: "Invite Fixture Friend" }).click();
    await expect(dialog.getByLabel("Invite link")).toHaveValue(
      /^https:\/\/web\.renfo\.app\/#meetup=[a-f0-9]{32}$/,
    );
    expect(counts.invite).toBe(1);
    const code = dialog.getByRole("img", { name: "Invitation QR code" });
    await expect(code).toBeVisible();
    await expect(code.locator("path")).toHaveAttribute("d", /^M4 4h1v1h-1z/);
    await code.screenshot({ path: info.outputPath(`party-${viewport.width}-qr.png`) });
    writeFileSync(
      info.outputPath(`party-${viewport.width}-qr.sha256`),
      createHash("sha256")
        .update(await dialog.getByLabel("Invite link").inputValue())
        .digest("hex"),
    );
    await expect(dialog.getByRole("button", { name: "Copy Link" })).toBeVisible();
    expect(counts.start).toBe(0);
    expect(counts.location).toBe(0);
    await dialog.getByRole("button", { name: "Share My Approximate Location" }).click();
    await expect(dialog.getByText("Sharing approximate location.")).toBeVisible();
    expect(counts.start).toBe(1);
    expect(counts.location).toBe(1);
    await dialog.getByRole("button", { name: "Back", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Stop Sharing", exact: true }),
    ).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() =>
          globalThis.__mockMapInstances[0].annotations
            .filter((a) => a.data?.meetupMemberId)
            .map((a) => a.coordinate),
        ),
      )
      .toEqual([{ latitude: 30.124, longitude: -97.124 }]);
    await page.evaluate(() => globalThis.dispatchEvent(new Event("pagehide")));
    await expect(
      page.getByRole("button", { name: "Stop Sharing", exact: true }),
    ).toHaveCount(0);
    await expect.poll(() => counts.stop).toBe(1);
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            globalThis.__mockMapInstances[0].annotations.filter(
              (a) => a.data?.meetupMemberId,
            ).length,
        ),
      )
      .toBe(0);
  });
test("denied location permission never starts server sharing", async ({ page }) => {
  const counts = await fixture(page, true);
  await page.goto("/");
  await page.locator("#mapFriendsBtn").click();
  const dialog = page.locator("#authDialog");
  await expect(dialog).toHaveAttribute("aria-label", "Meetups");
  await dialog.getByRole("button", { name: "Create Meetup", exact: true }).click();
  await dialog.getByLabel("Meetup name").fill("Fixture Meetup");
  await dialog.getByRole("button", { name: "Create Meetup" }).click();
  await dialog.getByRole("button", { name: "Share My Approximate Location" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Location permission is denied");
  expect(counts).toEqual({ start: 0, location: 0, stop: 0, invite: 0 });
});

test("meetup entry appears only after verified session restoration", async ({ page }) => {
  await fixture(page, false, 1300);
  await page.goto("/");
  await expect(page.locator("#mapFriendsBtn")).toBeHidden();
  await page.locator("#mapFriendsBtn").click();
  const dialog = page.locator("#authDialog");
  await expect(dialog).toHaveAttribute("aria-label", "Meetups");
  await expect(dialog.getByText("No active meetups.")).toBeVisible();
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await page.locator("#accountOpenBtn").click();
  await page.getByRole("button", { name: "Open account", exact: true }).click();
  await page
    .locator("#settingsAccountView")
    .getByRole("button", { name: "Friends", exact: true })
    .click();
  await expect(
    page
      .getByRole("dialog", { name: "Friends" })
      .getByRole("button", { name: "Remove Fixture Friend" }),
  ).toBeVisible();
});

test("expired peer marker disappears locally before refresh without inventing a live position", async ({
  page,
}) => {
  await fixture(page, false, 0, 2500);
  await page.goto("/");
  await page.locator("#mapFriendsBtn").click();
  const dialog = page.locator("#authDialog");
  await expect(dialog).toHaveAttribute("aria-label", "Meetups");
  await dialog.getByRole("button", { name: "Create Meetup", exact: true }).click();
  await dialog.getByLabel("Meetup name").fill("Fixture Meetup");
  await dialog.getByRole("button", { name: "Create Meetup" }).click();
  await dialog.getByRole("button", { name: "Share My Approximate Location" }).click();
  await expect(dialog.getByText("Approximate location live")).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          globalThis.__mockMapInstances[0].annotations.filter(
            (a) => a.data?.meetupMemberId,
          ).length,
      ),
    )
    .toBe(0);
  await expect(dialog.getByText("Location unavailable", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Stop Sharing" }).click();
});

test("a short-height meetup dialog keeps its scroll body and invite hit target inside the foreground panel", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 500 });
  const counts = await fixture(page);
  await page.goto("/");
  await page.locator("#mapFriendsBtn").click();
  const dialog = page.locator("#authDialog");
  await expect(dialog).toHaveAttribute("aria-label", "Meetups");
  await dialog.getByRole("button", { name: "Create Meetup", exact: true }).click();
  await dialog.getByLabel("Meetup name").fill("Fixture Meetup");
  await dialog.getByRole("button", { name: "Create Meetup" }).click();
  const invite = dialog.getByRole("button", { name: "Invite Fixture Friend" });
  await expect(invite).toBeVisible();
  await invite.scrollIntoViewIfNeeded();
  const hit = await invite.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const body = el.closest(".socialPageBody"),
      panel = el.closest("#authDialog");
    const b = body?.getBoundingClientRect(),
      p = panel?.getBoundingClientRect();
    const target = globalThis.document.elementFromPoint(
      r.x + r.width / 2,
      r.y + r.height / 2,
    );
    return {
      inside:
        !!b &&
        !!p &&
        r.top >= b.top - 1 &&
        r.bottom <= b.bottom + 1 &&
        b.top >= p.top &&
        b.bottom <= p.bottom + 1,
      scrolls: !!body && body.scrollHeight > body.clientHeight,
      clickable: target === el || el.contains(target),
      panelVisible: !!p && p.top >= 0 && p.bottom <= globalThis.innerHeight,
    };
  });
  expect(hit).toEqual({
    inside: true,
    scrolls: true,
    clickable: true,
    panelVisible: true,
  });
  await invite.click();
  expect(counts.invite).toBe(1);
  await expect(dialog.getByLabel("Invite link")).toHaveValue(
    /^https:\/\/web\.renfo\.app\/#meetup=[a-f0-9]{32}$/,
  );
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await expect(dialog).toBeHidden();
});

test("private invite link previews actual members and accepts only on explicit confirmation", async ({
  page,
}) => {
  const counts = await fixture(page);
  const inviteId = "00000000-0000-4000-8000-000000000005";
  const groupId = "00000000-0000-4000-8000-000000000006";
  const inviteToken = "abcdef0123456789abcdef0123456789";
  let previews = 0,
    joins = 0;
  await page.route("**/api/meetups", async (route) => {
    const body = route.request().postDataJSON();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 600000).toISOString();
    const members = [
      { id: person, alias: "Fixture Friend", sharing: false, location: null },
    ];
    if (body.op === "preview") {
      expect(body).toEqual({ op: "preview", inviteToken });
      previews++;
      return route.fulfill({
        json: {
          id: groupId,
          inviteId,
          name: "Fixture Party",
          expiresAt,
          serverNow: now.toISOString(),
          members,
        },
      });
    }
    if (body.op === "coordination") {
      expect(body.groupId).toBe(groupId);
      return route.fulfill({
        json: {
          groupId,
          memberId: member,
          isOwner: false,
          meetingRevision: revision,
          arrivalRevision: revision,
          rendezvous: null,
          serverNow: now.toISOString(),
          expiresAt,
          members: [
            { id: member, alias: "Fixture", arrived: false },
            { id: person, alias: "Fixture Friend", arrived: false },
          ],
        },
      });
    }
    if (body.op === "join") {
      expect(previews).toBe(1);
      expect(body).toEqual({ op: "join", inviteId });
      joins++;
      return route.fulfill({
        json: {
          id: groupId,
          name: "Fixture Party",
          isOwner: false,
          memberId: member,
          revision,
          nearbyRevision: revision,
          expiresAt,
          serverNow: now.toISOString(),
          leaseUntil: null,
          members,
        },
      });
    }
    return route.fallback();
  });
  await page.goto("/#meetup=" + inviteToken);
  const dialog = page.locator("#authDialog");
  await expect(dialog).toHaveAttribute("aria-label", "Meetups");
  await expect(
    dialog.getByRole("button", { name: "Review Invitation", exact: true }),
  ).toBeVisible();
  expect(joins).toBe(0);
  await dialog.getByRole("button", { name: "Review Invitation", exact: true }).click();
  await expect(dialog.getByRole("heading", { name: "Fixture Party" })).toBeVisible();
  await expect(dialog.getByText("Fixture Friend", { exact: true })).toBeVisible();
  expect(previews).toBe(1);
  expect(joins).toBe(0);
  expect(await page.evaluate(() => globalThis.meetupLocationRequests)).toBe(0);
  await dialog.getByRole("button", { name: "Accept Invitation" }).click();
  await expect(
    dialog.getByRole("button", { name: "Share My Approximate Location" }),
  ).toBeVisible();
  expect(joins).toBe(1);
  expect(counts.start).toBe(0);
  expect(counts.location).toBe(0);
  expect(await page.evaluate(() => globalThis.meetupLocationRequests)).toBe(0);
});

test("unavailable private invitation has no join action and never starts sharing", async ({
  page,
}) => {
  await fixture(page);
  const inviteToken = "abcdef0123456789abcdef0123456789";
  let joins = 0;
  await page.route("**/api/meetups", async (route) => {
    const body = route.request().postDataJSON();
    if (body.op === "preview")
      return route.fulfill({ status: 404, json: { message: "Invitation unavailable." } });
    if (body.op === "join") joins++;
    return route.fallback();
  });
  await page.goto("/#meetup=" + inviteToken);
  const dialog = page.locator("#authDialog");
  await expect(dialog).toHaveAttribute("aria-label", "Meetups");
  await dialog.getByRole("button", { name: "Review Invitation", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("Invitation unavailable.");
  await expect(dialog.getByRole("button", { name: "Accept Invitation" })).toHaveCount(0);
  expect(joins).toBe(0);
  expect(await page.evaluate(() => globalThis.meetupLocationRequests)).toBe(0);
});

test("pasted invitation only accepts a Renfo URL or exact invitation code", async ({
  page,
}) => {
  await fixture(page);
  await page.goto("/");
  await page.locator("#mapFriendsBtn").click();
  const dialog = page.locator("#authDialog");
  await expect(dialog).toHaveAttribute("aria-label", "Meetups");
  await dialog.getByRole("button", { name: "Join Meetup", exact: true }).click();
  const input = dialog.getByLabel("Invitation link or code");
  const review = dialog.getByRole("button", { name: "Preview Invitation", exact: true });
  await input.fill("https://example.invalid/#meetup=abcdef0123456789abcdef0123456789");
  await expect(review).toBeDisabled();
  await input.fill("https://web.renfo.app/#meetup=abcdef0123456789abcdef0123456789");
  await expect(review).toBeEnabled();
  await input.fill("https://dev.renfo.app/#meetup=abcdef0123456789abcdef0123456789");
  await expect(review).toBeEnabled();
  await input.fill("https://dev.renfo.app/?x=1#meetup=abcdef0123456789abcdef0123456789");
  await expect(review).toBeDisabled();
  await input.fill("abcdef0123456789abcdef0123456789");
  await expect(review).toBeEnabled();
});

test("rendezvous map selection and manual arrival work with no location permission and retry a committed write", async ({
  page,
}) => {
  const counts = await fixture(page, true);
  let point = null,
    arrived = false,
    writes = 0,
    first,
    meetingRevision = revision,
    arrivalRevision = revision;
  const revised = "00000000-0000-4000-8000-000000000005";
  await page.route("**/api/meetups", async (route) => {
    const body = route.request().postDataJSON();
    if (
      !["coordination", "set_rendezvous", "set_arrival", "clear_rendezvous"].includes(
        body.op,
      )
    )
      return route.fallback();
    const now = new Date(),
      expiresAt = new Date(now.getTime() + 600000).toISOString();
    if (body.op === "set_rendezvous") {
      writes++;
      first ??= body;
      expect(body).toEqual(first);
      expect(body.expectedMeetingRevision).toBe(revision);
      expect(body.label).toBe("Fixture Gate");
      expect(body.latitude).toBe(39.83);
      expect(body.longitude).toBe(-98.58);
      point = { label: body.label, latitude: body.latitude, longitude: body.longitude };
      meetingRevision = revised;
      if (writes === 1)
        return route.fulfill({
          status: 503,
          json: { message: "Fixture rendezvous interrupted" },
        });
    }
    if (body.op === "set_arrival") {
      expect(body.expectedMeetingRevision).toBe(meetingRevision);
      expect(body.expectedArrivalRevision).toBe(arrivalRevision);
      expect(body).not.toHaveProperty("latitude");
      expect(body).not.toHaveProperty("peerId");
      arrived = body.arrived;
      arrivalRevision = crypto.randomUUID();
    }
    if (body.op === "clear_rendezvous") {
      expect(body.expectedMeetingRevision).toBe(meetingRevision);
      point = null;
      arrived = false;
      meetingRevision = crypto.randomUUID();
    }
    return route.fulfill({
      json: {
        groupId: body.groupId,
        memberId: member,
        isOwner: true,
        meetingRevision,
        arrivalRevision,
        rendezvous: point,
        serverNow: now.toISOString(),
        expiresAt,
        members: [
          { id: member, alias: "Fixture", arrived },
          { id: person, alias: "Fixture Friend", arrived: false },
        ],
      },
    });
  });
  await page.goto("/");
  await page.locator("#mapFriendsBtn").click();
  const dialog = page.locator("#authDialog");
  await expect(dialog).toHaveAttribute("aria-label", "Meetups");
  await dialog.getByRole("button", { name: "Create Meetup", exact: true }).click();
  await dialog.getByLabel("Meetup name").fill("Fixture Meetup");
  await dialog.getByRole("button", { name: "Create Meetup" }).click();
  const meeting = dialog.getByRole("region", { name: "Rendezvous" });
  await expect(meeting.getByText("No meeting spot yet.")).toBeVisible();
  await meeting.getByRole("button", { name: "Set Meeting Spot" }).click();
  await meeting.getByLabel("Meeting spot name").fill("Fixture Gate");
  await expect(meeting.getByRole("button", { name: "Save Meeting Spot" })).toBeDisabled();
  await meeting.getByRole("button", { name: "Use Map Center" }).click();
  await expect(meeting.getByLabel("Latitude")).toHaveValue("39.83");
  await expect(meeting.getByLabel("Longitude")).toHaveValue("-98.58");
  await meeting.getByRole("button", { name: "Save Meeting Spot" }).click();
  await expect(meeting.getByRole("alert")).toContainText(
    "Fixture rendezvous interrupted",
  );
  await meeting.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(meeting.getByText("Fixture Gate", { exact: true })).toBeVisible();
  expect(writes).toBe(2);
  await meeting.getByRole("button", { name: "I've Arrived" }).click();
  await expect(meeting.getByRole("button", { name: "Undo Arrived" })).toBeVisible();
  await expect(meeting.getByText("Arrived", { exact: true })).toBeVisible();
  await meeting.getByRole("button", { name: "Undo Arrived" }).click();
  await expect(meeting.getByRole("button", { name: "I've Arrived" })).toBeVisible();
  await meeting.getByRole("button", { name: "View Meeting Spot" }).click();
  await expect(meeting.getByRole("region", { name: "Meeting spot map" })).toBeVisible();
  await page.evaluate(() => globalThis.dispatchEvent(new Event("pagehide")));
  await expect(meeting.getByText("Fixture Gate", { exact: true })).toHaveCount(0);
  await expect(meeting.getByRole("region", { name: "Meeting spot map" })).toHaveCount(0);
  await page.evaluate(() => globalThis.dispatchEvent(new Event("pageshow")));
  await expect(meeting.getByText("Fixture Gate", { exact: true })).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await meeting.getByRole("button", { name: "Clear Meeting Spot" }).click();
  await expect(meeting.getByText("No meeting spot yet.")).toBeVisible();
  expect(await page.evaluate(() => globalThis.meetupLocationRequests)).toBe(0);
  expect(counts).toEqual({ start: 0, location: 0, stop: 0, invite: 0 });
});
