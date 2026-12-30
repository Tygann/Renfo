import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";
async function fixture(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubMobileApp(page, { standaloneApp: true });
  if (process.env.RENFO_VISUAL_LUCIDE_FILE)
    await page.route("https://unpkg.com/lucide@1.49.0/dist/umd/lucide.min.js", (route) =>
      route.fulfill({
        path: process.env.RENFO_VISUAL_LUCIDE_FILE,
        contentType: "application/javascript",
      }),
    );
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
  };
  let primary = null,
    visible = false,
    writes = 0;
  const checks = [];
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
    if (b.op === "list")
      return r.fulfill({ json: { guilds: [guild], invites: [], ...preference } });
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
      visible = b.visible;
    } else if (b.op === "set_identity_with_emblem") {
      expect(b.expectedTag).toBe(guild.tag);
      writes++;
      expect(b.emblemColor).toBe("ocean");
      expect(b.emblemShape).toBe("hexagon");
      guild = {
        ...guild,
        tag: b.tag,
        crest: b.crest,
        emblemColor: b.emblemColor,
        emblemShape: b.emblemShape,
      };
    } else throw Error("Unexpected operation " + b.op);
    expect(b.requestId).toBeTruthy();
    return r.fulfill({ json: { ok: true, guildId: id } });
  });
  return { writes: () => writes, visible: () => visible, reports: () => reports, checks };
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
  const dialog = page.locator("#authDialog");
  await expect(dialog).toHaveAttribute("aria-label", "Guilds");
  await expect(
    dialog.getByLabel("Guild tag OAK1, Oak symbol, Forest color, Shield shape").first(),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Edit Guild Identity" }).click();
  await expect(dialog).toHaveAttribute("aria-label", "Edit Guild");
  const initialEditor = dialog.locator("#editGuildIdentityForm");
  await expect(initialEditor.getByText("Identity", { exact: true })).toHaveCount(0);
  await expect(
    initialEditor.getByRole("textbox", { name: "Guild tag", exact: true }),
  ).toHaveValue("OAK1");
  await expect(
    dialog.getByRole("button", { name: "Save Guild Identity" }),
  ).toBeDisabled();
  if (process.env.RENFO_VISUAL_LUCIDE_FILE)
    await expect(
      dialog.getByRole("button", { name: "Back", exact: true }).locator("svg").first(),
    ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("Edit-Guild.png"),
    animations: "disabled",
  });
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await expect(dialog).toHaveAttribute("aria-label", "Guilds");
  expect(fixtureState.writes()).toBe(0);
  await dialog.getByRole("button", { name: "Make Primary Guild" }).click();
  const setting = dialog.getByLabel("Show guild badge to accepted friends");
  await expect(setting).not.toBeChecked();
  await setting.click();
  await expect(setting).toBeChecked();
  await expect(dialog.getByRole("button", { name: "Refresh Guilds" })).toBeVisible();
  await dialog.getByRole("button", { name: "Edit Guild Identity" }).click();
  await expect(dialog).toHaveAttribute("aria-label", "Edit Guild");
  const identityEditor = dialog.locator("#editGuildIdentityForm");
  await expect(identityEditor.getByText("Identity", { exact: true })).toHaveCount(0);
  await expect(
    identityEditor.locator(".guildIdentityCard .detailEditRowLabel"),
  ).toHaveText("Tag");
  await expect(
    identityEditor.getByRole("textbox", { name: "Guild tag", exact: true }),
  ).toHaveValue("OAK1");
  await expect(identityEditor.getByText("Emblem", { exact: true })).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Save Guild Identity" }),
  ).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Refresh Guilds" })).toHaveCount(0);
  await expect(
    dialog.getByRole("button", { name: "Save Guild Identity" }),
  ).toHaveAttribute("form", "editGuildIdentityForm");
  await dialog.getByRole("button", { name: "Color: Forest" }).click();
  await page.getByRole("menuitemradio", { name: "Ocean" }).click();
  await dialog.getByRole("button", { name: "Shape: Shield" }).click();
  await page.getByRole("menuitemradio", { name: "Hexagon" }).click();
  await expect(dialog.getByRole("button", { name: "Symbol: Oak" })).toBeVisible();
  await dialog.getByRole("button", { name: "Save Guild Identity" }).click();
  await expect(
    dialog.getByLabel("Guild tag OAK1, Oak symbol, Ocean color, Hexagon shape").first(),
  ).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-label", "Guilds");
  await expect(dialog.getByRole("button", { name: "Edit Guild Identity" })).toBeFocused();
  await expect(dialog.getByRole("button", { name: "Refresh Guilds" })).toBeVisible();
  await dialog.getByRole("button", { name: "Edit Guild Identity" }).click();
  await expect(
    dialog.getByRole("button", { name: "Save Guild Identity" }),
  ).toBeDisabled();
  expect(fixtureState.writes()).toBe(1);
  expect(fixtureState.checks).toEqual([]);
  await expect(dialog.getByRole("button", { name: "Check Tag" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Symbol: Oak" }).click();
  await page.getByRole("menuitemradio", { name: "Crown" }).click();
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await expect(dialog).toHaveAttribute("aria-label", "Guilds");
  expect(fixtureState.writes()).toBe(1);
  await dialog.getByRole("button", { name: "Edit Guild Identity" }).click();
  await expect(dialog.getByRole("button", { name: "Symbol: Oak" })).toBeVisible();
  await dialog.getByLabel("Guild tag", { exact: true }).fill("RUNE");
  await expect(dialog.getByText("Tag is available.")).toBeVisible();
  expect(fixtureState.checks).toEqual(["RUNE"]);
  await dialog.getByRole("button", { name: "Symbol: Oak" }).click();
  await page.getByRole("menuitemradio", { name: "Rose" }).click();
  await expect(dialog.getByRole("button", { name: "Color: Ocean" })).toBeVisible();
  await expect(dialog.locator(".guildEmblemPreview")).toHaveAttribute(
    "aria-label",
    "Emblem preview: Rose symbol, Ocean color, Hexagon shape",
  );
  await dialog.getByRole("button", { name: "Save Guild Identity" }).click();
  expect(fixtureState.writes()).toBe(1);
  await expect(dialog.getByText(/old tag is released immediately/)).toBeVisible();
  await dialog.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(dialog.locator(".guildBadge").first()).toHaveText("RUNE");
  expect(fixtureState.writes()).toBe(2);
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await expect(
    dialog.getByRole("button", { name: "Fixture Guild", exact: true }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  const account = page.locator("#settingsAccountView");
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
  await page.getByRole("button", { name: "Fixture Guild", exact: true }).click();
  await dialog.getByRole("button", { name: "Clear Primary Guild" }).click();
  await expect(setting).toHaveCount(0);
  expect(fixtureState.visible()).toBe(false);
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await expect(
    dialog.getByRole("button", { name: "Fixture Guild", exact: true }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await expect(
    account.getByLabel("Guild tag RUNE, Rose symbol, Ocean color, Hexagon shape"),
  ).toHaveCount(0);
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
  await expect(compact.locator("svg")).toHaveCSS("width", "18px");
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
