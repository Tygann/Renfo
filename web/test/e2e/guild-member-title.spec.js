import { expect, test } from "@playwright/test";
import { enterGuild, gid } from "./fixtures/guild-activity.js";
const peer = "00000000-0000-4000-8000-000000000999";

async function setup(
  page,
  { role = "owner", initialTitle = "Scout", mode = "normal", width = 390 } = {},
) {
  let title = initialTitle,
    writes = [],
    failRefresh = false,
    stale = mode === "stale";
  await page.route("**/api/guild-feed", (r) => r.fulfill({ json: { items: [] } }));
  await enterGuild(page, {
    primary: true,
    width,
    guildRoute: (r, source) => {
      const body = r.request().postDataJSON();
      const guild = { ...source, role };
      if (body.op === "list")
        return r.fulfill({ json: { guilds: [guild], invites: [], primaryGuildId: gid } });
      if (body.op === "own_badge") return r.fulfill({ json: { badge: null } });
      if (body.op === "detail") {
        if (failRefresh) {
          failRefresh = false;
          return r.fulfill({
            status: 503,
            json: { message: "Fixture refresh interrupted" },
          });
        }
        return r.fulfill({
          json: {
            guild,
            members: [
              {
                id: peer,
                username: "Fixture Peer",
                role: "member",
                ...(title ? { title } : {}),
              },
            ],
            pendingInvites: [],
            primaryGuildId: gid,
          },
        });
      }
      if (body.op === "set_member_title") {
        expect(role).toBe("owner");
        expect(body.guildId).toBe(gid);
        expect(body.targetId).toBe(peer);
        writes.push(body);
        if (mode === "revoked")
          return r.fulfill({ status: 404, json: { message: "Member unavailable" } });
        if (stale) {
          stale = false;
          title = "Captain";
          return r.fulfill({
            status: 409,
            json: { message: "Refresh Guilds before trying again." },
          });
        }
        if (writes.length === 1 && mode === "lost") {
          title = body.title;
          return r.fulfill({ status: 503, json: { message: "Connection interrupted" } });
        }
        if (mode === "lost" && writes.length === 2) expect(body).toEqual(writes[0]);
        else expect(body.expectedTitle).toBe(title);
        title = body.title;
        if (mode === "refresh" && writes.length === 1) failRefresh = true;
        return r.fulfill({ json: { ok: true, guildId: gid } });
      }
      return r.fulfill({ status: 599, json: { message: "Unexpected fixture request" } });
    },
  });
  await page.getByRole("tab", { name: "Members" }).click();
  return { writes };
}

