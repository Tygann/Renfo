import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";
test("owner identity, primary opt-in and rename confirmation on actual Guilds entry", async ({
  page,
}) => {
  test.setTimeout(45000);
  await page.setViewportSize({ width: 390, height: 844 });
  await stubMobileApp(page, { standaloneApp: true });
  await page.route("**/src/lib/auth.js", (r) =>
    r.fulfill({
      contentType: "text/javascript",
      body: `
 const session={user:{id:"owner",email:"fixture@example.invalid"},access_token:"fixture-token"};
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
                  guildBadge: { tag: "ALLY", crest: "moon" },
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
  await page.route("**/api/guilds", (r) => {
    const b = r.request().postDataJSON();
    expect(r.request().headers().authorization).toBe("Bearer fixture-token");
    expect(b).not.toHaveProperty("location");
    const preference = { primaryGuildId: primary, badgeVisible: visible };
    if (b.op === "own_badge")
      return r.fulfill({
        json: { badge: visible ? { tag: guild.tag, crest: guild.crest } : null },
      });
    if (b.op === "list")
      return r.fulfill({ json: { guilds: [guild], invites: [], ...preference } });
    if (b.op === "detail")
      return r.fulfill({
        json: { guild, members: [], pendingInvites: [], ...preference },
      });
    if (b.op === "tag_availability") return r.fulfill({ json: { available: true } });
    if (b.op === "set_primary") {
      primary = b.guildId ?? null;
      visible = false;
    } else if (b.op === "set_badge_visibility") {
      expect(primary).toBe(id);
      expect(b.guildId).toBe(id);
      visible = b.visible;
    } else if (b.op === "set_identity") {
      expect(b.expectedTag).toBe(guild.tag);
      writes++;
      guild = { ...guild, tag: b.tag, crest: b.crest };
    } else throw Error("Unexpected operation " + b.op);
    expect(b.requestId).toBeTruthy();
    return r.fulfill({ json: { ok: true, guildId: id } });
  });
  await page.goto("/");
  await page.locator("#accountOpenBtn").click();
  await page.getByRole("button", { name: "Open account", exact: true }).click();
  await page
    .locator("#settingsAccountView")
    .getByRole("button", { name: "Guilds", exact: true })
    .click();
  await page.getByRole("button", { name: "Fixture Guild", exact: true }).click();
  const dialog = page.locator("#authDialog");
  await expect(dialog).toHaveAttribute("aria-label", "Guilds");
  await expect(
    dialog.getByLabel("Guild tag OAK1, Forest Oak crest").first(),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Make Primary Guild" }).click();
  const setting = dialog.getByLabel("Show guild badge to accepted friends");
  await expect(setting).not.toBeChecked();
  await setting.click();
  await expect(setting).toBeChecked();
  await dialog.getByLabel("Guild tag", { exact: true }).fill("RUNE");
  await dialog.getByLabel("Guild crest").selectOption("rose");
  await dialog.getByRole("button", { name: "Save Guild Identity" }).click();
  expect(writes).toBe(0);
  await expect(dialog.getByText(/old tag is released immediately/)).toBeVisible();
  await dialog.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(dialog.locator(".guildBadge").first()).toHaveText("RUNE");
  expect(writes).toBe(1);
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await expect(
    dialog.getByRole("button", { name: "Fixture Guild", exact: true }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  const account = page.locator("#settingsAccountView");
  await expect(account.getByLabel("Guild tag RUNE, Crimson Rose crest")).toBeVisible();
  await account.getByRole("button", { name: "Guilds", exact: true }).click();
  await page.getByRole("button", { name: "Fixture Guild", exact: true }).click();
  await dialog.getByRole("button", { name: "Clear Primary Guild" }).click();
  await expect(setting).toHaveCount(0);
  expect(visible).toBe(false);
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await expect(
    dialog.getByRole("button", { name: "Fixture Guild", exact: true }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await expect(account.getByLabel("Guild tag RUNE, Crimson Rose crest")).toHaveCount(0);
  await account.getByRole("button", { name: "Friends", exact: true }).click();
  const friends = page.getByRole("dialog", { name: "Friends" });
  await expect(friends.getByLabel("Guild tag ALLY, Midnight Moon crest")).toBeVisible();
  await expect(friends.getByLabel("Guild tag HIDE, Golden Sun crest")).toHaveCount(0);
  await friends
    .getByRole("button", { name: "Report Guild Badge of Accepted Friend" })
    .click();
  const report = friends.getByRole("group", { name: "Report badge" });
  await report.getByRole("button", { name: "Submit Report" }).click();
  await expect(report.getByText("Fixture report interrupted")).toBeVisible();
  await report.getByRole("button", { name: "Retry Report" }).click();
  await expect(friends.getByText("Report submitted for review.")).toBeVisible();
  expect(reports).toBe(2);
});
