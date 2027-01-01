import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";
async function fixture(page, options = {}) {
  await page.setViewportSize(options.viewport ?? { width: 390, height: 844 });
  await stubMobileApp(page, { standaloneApp: true });
  await page.route("**/src/lib/auth.js", (r) =>
    r.fulfill({
      contentType: "text/javascript",
      body: `
 const session={user:{id:"owner",email:"fixture@example.invalid",user_metadata:{display_name:"Fixture Display"}},access_token:"fixture-token"};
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
          : {
              people: [
                {
                  id: "00000000-0000-4000-8000-000000000211",
                  username: "Accepted Friend",
                  status: "friend",
                  guildBadge: {
                    tag: "ALLY",
                    crest: "moon",
                    emblemColor: "ocean",
                    emblemShape: "hexagon",
                  },
                },
                {
                  id: "00000000-0000-4000-8000-000000000212",
                  username: "Pending Person",
                  status: "incoming",
                  guildBadge: { tag: "HIDE", crest: "sun" },
                },
              ],
              blocked: [],
            },
    }),
  );
  await page.route("**/api/guild-feed", (r) => r.fulfill({ json: { items: [] } }));
  await page.route("**/api/guild-events", (r) => r.fulfill({ json: { items: [] } }));
  let reports = 0,
    reportId;
  await page.route("**/api/guild-report", (r) => {
    const b = r.request().postDataJSON();
    expect(b).toMatchObject({
      op: "report_badge",
      targetId: "00000000-0000-4000-8000-000000000211",
      observedTag: "ALLY",
      reason: "harassment",
    });
    expect(b).not.toHaveProperty("guildId");
    reports++;
    reportId ??= b.requestId;
    expect(b.requestId).toBe(reportId);
    return reports === 1
      ? r.fulfill({ status: 503, json: { message: "Fixture report interrupted" } })
      : r.fulfill({ json: { ok: true, id: reportId } });
  });
  const id = "00000000-0000-4000-8000-000000000123";
  let guild = {
    id,
    name: "Fixture Guild",
    description: "",
    role: "owner",
    tag: "OAK1",
    crest: "oak",
    ...options.guild,
  };
  let primary = options.primary ? id : null,
    visible = !!options.visible,
    writes = 0;
  const checks = [],
    commands = [],
    badgeCommands = [];
  let badgeInterrupted = null,
    badgeFailRefresh = false,
    denyBadgeList = false;
  let denyDetail = false;
  let detailReads = 0;
  let staleNext = false,
    interruptNext = false,
    interrupted = null;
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
    const preference = { primaryGuildId: primary, badgeVisible: visible };
    if (b.op === "own_badge")
      return r.fulfill({
        json: {
          badge: visible
            ? {
                tag: guild.tag,
                crest: guild.crest,
                emblemColor: guild.emblemColor,
                emblemShape: guild.emblemShape,
              }
            : null,
        },
      });
    if (b.op === "list") {
      if (denyBadgeList)
        return r.fulfill({ status: 401, json: { message: "Sign in to use Guilds." } });
      if (badgeFailRefresh) {
        badgeFailRefresh = false;
        return r.fulfill({
          status: 503,
          json: { message: "Fixture preference refresh interrupted" },
        });
      }
      return r.fulfill({
        json: {
          guilds: options.primaryOffPage ? [] : [guild],
          invites: [],
          ...preference,
        },
      });
    }
    if (b.op === "detail") detailReads++;
    if (b.op === "detail" && denyDetail)
      return r.fulfill({ status: 401, json: { message: "Sign in to use Guilds." } });
    if (b.op === "detail")
      return r.fulfill({
        json: { guild, members: [], pendingInvites: [], ...preference },
      });
    if (b.op === "tag_availability") {
      checks.push(b.tag);
      return r.fulfill({ json: { available: true } });
    }
    if (b.op === "set_primary") {
      primary = b.guildId ?? null;
      visible = false;
    } else if (b.op === "set_badge_visibility") {
      expect(primary).toBe(id);
      expect(b.guildId).toBe(id);
      badgeCommands.push(b);
      if (badgeInterrupted) {
        expect(b).toEqual(badgeInterrupted);
        badgeInterrupted = null;
      } else if (options.badgeInterrupt && badgeCommands.length === 1) {
        visible = b.visible;
        badgeInterrupted = b;
        return r.fulfill({
          status: 503,
          json: { message: "Badge response interrupted" },
        });
      }
      visible = b.visible;
      if (options.badgeRefreshFailure && badgeCommands.length === 1)
        badgeFailRefresh = true;
    } else if (b.op === "edit_guild_details") {
      commands.push(b);
      if (interrupted?.requestId === b.requestId) {
        expect(b).toEqual(interrupted);
        return r.fulfill({ json: { ok: true, guildId: id } });
      }
      if (options.unsupported)
        return r.fulfill({ status: 400, json: { message: "Invalid Guilds request." } });
      if (staleNext) {
        staleNext = false;
        guild = { ...guild, name: "Server changed" };
        return r.fulfill({
          status: 409,
          json: { message: "Refresh Guilds before trying again." },
        });
      }
      expect(b.expectedName).toBe(guild.name);
      expect(b.expectedDescription).toBe(guild.description);
      expect(b).not.toHaveProperty("tag");
      if (b.identity) {
        expect(guild.role).toBe("owner");
        expect(b.identity.expectedTag).toBe(guild.tag ?? null);
        if (guild.tag) {
          expect(b.identity.expectedCrest).toBe(guild.crest);
          expect(b.identity.expectedEmblemColor).toBe(guild.emblemColor ?? "forest");
          expect(b.identity.expectedEmblemShape).toBe(guild.emblemShape ?? "shield");
        } else {
          expect(b.identity).not.toHaveProperty("expectedCrest");
          expect(b.identity).not.toHaveProperty("expectedEmblemColor");
          expect(b.identity).not.toHaveProperty("expectedEmblemShape");
        }
        guild = {
          ...guild,
          tag: b.identity.tag,
          crest: b.identity.crest,
          emblemColor: b.identity.emblemColor,
          emblemShape: b.identity.emblemShape,
        };
      }
      guild = { ...guild, name: b.name, description: b.description };
      writes++;
      if (interruptNext) {
        interruptNext = false;
        interrupted = b;
        return r.fulfill({
          status: 503,
          json: { message: "Could not confirm the update." },
        });
      }
    } else throw Error("Unexpected operation " + b.op);
    expect(b.requestId).toBeTruthy();
    return r.fulfill({ json: { ok: true, guildId: id } });
  });
  return {
    writes: () => writes,
    visible: () => visible,
    reports: () => reports,
    checks,
    commands,
    badgeCommands,
    denyBadge: () => {
      denyBadgeList = true;
    },
    staleNext: () => {
      staleNext = true;
    },
    interruptNext: () => {
      interruptNext = true;
    },
    detailReads: () => detailReads,
    revokeAccess: () => {
      denyDetail = true;
    },
    changeRole: (role) => {
      guild = { ...guild, role };
    },
  };
}
async function openAccount(page) {
  await page.goto("/");
  await page.locator("#accountOpenBtn").click();
  await page.getByRole("button", { name: "Open account", exact: true }).click();
  return page.locator("#settingsAccountView");
}
test("owner identity, primary opt-in and rename confirmation on actual Guilds entry", async ({
  page,
}, info) => {
  test.setTimeout(45000);
  const fixtureState = await fixture(page);
  await openAccount(page);
  await page
    .locator("#settingsAccountView")
    .getByRole("button", { name: "Guilds", exact: true })
    .click();
  await page.getByRole("button", { name: "Fixture Guild", exact: true }).click();
  await page.getByRole("tab", { name: "Members" }).click();
  const dialog = page.locator("#authDialog");
  await expect(dialog).toHaveAttribute("aria-label", "Fixture Guild");
  await expect(
    dialog.getByLabel("Guild tag OAK1, Oak symbol, Forest color, Shield shape").first(),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Edit Guild" }).click();
  await expect(dialog).toHaveAttribute("aria-label", "Edit Guild");
  const initialEditor = dialog.locator("#editGuildDetailsForm");
  await expect(initialEditor.getByText("Identity", { exact: true })).toHaveCount(0);
  await expect(
    initialEditor.getByRole("textbox", { name: "Guild name", exact: true }),
  ).toHaveValue("Fixture Guild");
  await expect(
    initialEditor.getByRole("textbox", { name: "Description", exact: true }),
  ).toHaveValue("");
  await expect(
    dialog.getByRole("button", { name: "Save Guild", exact: true }),
  ).toHaveCount(1);
  await expect(
    initialEditor.getByRole("textbox", { name: "Guild tag", exact: true }),
  ).toHaveValue("OAK1");
  await expect(dialog.getByRole("button", { name: "Save Guild" })).toBeDisabled();
  await expect(
    dialog
      .getByRole("button", { name: "Back", exact: true })
      .locator("svg[data-phosphor-icon='caret-left']"),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("Edit-Guild.png"),
    animations: "disabled",
  });
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await expect(dialog).toHaveAttribute("aria-label", "Fixture Guild");
  expect(fixtureState.writes()).toBe(0);
  await dialog.getByRole("button", { name: "Make Primary Guild" }).click();
  await expect(dialog.getByRole("button", { name: "Clear Primary Guild" })).toBeEnabled();
  await expect(dialog.getByRole("switch", { name: "Show Guild Badge" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  const account = page.locator("#settingsAccountView");
  await account.getByRole("button", { name: "Guild Badge", exact: true }).click();
  const setting = dialog.getByRole("switch", { name: "Show Guild Badge" });
  await expect(setting).not.toBeChecked();
  await expect(setting).toBeEnabled();
  await setting.click();
  await expect(setting).toBeChecked();
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await account.getByRole("button", { name: "Guilds", exact: true }).click();
  await expect(
    dialog.getByRole("heading", { name: "Fixture Guild", level: 3 }),
  ).toBeVisible();
  await dialog.getByRole("tab", { name: "Members" }).click();
  await expect(dialog.getByRole("button", { name: "Refresh Guilds" })).toBeVisible();
  await dialog.getByRole("button", { name: "Edit Guild" }).click();
  await expect(dialog).toHaveAttribute("aria-label", "Edit Guild");
  const identityEditor = dialog.locator("#editGuildDetailsForm");
  await expect(identityEditor.getByText("Identity", { exact: true })).toHaveCount(0);
  await expect(
    identityEditor.locator(".guildIdentityCard .detailEditRowLabel"),
  ).toHaveText(["Name", "Tag"]);
  await expect(
    identityEditor.getByRole("textbox", { name: "Guild tag", exact: true }),
  ).toHaveValue("OAK1");
  await expect(identityEditor.getByText("Emblem", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Save Guild" })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Refresh Guilds" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Save Guild" })).toHaveAttribute(
    "form",
    "editGuildDetailsForm",
  );
  await identityEditor
    .getByRole("textbox", { name: "Guild name", exact: true })
    .fill("Updated Guild");
  await identityEditor
    .getByRole("textbox", { name: "Description", exact: true })
    .fill("A fictional description");
  await dialog.getByRole("button", { name: "Color: Forest" }).click();
  await page.getByRole("menuitemradio", { name: "Ocean" }).click();
  await dialog.getByRole("button", { name: "Shape: Shield" }).click();
  await page.getByRole("menuitemradio", { name: "Hexagon" }).click();
  await expect(dialog.getByRole("button", { name: "Symbol: Oak" })).toBeVisible();
  await dialog.getByRole("button", { name: "Save Guild" }).click();
  await expect(
    dialog.getByLabel("Guild tag OAK1, Oak symbol, Ocean color, Hexagon shape").first(),
  ).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-label", "Updated Guild");
  await expect(
    dialog.getByRole("heading", { name: "Updated Guild", level: 3 }),
  ).toBeVisible();
  await expect(
    dialog.getByText("A fictional description", { exact: true }),
  ).toBeVisible();
  expect(fixtureState.commands).toHaveLength(1);
  expect(fixtureState.commands[0]).toMatchObject({
    op: "edit_guild_details",
    name: "Updated Guild",
    description: "A fictional description",
    expectedName: "Fixture Guild",
    expectedDescription: "",
    identity: {
      tag: "OAK1",
      expectedTag: "OAK1",
      crest: "oak",
      emblemColor: "ocean",
      emblemShape: "hexagon",
    },
  });
  await expect(dialog.getByRole("button", { name: "Edit Guild" })).toBeFocused();
  await expect(dialog.getByRole("button", { name: "Refresh Guilds" })).toBeVisible();
  await dialog.getByRole("button", { name: "Edit Guild" }).click();
  await expect(dialog.getByRole("button", { name: "Save Guild" })).toBeDisabled();
  expect(fixtureState.writes()).toBe(1);
  expect(fixtureState.checks).toEqual([]);
  await expect(dialog.getByRole("button", { name: "Check Tag" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Symbol: Oak" }).click();
  await page.getByRole("menuitemradio", { name: "Crown" }).click();
  await dialog
    .getByRole("textbox", { name: "Guild name", exact: true })
    .fill("Discard me");

  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await expect(dialog).toHaveAttribute("aria-label", "Updated Guild");
  expect(fixtureState.writes()).toBe(1);
  await dialog.getByRole("button", { name: "Edit Guild" }).click();
  await expect(dialog.getByRole("button", { name: "Symbol: Oak" })).toBeVisible();
  await expect(
    dialog.getByRole("textbox", { name: "Guild name", exact: true }),
  ).toHaveValue("Updated Guild");

  await dialog.getByLabel("Guild tag", { exact: true }).fill("RUNE");
  await expect(dialog.locator("#guild-tag-status")).toHaveText("Tag is available.");
  await expect(dialog.locator(".guildTagStatusLine")).toHaveCSS("height", "0px");
  await expect(dialog.locator(".guildTagIndicator[data-state=available]")).toBeVisible();
  expect(fixtureState.checks).toEqual(["RUNE"]);
  await dialog.getByRole("button", { name: "Symbol: Oak" }).click();
  await page.getByRole("menuitemradio", { name: "Rose" }).click();
  await expect(dialog.getByRole("button", { name: "Color: Ocean" })).toBeVisible();
  await expect(dialog.locator(".guildEmblemPreview")).toHaveAttribute(
    "aria-label",
    "Emblem preview: Rose symbol, Ocean color, Hexagon shape",
  );
  await dialog.getByRole("button", { name: "Save Guild" }).click();
  expect(fixtureState.writes()).toBe(1);
  await expect(dialog.getByText(/old tag is released immediately/)).toBeVisible();
  await dialog.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(dialog.locator(".guildHubTag")).toHaveText("RUNE");
  expect(fixtureState.writes()).toBe(2);
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await expect(
    account.getByLabel("Guild tag RUNE, Rose symbol, Ocean color, Hexagon shape"),
  ).toBeVisible();
  const ownCompact = account.locator(".accountHeroUsername .guildBadge--compact");
  await expect(ownCompact).toHaveAttribute(
    "aria-label",
    "Guild tag RUNE, Rose symbol, Ocean color, Hexagon shape",
  );
  await expect(ownCompact).toHaveText("");
  await expect(account.locator(".accountHeroUsername")).toHaveText("Fixture");
  await expect(account.locator("#authHeroName")).toHaveText("Fixture Display");
  await page.screenshot({
    path: test.info().outputPath("own-compact-badge.png"),
    animations: "disabled",
  });
  await account.getByRole("button", { name: "Guilds", exact: true }).click();
  await expect(
    dialog.getByRole("heading", { name: "Updated Guild", exact: true, level: 3 }),
  ).toBeVisible();
  await dialog.getByRole("tab", { name: "Members" }).click();
  await dialog.getByRole("button", { name: "Clear Primary Guild" }).click();
  await expect(setting).toHaveCount(0);
  expect(fixtureState.visible()).toBe(false);
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await expect(
    account.getByRole("button", { name: "Guilds", exact: true }),
  ).toBeVisible();
  await expect(
    account.getByLabel("Guild tag RUNE, Rose symbol, Ocean color, Hexagon shape"),
  ).toHaveCount(0);
  await account.getByRole("button", { name: "Guild Badge", exact: true }).click();
  await expect(setting).not.toBeChecked();
  await expect(setting).toBeDisabled();
  await expect(
    dialog.getByText("Choose a primary guild in Guilds before sharing your badge."),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await account.getByRole("button", { name: "Friends", exact: true }).click();
  const friends = page.getByRole("dialog", { name: "Friends" });
  await expect(
    friends.getByLabel("Guild tag ALLY, Moon symbol, Ocean color, Hexagon shape"),
  ).toBeVisible();
  await expect(friends.locator(".guildBadge--compact")).toHaveText("");
  await page.screenshot({
    path: test.info().outputPath("friend-compact-badge.png"),
    animations: "disabled",
  });
  const compact = friends.locator(
    ".friendsName .accountIdentityLine .guildBadge--compact",
  );
  await expect(compact).toHaveText("");
  await expect(compact.locator(".guildEmblem")).toHaveCSS("width", "18px");
  await expect(
    friends.locator(".friendsName .accountIdentityLine:has(.guildBadge--compact)"),
  ).toHaveText("Accepted Friend");
  await expect(
    friends.getByLabel("Guild tag HIDE, Sun symbol, Amber color, Shield shape"),
  ).toHaveCount(0);
});
test("accepted friend emblem reports retain private eligibility and idempotent retry", async ({
  page,
}) => {
  const fixtureState = await fixture(page);
  const account = await openAccount(page);
  await account.getByRole("button", { name: "Friends", exact: true }).click();
  const friends = page.getByRole("dialog", { name: "Friends" });
  await expect(
    friends.getByLabel("Guild tag ALLY, Moon symbol, Ocean color, Hexagon shape"),
  ).toBeVisible();
  await expect(
    friends.getByLabel("Guild tag HIDE, Sun symbol, Amber color, Shield shape"),
  ).toHaveCount(0);
  await friends
    .getByRole("button", { name: "Report Guild Badge of Accepted Friend" })
    .click();
  const report = friends.getByRole("group", { name: "Report badge" });
  await report.getByRole("button", { name: "Submit Report" }).click();
  await expect(report.getByText("Fixture report interrupted")).toBeVisible();
  await report.getByRole("button", { name: "Retry Report" }).click();
  await expect(friends.getByText("Report submitted for review.")).toBeVisible();
  expect(fixtureState.reports()).toBe(2);
});

async function openGuildEditor(page, name = "Fixture Guild") {
  const account = await openAccount(page);
  await account.getByRole("button", { name: "Guilds", exact: true }).click();
  await page.getByRole("button", { name, exact: true }).click();
  await page.getByRole("tab", { name: "Members" }).click();
  const dialog = page.locator("#authDialog");
  await dialog.getByRole("button", { name: "Edit Guild", exact: true }).click();
  await expect(dialog).toHaveAttribute("aria-label", "Edit Guild");
  return dialog;
}
test("admin edits only metadata without identity or duplicate Manage form", async ({
  page,
}, info) => {
  const f = await fixture(page, { guild: { role: "admin" } });
  const dialog = await openGuildEditor(page);
  await expect(
    dialog.getByRole("textbox", { name: "Guild tag", exact: true }),
  ).toHaveCount(0);
  await expect(dialog.locator(".guildEmblemPreview")).toHaveCount(0);
  await dialog
    .getByRole("textbox", { name: "Guild name", exact: true })
    .fill("Admin Guild");
  await dialog
    .getByRole("textbox", { name: "Description", exact: true })
    .fill("Updated description");
  await page.screenshot({
    path: info.outputPath("Admin-Edit-Guild.png"),
    animations: "disabled",
  });
  await dialog.getByRole("button", { name: "Save Guild", exact: true }).click();
  await expect(
    dialog.getByRole("heading", { name: "Admin Guild", level: 3 }),
  ).toBeVisible();
  expect(f.commands).toHaveLength(1);
  expect(f.commands[0]).not.toHaveProperty("identity");
  expect(f.commands[0]).toMatchObject({
    name: "Admin Guild",
    description: "Updated description",
    expectedName: "Fixture Guild",
    expectedDescription: "",
  });
  expect(f.writes()).toBe(1);
  await expect(
    dialog.getByRole("textbox", { name: "Guild name", exact: true }),
  ).toHaveCount(0);
});
test("unclaimed owner saves metadata without an identity claim; old server fails closed", async ({
  page,
}) => {
  const f = await fixture(page, {
    guild: {
      tag: undefined,
      crest: undefined,
      emblemColor: undefined,
      emblemShape: undefined,
    },
    unsupported: true,
  });
  const dialog = await openGuildEditor(page);
  await expect(
    dialog.getByRole("textbox", { name: "Guild tag", exact: true }),
  ).toHaveValue("");
  await dialog
    .getByRole("textbox", { name: "Guild name", exact: true })
    .fill("Unclaimed Guild");
  await dialog.getByRole("button", { name: "Save Guild", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Invalid Guilds request.");
  expect(f.commands).toHaveLength(1);
  expect(f.commands[0]).not.toHaveProperty("identity");
  expect(f.writes()).toBe(0);
  expect(f.checks).toEqual([]);
  await expect(
    dialog.getByRole("textbox", { name: "Guild name", exact: true }),
  ).toHaveValue("Unclaimed Guild");
  await expect(dialog.getByRole("button", { name: "Retry Update" })).toHaveCount(0);
});
test("stale atomic edit preserves draft, explicit reload and idempotent retry", async ({
  page,
}) => {
  test.setTimeout(45000);
  const f = await fixture(page);
  const dialog = await openGuildEditor(page);
  const input = dialog.getByRole("textbox", { name: "Guild name", exact: true });
  await input.fill("Unsaved draft");
  f.staleNext();
  await dialog.getByRole("button", { name: "Save Guild", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "Refresh Guilds before trying again.",
  );
  await expect(input).toHaveValue("Unsaved draft");
  await expect(
    dialog.getByRole("button", { name: "Save Guild", exact: true }),
  ).toBeDisabled();
  await dialog.getByRole("button", { name: "Reload latest guild" }).click();
  await dialog.getByRole("button", { name: "Keep my draft" }).click();
  await expect(input).toHaveValue("Unsaved draft");
  await dialog.getByRole("button", { name: "Reload latest guild" }).click();
  await dialog.getByRole("button", { name: "Discard and reload" }).click();
  await expect(input).toHaveValue("Server changed");
  expect(f.writes()).toBe(0);
  await input.fill("Recovered Guild");
  f.interruptNext();
  await dialog.getByRole("button", { name: "Save Guild", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Retry Update" })).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Save Guild", exact: true }),
  ).toBeDisabled();
  await expect(input).toBeDisabled();
  await dialog.getByRole("button", { name: "Retry Update" }).click();
  await expect(
    dialog.getByRole("heading", { name: "Recovered Guild", level: 3 }),
  ).toBeVisible();
  expect(f.writes()).toBe(1);
  expect(f.commands).toHaveLength(3);
  expect(f.commands[1]).toEqual(f.commands[2]);
});
test("owner demotion clears identity authority and requires explicit reload before metadata edit", async ({
  page,
}) => {
  const f = await fixture(page);
  const dialog = await openGuildEditor(page);
  await dialog
    .getByRole("textbox", { name: "Guild name", exact: true })
    .fill("Metadata draft");
  await dialog.getByRole("button", { name: "Color: Forest" }).click();
  await page.getByRole("menuitemradio", { name: "Ocean" }).click();
  f.changeRole("admin");
  await page.evaluate(() => globalThis.dispatchEvent(new Event("online")));
  await expect(dialog.locator(".guildEmblemPreview")).toHaveCount(0);
  await expect(
    dialog.getByRole("button", { name: "Save Guild", exact: true }),
  ).toBeDisabled();
  await expect(
    dialog.getByRole("textbox", { name: "Guild name", exact: true }),
  ).toHaveValue("Metadata draft");
  await dialog.getByRole("button", { name: "Reload latest guild" }).click();
  await dialog.getByRole("button", { name: "Discard and reload" }).click();
  await expect(
    dialog.getByRole("textbox", { name: "Guild name", exact: true }),
  ).toHaveValue("Fixture Guild");
  await dialog
    .getByRole("textbox", { name: "Guild name", exact: true })
    .fill("Admin safe");
  await dialog.getByRole("button", { name: "Save Guild", exact: true }).click();
  await expect(
    dialog.getByRole("heading", { name: "Admin safe", level: 3 }),
  ).toBeVisible();
  expect(f.commands).toHaveLength(1);
  expect(f.commands[0]).not.toHaveProperty("identity");
});

for (const viewport of [
  { width: 320, height: 720 },
  { width: 1280, height: 900 },
]) {
  test.describe(`owner editor at ${viewport.width}`, () => {
    test.use({ viewport, hasTouch: viewport.width === 320 });
    test(
      "unified owner editor stays in bounds and provides accessible validation at " +
        viewport.width,
      async ({ page }, info) => {
        if (viewport.width === 320) {
          await expect
            .poll(() =>
              page.evaluate(() => globalThis.matchMedia("(pointer: coarse)").matches),
            )
            .toBe(true);
        }
        await page.emulateMedia({
          colorScheme: viewport.width === 1280 ? "dark" : "light",
          reducedMotion: "reduce",
        });
        const f = await fixture(page, { viewport });
        const dialog = await openGuildEditor(page);
        const name = dialog.getByRole("textbox", { name: "Guild name", exact: true });
        const description = dialog.getByRole("textbox", {
          name: "Description",
          exact: true,
        });
        const save = dialog.getByRole("button", { name: "Save Guild", exact: true });
        await expect(save).toBeDisabled();
        await name.fill(" ");
        await expect(name).toHaveAttribute("aria-invalid", "true");
        await expect(
          dialog.getByText("Enter a name without line breaks or control characters."),
        ).toBeVisible();
        await name.fill("Responsive Guild");
        await description.fill("First\nSecond");
        await expect(description).toHaveAttribute("aria-invalid", "true");
        await expect(save).toBeDisabled();
        await description.fill("Single line description");
        await expect(description).not.toHaveAttribute("aria-invalid", "true");
        await expect(save).toBeEnabled();
        const geometry = await dialog
          .locator("#editGuildDetailsForm")
          .evaluate((form) => ({
            width: form.clientWidth,
            scroll: form.scrollWidth,
            viewport: globalThis.document.documentElement.clientWidth,
          }));
        expect(geometry.scroll).toBeLessThanOrEqual(geometry.width + 1);
        await page.screenshot({
          path: info.outputPath("Unified-Editor-" + viewport.width + ".png"),
          animations: "disabled",
        });
        await save.focus();
        await page.keyboard.press("Enter");
        await expect(
          dialog.getByRole("heading", { name: "Responsive Guild", level: 3 }),
        ).toBeVisible();
        expect(f.commands).toHaveLength(1);
        expect(f.commands[0]).not.toHaveProperty("identity");
      },
    );
  });
}

test("auth loss discards private guild editor and cannot submit retained draft", async ({
  page,
}) => {
  const f = await fixture(page);
  const dialog = await openGuildEditor(page);
  await dialog
    .getByRole("textbox", { name: "Guild name", exact: true })
    .fill("Private unsaved draft");
  f.revokeAccess();
  await page.evaluate(() => globalThis.dispatchEvent(new Event("online")));
  await expect(dialog.getByRole("alert")).toHaveText("Sign in to use Guilds.");
  await expect(dialog.locator("#editGuildDetailsForm")).toHaveCount(0);
  await expect(dialog.getByText("Private unsaved draft")).toHaveCount(0);
  await expect(
    dialog.getByRole("button", { name: "Save Guild", exact: true }),
  ).toHaveCount(0);
  expect(f.commands).toHaveLength(0);
});

test("admin promotion preserves metadata draft but never grants new identity controls until reopen", async ({
  page,
}) => {
  const f = await fixture(page, { guild: { role: "admin" } });
  const dialog = await openGuildEditor(page);
  const input = dialog.getByRole("textbox", { name: "Guild name", exact: true });
  await input.fill("Promoted metadata");
  const before = f.detailReads();
  f.changeRole("owner");
  await page.evaluate(() => globalThis.dispatchEvent(new Event("online")));
  await expect.poll(f.detailReads).toBeGreaterThan(before);
  await expect(
    dialog.getByRole("button", { name: "Save Guild", exact: true }),
  ).toBeEnabled();
  await expect(input).toHaveValue("Promoted metadata");
  await expect(dialog.locator(".guildEmblemPreview")).toHaveCount(0);
  await expect(
    dialog.getByRole("textbox", { name: "Guild tag", exact: true }),
  ).toHaveCount(0);
  await dialog.getByRole("button", { name: "Save Guild", exact: true }).click();
  await expect(
    dialog.getByRole("heading", { name: "Promoted metadata", level: 3 }),
  ).toBeVisible();
  expect(f.commands[0]).not.toHaveProperty("identity");
  await dialog.getByRole("button", { name: "Edit Guild", exact: true }).click();
  await expect(
    dialog.getByRole("textbox", { name: "Guild tag", exact: true }),
  ).toHaveValue("OAK1");
});

test("Account badge privacy previews a paginated primary, retries exact opt-in, revokes and fails closed", async ({
  page,
}, info) => {
  const f = await fixture(page, {
    primary: true,
    primaryOffPage: true,
    badgeInterrupt: true,
    viewport: { width: 390, height: 844 },
  });
  const account = await openAccount(page);
  await account.getByRole("button", { name: "Guild Badge", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Guild Badge" });
  const toggle = dialog.getByRole("switch", { name: "Show Guild Badge" });
  await expect(toggle).not.toBeChecked();
  await expect(toggle).toBeEnabled();
  await expect(
    dialog.getByLabel("Guild tag OAK1, Oak symbol, Forest color, Shield shape"),
  ).toBeVisible();
  expect(f.detailReads()).toBeGreaterThan(0);
  expect(f.badgeCommands).toHaveLength(0);
  await toggle.focus();
  await page.keyboard.press("Space");
  await expect(dialog.getByText("Badge response interrupted")).toBeVisible();
  await expect(toggle).toBeDisabled();
  await dialog.getByRole("button", { name: "Retry Badge Update" }).click();
  await expect(toggle).toBeChecked();
  expect(f.badgeCommands[0]).toEqual(f.badgeCommands[1]);
  await page.screenshot({
    path: info.outputPath("guild-badge-privacy.png"),
    animations: "disabled",
  });
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  expect(f.visible()).toBe(false);
  expect(f.badgeCommands[2]).toMatchObject({
    op: "set_badge_visibility",
    visible: false,
  });
  f.denyBadge();
  await page.evaluate(() => globalThis.dispatchEvent(new Event("online")));
  await expect(dialog.getByText("Sign in to use Guilds.")).toBeVisible();
  await expect(dialog.locator(".guildBadgePreferencePreview")).toHaveCount(0);
  await expect(toggle).toBeDisabled();
});

test("Account badge acknowledged write only permits refresh when response data fails", async ({
  page,
}) => {
  const f = await fixture(page, {
    primary: true,
    badgeRefreshFailure: true,
    viewport: { width: 1280, height: 800 },
  });
  const account = await openAccount(page);
  await account.getByRole("button", { name: "Guild Badge", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Guild Badge" });
  const toggle = dialog.getByRole("switch", { name: "Show Guild Badge" });
  await expect(toggle).toBeEnabled();
  await toggle.click();
  await expect(dialog.getByText("Fixture preference refresh interrupted")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Retry Badge Update" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Refresh Guild Badge" }).click();
  await expect(toggle).toBeChecked();
  expect(f.badgeCommands).toHaveLength(1);
});

test("unclaimed primary guild cannot enable badge sharing", async ({ page }) => {
  const f = await fixture(page, {
    primary: true,
    guild: { tag: undefined, crest: undefined },
  });
  const account = await openAccount(page);
  await account.getByRole("button", { name: "Guild Badge", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Guild Badge" });
  await expect(dialog.getByRole("switch", { name: "Show Guild Badge" })).toBeDisabled();
  await expect(
    dialog.getByText(
      "Your primary guild needs a claimed tag and crest to display its badge.",
    ),
  ).toBeVisible();
  expect(f.badgeCommands).toHaveLength(0);
});