test("owner edits cosmetic title with exact retry and explicit clear", async ({
  page,
}, info) => {
  const { writes } = await setup(page, { mode: "lost" });
  const row = page.locator(".guildMemberIdentity");
  await expect(row.locator(".guildMemberTitle")).toHaveText("Scout");
  await page.getByRole("button", { name: "Edit title for Fixture Peer" }).click();
  const dialog = page.getByRole("dialog", { name: "Title for Fixture Peer" });
  await expect(dialog).toBeVisible();
  expect(
    await dialog.evaluate((el) => globalThis.getComputedStyle(el).backgroundColor),
  ).toMatch(/^rgb\(/);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Edit title for Fixture Peer" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Edit title for Fixture Peer" }).click();
  await dialog.getByRole("textbox", { name: "Title", exact: true }).fill("🛡".repeat(25));
  await expect(dialog.getByRole("button", { name: "Save Title" })).toBeDisabled();
  await dialog.getByRole("textbox", { name: "Title", exact: true }).fill("  Herald  ");
  await expect(
    dialog.getByLabel("Title preview").locator(".guildMemberTitle"),
  ).toHaveText("Herald");
  await page.screenshot({
    path: info.outputPath("guild-title-preview.png"),
    animations: "disabled",
  });
  await dialog.getByRole("button", { name: "Save Title" }).click();
  await expect(dialog.getByText("Connection interrupted")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Retry same title update" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row.locator(".guildMemberTitle")).toHaveText("Herald");
  expect(writes[0]).toEqual(writes[1]);
  expect(writes[0]).toMatchObject({ title: "Herald", expectedTitle: "Scout" });
  await page.getByRole("button", { name: "Edit title for Fixture Peer" }).click();
  await dialog.getByRole("textbox", { name: "Title", exact: true }).fill(" ");
  await dialog.getByRole("button", { name: "Save Title" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row.locator(".guildMemberTitle")).toHaveCount(0);
  expect(writes[2]).toMatchObject({ title: null, expectedTitle: "Herald" });
  await expect(row).toHaveText("Fixture Peer · member");
});

test("title CAS conflict retains draft and requires latest review", async ({
  page,
}, info) => {
  await page.emulateMedia({ colorScheme: "dark" });
  const { writes } = await setup(page, { mode: "stale", width: 501 });
  await page.getByRole("button", { name: "Edit title for Fixture Peer" }).click();
  const dialog = page.getByRole("dialog", { name: "Title for Fixture Peer" });
  const field = dialog.getByRole("textbox", { name: "Title", exact: true });
  await field.fill("Herald");
  await dialog.getByRole("button", { name: "Save Title" }).click();
  await expect(dialog.getByText("Refresh Guilds before trying again.")).toBeVisible();
  await expect(field).toHaveValue("Herald");
  await expect(dialog.getByRole("button", { name: "Save Title" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Refresh latest title" }).click();
  await expect(field).toHaveValue("Herald");
  await expect(dialog.getByLabel("Current title")).toHaveText("Current title: Captain");
  expect(
    await dialog.evaluate((el) => globalThis.getComputedStyle(el).backgroundColor),
  ).toMatch(/^rgb\(/);
  await page.screenshot({
    path: info.outputPath("guild-title-preview-dark.png"),
    animations: "disabled",
  });
  await dialog.getByRole("button", { name: "Save Title" }).click();
  await expect(dialog).toHaveCount(0);
  expect(writes[1]).toMatchObject({ title: "Herald", expectedTitle: "Captain" });
  expect(writes[1].requestId).not.toBe(writes[0].requestId);
});

test("confirmed title mutation with failed refresh only retries read", async ({
  page,
}) => {
  const { writes } = await setup(page, { mode: "refresh", width: 1280 });
  await page.getByRole("button", { name: "Edit title for Fixture Peer" }).click();
  const dialog = page.getByRole("dialog", { name: "Title for Fixture Peer" });
  await dialog.getByRole("textbox", { name: "Title", exact: true }).fill("Herald");
  await dialog.getByRole("button", { name: "Save Title" }).click();
  await expect(dialog.getByText("Fixture refresh interrupted")).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Retry same title update" }),
  ).toHaveCount(0);
  await dialog.getByRole("button", { name: "Refresh confirmed title" }).click();
  await expect(dialog).toHaveCount(0);
  expect(writes).toHaveLength(1);
  await expect(page.locator(".guildMemberIdentity .guildMemberTitle")).toHaveText(
    "Herald",
  );
});

for (const role of ["admin", "member"])
  test(`${role} sees private title but cannot edit`, async ({ page }) => {
    const { writes } = await setup(page, { role, width: role === "admin" ? 320 : 1280 });
    await expect(page.locator(".guildMemberIdentity .guildMemberTitle")).toHaveText(
      "Scout",
    );
    await expect(
      page.getByRole("button", { name: "Edit title for Fixture Peer" }),
    ).toHaveCount(0);
    expect(writes).toHaveLength(0);
  });

test("first title sends explicit null expectation, owner authorization loss clears private edit", async ({
  page,
}) => {
  const { writes } = await setup(page, { initialTitle: null, mode: "revoked" });
  await page.getByRole("button", { name: "Edit title for Fixture Peer" }).click();
  const dialog = page.getByRole("dialog", { name: "Title for Fixture Peer" });
  await dialog.getByRole("textbox", { name: "Title", exact: true }).fill("Scout");
  await dialog.getByRole("button", { name: "Save Title" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByText("Guild membership or permissions changed. Refresh Guilds."),
  ).toBeVisible();
  await expect(page.locator(".guildMemberIdentity")).toHaveCount(0);
  await expect(page.locator(".guildHubHero")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Fixture Guild", exact: true }),
  ).toHaveCount(0);
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ title: "Scout", expectedTitle: null });
});
