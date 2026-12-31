import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";
test("Guilds list retry, creation and explicit code preview in actual Friends dialog", async ({
  page,
}) => {
  test.setTimeout(45000);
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
  await page.route("**/api/festival-badges", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/friends", (r) =>
    r.fulfill({
      json:
        r.request().postDataJSON().op === "availability"
          ? { enabled: true }
          : { people: [], blocked: [] },
    }),
  );
  const gid = "00000000-0000-4000-8000-000000000123";
  const joinedId = "00000000-0000-4000-8000-000000000124";
  const code = "00000000-0000-4000-8000-000000000125";
  const peer = "00000000-0000-4000-8000-000000000126";
  const reportID = "00000000-0000-4000-8000-000000000129";
  let previews = 0,
    joins = 0,
    blocks = 0,
    reports = 0,
    reportRequest;
  await page.route("**/api/guild-feed", (r) => {
    const body = r.request().postDataJSON();
    expect(r.request().headers().authorization).toBe("Bearer fixture-token");
    expect(body).toEqual({ op: "list", guildId: joinedId });
    return r.fulfill({
      json: {
        items: blocks
          ? []
          : [
              {
                id: "00000000-0000-4000-8000-000000000131",
                authorId: peer,
                username: "Fixture Peer",
                body: "Fixture peer announcement",
                createdAt: "2026-12-29T16:00:00Z",
                revision: 1,
                kind: "post",
                pinned: false,
                canEdit: false,
                canDelete: false,
                canPin: false,
              },
            ],
      },
    });
  });
  await page.route("**/api/guild-report", (r) => {
    const b = r.request().postDataJSON();
    expect(r.request().headers().authorization).toBe("Bearer fixture-token");
    expect(b).toMatchObject({
      op: "report",
      guildId: joinedId,
      kind: "member",
      targetId: peer,
      reason: "harassment",
    });
    reports++;
    reportRequest ??= b.requestId;
    expect(b.requestId).toBe(reportRequest);
    if (reports === 1)
      return r.fulfill({ status: 503, json: { message: "Report response interrupted" } });
    return r.fulfill({ json: { ok: true, id: reportID } });
  });
  let failed = false,
    writes = 0,
    created = false,
    requestId;
  await page.route("**/api/guild-directory", (r) =>
    r.fulfill({
      json:
        r.request().postDataJSON().op === "visibility"
          ? { discoverable: false }
          : { items: [], hasMore: false },
    }),
  );
  await page.route("**/api/guilds", (r) => {
    const b = r.request().postDataJSON();
    expect(r.request().headers().authorization).toBe("Bearer fixture-token");
    expect(b).not.toHaveProperty("location");
    if (b.op === "own_badge") return r.fulfill({ json: { badge: null } });
    if (b.op === "tag_availability") return r.fulfill({ json: { available: true } });
    if (b.op === "list") {
      if (!failed) {
        failed = true;
        return r.fulfill({ status: 503, json: { message: "Fixture offline" } });
      }
      return r.fulfill({
        json: {
          guilds: [
            ...(created
              ? [
                  {
                    id: gid,
                    name: "Silver Guild",
                    description: "",
                    role: "owner",
                    tag: "SLVR",
                    crest: "oak",
                    emblemColor: "slate",
                    emblemShape: "circle",
                  },
                ]
              : []),
            ...(joins
              ? [
                  {
                    id: joinedId,
                    name: "Travel Guild",
                    description: "Across fairs",
                    role: "member",
                  },
                ]
              : []),
          ],
          invites: [],
          hasMoreGuilds: false,
        },
      });
    }
    if (b.op === "preview_link") {
      previews++;
      expect(b.token).toBe(code);
      return r.fulfill({
        json: {
          invite: {
            id: joinedId,
            name: "Travel Guild",
            description: "Across fairs",
            expiresAt: "2027-01-01T00:00:00Z",
          },
        },
      });
    }
    if (b.op === "accept_link") {
      joins++;
      expect(b.token).toBe(code);
      expect(b.guildId).toBe(joinedId);
      return r.fulfill({ json: { ok: true, guildId: joinedId } });
    }
    if (b.op === "detail")
      return r.fulfill({
        json: {
          guild: {
            id: joinedId,
            name: "Travel Guild",
            description: "Across fairs",
            role: "member",
          },
          members: blocks ? [] : [{ id: peer, username: "Fixture Peer", role: "owner" }],
          pendingInvites: [],
          canClaim: false,
          hasMoreMembers: false,
        },
      });
    if (b.op === "block_member") {
      expect(b.guildId).toBe(joinedId);
      expect(b.targetId).toBe(peer);
      blocks++;
      return r.fulfill({ json: { ok: true, guildId: joinedId } });
    }
    if (b.op === "create_with_emblem") {
      expect(b.tag).toBe("SLVR");
      expect(b.crest).toBe("oak");
      expect(b.emblemColor).toBe("slate");
      expect(b.emblemShape).toBe("circle");
      writes++;
      requestId ??= b.requestId;
      expect(b.requestId).toBe(requestId);
      created = true;
      if (writes === 1)
        return r.fulfill({ status: 503, json: { message: "Connection interrupted" } });
    }
    return r.fulfill({ json: { ok: true, guildId: gid } });
  });
  await page.goto("/");
  await page.locator("#accountOpenBtn").click();
  await page.getByRole("button", { name: "Open account", exact: true }).click();
  await page
    .locator("#settingsAccountView")
    .getByRole("button", { name: "Guilds", exact: true })
    .click();
  await expect(page.getByText("Fixture offline")).toBeVisible();
  await page.getByRole("button", { name: "Refresh Guilds" }).click();
  await expect(page.getByText("No guilds yet")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(page.getByLabel("Guild name")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Invitations" })).toHaveCount(0);
  await page.getByRole("button", { name: "Create Guild", exact: true }).click();
  await page.getByLabel("Guild name").fill("Silver Guild");
  await expect(
    page.getByRole("button", { name: "Create Guild", exact: true }),
  ).toBeDisabled();
  await page.getByLabel("Guild tag", { exact: true }).fill("slvr");
  await page.getByRole("button", { name: "Color: Forest" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitemradio", { name: "Forest" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await page.getByRole("menuitemradio", { name: "Slate" }).click();
  await page.getByRole("button", { name: "Shape: Shield" }).click();
  await page.getByRole("menuitemradio", { name: "Circle" }).click();
  await expect(page.locator(".guildEmblemPreview")).toHaveAttribute(
    "aria-label",
    "Emblem preview: Oak symbol, Slate color, Circle shape",
  );
  await expect(page.getByRole("button", { name: "Check Tag" })).toHaveCount(0);
  await expect(page.locator("#guild-tag-status")).toHaveText("Tag is available.");
  await expect(page.locator("#guild-tag-status")).toHaveAttribute("role", "status");
  await expect(page.locator("#guild-tag-status")).toHaveCSS("position", "absolute");
  await expect(page.locator(".guildTagStatusLine")).toHaveCSS("height", "0px");
  await expect(page.locator(".guildTagIndicator[data-state=available]")).toBeVisible();
  await page.getByRole("button", { name: "Create Guild", exact: true }).click();
  await expect(page.getByText("Connection interrupted")).toBeVisible();
  await page.getByRole("button", { name: "Retry Update" }).click();
  await expect(
    page.getByRole("button", { name: "Silver Guild", exact: true }),
  ).toBeVisible();
  expect(writes).toBe(2);
  await expect(
    page.getByLabel("Guild tag SLVR, Oak symbol, Slate color, Circle shape"),
  ).toBeVisible();
  const dialog = page.locator("#authDialog");
  await expect(dialog).toHaveAttribute("aria-label", "Guilds");
  await expect(dialog.getByRole("heading", { name: "Guild Reports" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Join Guild", exact: true }).click();
  await dialog.getByRole("button", { name: "Use Invitation Code", exact: true }).click();
  await dialog.getByLabel("Invitation code").fill(code);
  await dialog.getByRole("button", { name: "Preview Invitation" }).click();
  await expect(dialog.getByRole("heading", { name: "Travel Guild" })).toBeVisible();
  expect(previews).toBe(1);
  expect(joins).toBe(0);
  await dialog.getByRole("button", { name: "Join Guild" }).click();
  await expect(dialog.getByRole("button", { name: "Travel Guild" })).toBeVisible();
  expect(joins).toBe(1);
  await dialog.getByRole("button", { name: "Travel Guild" }).click();
  await expect(dialog.getByText("Fixture peer announcement")).toBeVisible();
  await dialog.getByRole("tab", { name: "Members" }).click();
  await expect(dialog.getByText("Fixture Peer · owner")).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Edit Guild", exact: true }),
  ).toHaveCount(0);
  await dialog.getByRole("button", { name: "Report Fixture Peer" }).click();
  const report = dialog.getByRole("group", { name: "Report member" });
  expect(reports).toBe(0);
  await report.getByRole("button", { name: "Submit Report" }).click();
  await expect(report.getByText("Report response interrupted")).toBeVisible();
  await report.getByRole("button", { name: "Retry Report" }).click();
  await expect(dialog.getByText("Report submitted for review.")).toBeVisible();
  expect(reports).toBe(2);
  await dialog.getByRole("button", { name: "Block Fixture Peer" }).click();
  expect(blocks).toBe(0);
  await dialog.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(dialog.getByText("Fixture Peer · owner")).toHaveCount(0);
  await dialog.getByRole("tab", { name: "Feed" }).click();
  await expect(dialog.getByText("Fixture peer announcement")).toHaveCount(0);
  expect(blocks).toBe(1);
});

test("Guild invitation link enters private preview without relying on Friends availability or auto-joining", async ({
  page,
}) => {
  test.setTimeout(45000);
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
  await page.route("**/api/festival-badges", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/friends", (r) => r.fulfill({ json: { enabled: false } }));
  const token = "00000000-0000-4000-8000-000000000127";
  const target = "00000000-0000-4000-8000-000000000128";
  let commands = [];
  await page.route("**/api/guild-directory", (r) =>
    r.fulfill({
      json:
        r.request().postDataJSON().op === "visibility"
          ? { discoverable: false }
          : { items: [], hasMore: false },
    }),
  );
  await page.route("**/api/guilds", (r) => {
    const request = r.request().postDataJSON();
    if (request.op === "own_badge") return r.fulfill({ json: { badge: null } });
    commands.push(request.op);
    expect(r.request().headers().authorization).toBe("Bearer fixture-token");
    if (request.op === "list")
      return r.fulfill({ json: { guilds: [], invites: [], hasMoreGuilds: false } });
    if (request.op === "preview_link") {
      expect(request.token).toBe(token);
      return r.fulfill({
        json: {
          invite: {
            id: target,
            name: "Fixture Travelers",
            description: "Private",
            expiresAt: "2027-01-01T00:00:00Z",
          },
        },
      });
    }
    throw Error("Unexpected mutation during preview");
  });
  await page.goto("/#guild=" + token);
  const dialog = page.locator("#authDialog");
  await expect(dialog).toHaveAttribute("aria-label", "Join by Invitation");
  await expect(dialog.getByLabel("Invitation code")).toHaveValue(token);
  expect(new URL(page.url()).hash).toBe("");
  expect(commands).toEqual(["list"]);
  await dialog.getByRole("button", { name: "Preview Invitation" }).click();
  await expect(dialog.getByRole("heading", { name: "Fixture Travelers" })).toBeVisible();
  expect(commands).toEqual(["list", "preview_link"]);
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await expect(dialog).toHaveAttribute("aria-label", "Guilds");
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await page.locator("#accountOpenBtn").click();
  await page.getByRole("button", { name: "Open account", exact: true }).click();
  await page
    .locator("#settingsAccountView")
    .getByRole("button", { name: "Guilds", exact: true })
    .click();
  await expect(dialog.getByText("No guilds yet.")).toBeVisible();
  expect(commands).toEqual(["list", "preview_link", "list"]);
});

test("existing administrator can resolve a private guild moderation report only after confirming removal", async ({
  page,
}) => {
  test.setTimeout(45000);
  await page.setViewportSize({ width: 951, height: 669 });
  await stubMobileApp(page, { standaloneApp: true });
  await page.route("**/src/lib/auth.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
    const session={user:{id:"admin",email:"admin@example.invalid"},access_token:"fixture-admin"};
    export const isAuthConfigured=()=>true; export const getCurrentSession=async()=>session;
    export const getCurrentProfile=async()=>({username:"Fixture",role:"admin"}); export const onAuthStateChange=()=>{};
    export const signInWithPassword=async()=>{}; export const signOut=async()=>{}; export const signUpWithPassword=async()=>{};
    export const updateCurrentAvatar=async()=>{}; export const updateCurrentProfile=async()=>{}; export const updateCurrentPassword=async()=>{}; export const updateCurrentEmail=async()=>{};
  `,
    }),
  );
  await page.route("**/api/friends", (r) => r.fulfill({ json: { enabled: false } }));
  await page.route("**/api/festival-badges", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/guild-directory", (r) =>
    r.fulfill({
      json:
        r.request().postDataJSON().op === "visibility"
          ? { discoverable: false }
          : { items: [], hasMore: false },
    }),
  );
  await page.route("**/api/guilds", (r) =>
    r.fulfill({ json: { guilds: [], invites: [], hasMoreGuilds: false } }),
  );
  const id = "00000000-0000-4000-8000-000000000130";
  const badgeID = "00000000-0000-4000-8000-000000000131";
  let removed = false,
    badgeRemoved = false,
    writes = 0;
  await page.route("**/api/guild-report", (r) => {
    const b = r.request().postDataJSON();
    expect(r.request().headers().authorization).toBe("Bearer fixture-admin");
    if (b.op === "list")
      return r.fulfill({
        json: {
          items: [
            ...(removed
              ? []
              : [
                  {
                    id,
                    kind: "guild",
                    reason: "spam",
                    createdAt: "2026-12-28T00:00:00Z",
                    guildName: "Fixture Guild",
                    content: "Fixture report content",
                  },
                ]),
            ...(badgeRemoved
              ? []
              : [
                  {
                    id: badgeID,
                    kind: "guild",
                    badgeOnly: true,
                    reason: "objectionable",
                    createdAt: "2026-12-28T00:00:00Z",
                    guildName: "Fixture Guild",
                    content: "Guild tag: OAK",
                  },
                ]),
          ],
        },
      });
    expect(b).toEqual({
      op: "resolve",
      reportId: removed ? badgeID : id,
      action: "remove",
    });
    writes++;
    if (removed) badgeRemoved = true;
    else removed = true;
    return r.fulfill({ json: { ok: true, id: b.reportId } });
  });
  await page.goto("/");
  await page.locator("#accountOpenBtn").click();
  await page.getByRole("button", { name: "Open account", exact: true }).click();
  await page
    .locator("#settingsAccountView")
    .getByRole("button", { name: "Guild Reports", exact: true })
    .click();
  const queue = page.getByRole("region", { name: "Guild moderation" });
  await queue.getByRole("button", { name: "Load Reports" }).click();
  await expect(queue.getByText("Fixture report content")).toBeVisible();
  await queue.getByRole("button", { name: "Clear Flagged Guild Text" }).click();
  expect(writes).toBe(0);
  await queue.getByRole("button", { name: "Confirm Clearing Text" }).click();
  await expect(queue.getByText("Report resolved.")).toBeVisible();
  expect(writes).toBe(1);
  await queue.getByRole("button", { name: "Clear Reported Guild Tag" }).click();
  await expect(
    queue.getByText(/Guild text, content and membership stay unchanged/),
  ).toBeVisible();
  expect(writes).toBe(1);
  await queue.getByRole("button", { name: "Confirm Clearing Tag" }).click();
  await expect(queue.getByText("No pending reports.")).toBeVisible();
  expect(writes).toBe(2);
});
