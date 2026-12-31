import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { enterGuild, gid } from "./fixtures/guild-activity.js";

for (const role of ["owner", "admin"])
  test(`confirmed Guild invitation QR and explicit local copy/share for ${role}`, async ({
    page,
  }, info) => {
    const changes = [];
    await page.addInitScript(() => {
      globalThis.fixtureClipboard = [];
      globalThis.fixtureShares = [];
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (value) => {
            globalThis.fixtureClipboard.push(value);
          },
        },
      });
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: async (value) => {
          globalThis.fixtureShares.push(value);
        },
      });
      Object.defineProperty(navigator, "canShare", {
        configurable: true,
        value: () => true,
      });
    });
    await page.route("**/api/guild-feed", (r) => r.fulfill({ json: { items: [] } }));
    await page.route("**/api/guild-events", (r) => r.fulfill({ json: { items: [] } }));
    await enterGuild(page, {
      primary: true,
      guildRoute: (r, guild) => {
        const body = r.request().postDataJSON();
        if (body.op === "list")
          return r.fulfill({
            json: {
              guilds: [{ ...guild, role }],
              invites: [],
              hasMoreGuilds: false,
              primaryGuildId: gid,
            },
          });
        if (body.op === "detail")
          return r.fulfill({
            json: {
              guild: { ...guild, role },
              members: [],
              pendingInvites: [],
              hasMoreMembers: false,
              canClaim: false,
              primaryGuildId: gid,
            },
          });
        if (body.op === "own_badge") return r.fulfill({ json: { badge: null } });
        expect(["create_link", "revoke_link"]).toContain(body.op);
        expect(body.guildId).toBe(gid);
        expect(body.token).toMatch(/^[a-f0-9-]{36}$/i);
        changes.push(body);
        return r.fulfill({ json: { ok: true, guildId: gid } });
      },
    });
    const content = page.locator("#friendsModal");
    await content.getByRole("tab", { name: "Members" }).click();
    await content.getByRole("button", { name: "Add Member", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Add Member" });
    await expect(dialog.getByRole("img", { name: "Invitation QR code" })).toHaveCount(0);
    expect(changes).toHaveLength(0);
    await dialog.getByRole("button", { name: "Create One-Time Invitation" }).click();
    await expect.poll(() => changes.length).toBe(1);
    const exactUrl = `https://web.renfo.app/#guild=${changes[0].token}`;
    await expect(
      dialog.getByRole("textbox", { name: "Invitation link", exact: true }),
    ).toHaveValue(exactUrl);
    const qr = dialog.getByRole("img", { name: "Invitation QR code" });
    await expect(qr).toBeVisible();
    await expect(qr.locator("rect")).toHaveAttribute("fill", "#fff");
    await expect(qr.locator("path")).toHaveAttribute("fill", "#000");
    await expect(qr.locator("path")).toHaveAttribute("d", /^M4 4h1v1h-1z/);
    // Save synthetic QR only for independent local decoding, no real invite.
    await qr.screenshot({ path: info.outputPath(`guild-${role}-qr.png`) });
    writeFileSync(
      info.outputPath(`guild-${role}-qr.sha256`),
      createHash("sha256").update(exactUrl).digest("hex"),
    );
    expect(await page.evaluate(() => globalThis.fixtureClipboard.length)).toBe(0);
    expect(await page.evaluate(() => globalThis.fixtureShares.length)).toBe(0);
    await dialog.getByRole("button", { name: "Copy Link" }).click();
    await expect(dialog.getByText("Invitation link copied.")).toBeVisible();
    expect(await page.evaluate(() => globalThis.fixtureClipboard)).toEqual([exactUrl]);
    await dialog.getByRole("button", { name: "Share Invitation" }).click();
    await expect
      .poll(() => page.evaluate(() => globalThis.fixtureShares))
      .toEqual([{ url: exactUrl }]);
    expect(changes).toHaveLength(1);
    await dialog.getByRole("button", { name: "Revoke Code" }).click();
    await expect(qr).toHaveCount(0);
    expect(changes).toHaveLength(2);
    expect(changes[1].token).toBe(changes[0].token);
    if (role === "owner") {
      await dialog.getByRole("button", { name: "Create One-Time Invitation" }).click();
      await expect(qr).toBeVisible();
      expect(changes).toHaveLength(3);
      await page.context().setOffline(true);
      // Live social session safety gate clears private Guild display immediately.
      await expect(qr).toHaveCount(0);
      await page.context().setOffline(false);
      await expect(content.getByRole("tab", { name: "Members" })).toBeVisible();
      await expect(page.getByRole("img", { name: "Invitation QR code" })).toHaveCount(0);
      expect(changes).toHaveLength(3);
    }
  });

test("ambiguous Guild create receipt shows no QR until exact retry; local expiry hides the code", async ({
  page,
}) => {
  const sent = [];
  await page.route("**/api/guild-feed", (r) => r.fulfill({ json: { items: [] } }));
  await page.route("**/api/guild-events", (r) => r.fulfill({ json: { items: [] } }));
  await enterGuild(page, {
    primary: true,
    guildRoute: (r, guild) => {
      const body = r.request().postDataJSON();
      if (body.op === "list")
        return r.fulfill({
          json: {
            guilds: [guild],
            invites: [],
            hasMoreGuilds: false,
            primaryGuildId: gid,
          },
        });
      if (body.op === "detail")
        return r.fulfill({
          json: {
            guild,
            members: [],
            pendingInvites: [],
            hasMoreMembers: false,
            canClaim: false,
            primaryGuildId: gid,
          },
        });
      if (body.op === "own_badge") return r.fulfill({ json: { badge: null } });
      expect(body.op).toBe("create_link");
      sent.push(body);
      return sent.length === 1
        ? r.fulfill({ status: 503, json: { message: "Connection interrupted." } })
        : r.fulfill({ json: { ok: true, guildId: gid } });
    },
  });
  const content = page.locator("#friendsModal");
  await content.getByRole("tab", { name: "Members" }).click();
  await content.getByRole("button", { name: "Add Member", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add Member" });
  await dialog.getByRole("button", { name: "Create One-Time Invitation" }).click();
  await expect(dialog.getByRole("button", { name: "Retry Update" })).toBeVisible();
  await expect(dialog.getByRole("img", { name: "Invitation QR code" })).toHaveCount(0);
  // Suspend the private panel while the first receipt is ambiguous. On
  // re-entry the same owner session must retain the original deadline and receipt.
  await page.context().setOffline(true);
  await expect(dialog).toHaveCount(0);
  await page.evaluate(() => {
    const now = performance.now.bind(performance);
    Object.defineProperty(performance, "now", {
      configurable: true,
      value: () => now() + 23 * 60 * 60 * 1000,
    });
  });
  await page.context().setOffline(false);
  const retry = content.getByRole("button", { name: "Retry Update" });
  await expect(retry).toBeEnabled();
  expect(sent).toHaveLength(1);
  await retry.click();
  await content.getByRole("button", { name: "Add Member", exact: true }).click();
  await expect(dialog.getByRole("img", { name: "Invitation QR code" })).toBeVisible();
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  await page.evaluate(() => {
    const now = performance.now.bind(performance);
    Object.defineProperty(performance, "now", {
      configurable: true,
      value: () => now() + 2 * 60 * 60 * 1000,
    });
    globalThis.document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(dialog.getByRole("img", { name: "Invitation QR code" })).toHaveCount(0);
  await expect(
    dialog.getByText("This invitation may have expired. Create a new invitation."),
  ).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Copy Link" })).toHaveCount(0);
  expect(sent).toHaveLength(2);
});
