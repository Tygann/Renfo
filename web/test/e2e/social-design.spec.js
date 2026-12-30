import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";
for (const [width, height, theme] of [
  [390, 844, "light"],
  [501, 864, "dark"],
  [1280, 900, "dark"],
  [320, 720, "light"],
]) {
  test(`integrated social routes fit ${width}px ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await stubMobileApp(page, { standaloneApp: true });
    // Visual evidence can use the exact existing public SDK bytes without external network during tests.
    if (process.env.RENFO_VISUAL_LUCIDE_FILE)
      await page.route(
        "https://unpkg.com/lucide@1.49.0/dist/umd/lucide.min.js",
        (route) =>
          route.fulfill({
            path: process.env.RENFO_VISUAL_LUCIDE_FILE,
            contentType: "application/javascript",
          }),
      );
    await page.route("**/src/lib/auth.js", (r) =>
      r.fulfill({
        contentType: "text/javascript",
        body: `
    const session={user:{id:"owner",email:"fixture@example.invalid",user_metadata:{display_name:"Fixture Tyler"}},access_token:"fixture-token"};
    export const isAuthConfigured=()=>true;export const getCurrentSession=async()=>session;
    export const getCurrentProfile=async()=>({username:"FaireTyler",role:"user"});export const onAuthStateChange=()=>{};
    export const signInWithPassword=async()=>{};export const signOut=async()=>{};export const signUpWithPassword=async()=>{};
    export const updateCurrentAvatar=async()=>{};export const updateCurrentProfile=async()=>{};export const updateCurrentPassword=async()=>{};export const updateCurrentEmail=async()=>{};
    `,
      }),
    );
    await page.route("**/api/festival-badges", (r) => r.fulfill({ json: [] }));
    await page.route("**/api/meetups", (r) =>
      r.fulfill({
        json: { groups: [], invitations: [], serverNow: new Date().toISOString() },
      }),
    );
    await page.route("**/api/friends", (r) => {
      const b = r.request().postDataJSON();
      return r.fulfill({
        json:
          b.op === "availability"
            ? { enabled: true }
            : b.op === "discoverability"
              ? { discoverable: false }
              : { people: [], blocked: [], candidates: [] },
      });
    });
    await page.route("**/api/guilds", (r) =>
      r.fulfill({ json: { guilds: [], invites: [], hasMoreGuilds: false, badge: null } }),
    );
    const account = page.locator("#settingsAccountView");
    async function check(label) {
      await expect(page.getByRole("dialog", { name: label, exact: true })).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(1);
      const layout = await page
        .locator("#authDialog .settingsPage:not([hidden])")
        .evaluate((el) => {
          const b = el.getBoundingClientRect();
          const body = el.querySelector(".settingsPageBody");
          const dialog = el.closest("#authDialog");
          const actual = [
            ...el.querySelectorAll(
              "button,input,textarea,select,label,p,h2,h3,h4,.settingsRowLabel",
            ),
          ].filter(
            (node) =>
              node.getClientRects().length &&
              !node.closest("[aria-hidden='true']") &&
              !node.closest("[inert]"),
          );
          const outside = actual
            .filter((node) => {
              const r = node.getBoundingClientRect();
              return r.left < b.left - 1 || r.right > b.right + 1;
            })
            .map((node) => ({
              tag: node.tagName,
              label:
                node.getAttribute("aria-label") || node.textContent?.trim().slice(0, 40),
            }));
          const spill = [...el.querySelectorAll("*")]
            .filter((node) => node.getClientRects().length)
            .map((node) => ({ node, r: node.getBoundingClientRect() }))
            .filter(({ r }) => r.left < b.left - 1 || r.right > b.right + 1)
            .map(({ node, r }) => ({
              tag: node.tagName,
              cls: node.getAttribute("class"),
              aria: node.getAttribute("aria-hidden"),
              left: Math.round(r.left),
              right: Math.round(r.right),
            }));
          return {
            inside: b.left >= -1 && b.right <= globalThis.innerWidth + 1,
            bodyOverflow: body.scrollWidth > body.clientWidth + 1,
            outerWidth: el.clientWidth,
            outerScroll: el.scrollWidth,
            dialogWidth: dialog.clientWidth,
            dialogScroll: dialog.scrollWidth,
            outside,
            spill: spill.slice(0, 20),
          };
        });
      console.log("Social layout", width, theme, label, JSON.stringify(layout));
      expect(layout.inside).toBe(true);
      expect(layout.bodyOverflow).toBe(false);
      expect(layout.outside).toEqual([]);
      await expect
        .poll(
          async () =>
            page
              .locator("#authDialog [data-lg-toolbar]:visible")
              .evaluateAll((nodes) =>
                nodes.every(
                  (node) =>
                    node.hasAttribute("data-lg-entered") ||
                    node.hasAttribute("data-lg-fallback"),
                ),
              ),
          { timeout: 15000 },
        )
        .toBe(true);
      await page.screenshot({
        path: info.outputPath(`${label.replaceAll(" ", "-")}-${width}-${theme}.png`),
        animations: "disabled",
      });
    }
    await page.goto("/");
    await page.locator("#accountOpenBtn").click();
    await page.getByRole("button", { name: "Open account", exact: true }).click();
    await expect(account.getByText("FaireTyler", { exact: true })).toBeVisible();
    await expect(
      account.getByRole("button", { name: "Guild Reports", exact: true }),
    ).toHaveCount(0);
    await check("Settings");
    await account.getByRole("button", { name: "Friends", exact: true }).click();
    await expect(page.getByText("No friends yet.")).toBeVisible();
    await check("Friends");
    await expect(page.getByRole("searchbox", { name: "Username" })).toHaveCount(0);
    await page.getByRole("button", { name: "Add Friend", exact: true }).click();
    await expect(page.getByRole("searchbox", { name: "Username" })).toBeVisible();
    await expect(
      page.getByRole("dialog", { name: "Add Friend", exact: true }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("searchbox", { name: "Username" })).toHaveCount(0);
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(account).toBeVisible();
    await account.getByRole("button", { name: "Guilds", exact: true }).click();
    await expect(page.getByText("No guilds yet.")).toBeVisible();
    await check("Guilds");
    await expect(page.getByLabel("Guild name")).toHaveCount(0);
    await expect(page.getByLabel("Invitation code")).toHaveCount(0);
    await page.getByRole("button", { name: "Create Guild", exact: true }).click();
    await expect(page.getByLabel("Guild name")).toBeVisible();
    await expect(
      page.getByRole("dialog", { name: "Create Guild", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Refresh Guilds" })).toHaveCount(0);
    await page.screenshot({
      path: info.outputPath(`Create-Guild-${width}-${theme}.png`),
      animations: "disabled",
    });
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Guilds" })).toBeVisible();
    await page.getByRole("button", { name: "Join Guild", exact: true }).click();
    await expect(page.getByLabel("Invitation code")).toBeVisible();
    await expect(
      page.getByRole("dialog", { name: "Join Guild", exact: true }),
    ).toBeVisible();
    await page.screenshot({
      path: info.outputPath(`Join-Guild-${width}-${theme}.png`),
      animations: "disabled",
    });
    if (width === 501) {
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Back", exact: true }).click();
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await expect(page.locator("#authModal")).toBeHidden();
      await page.locator("#list [data-id='1']").click();
      await expect(page.locator("#detailPanel")).toBeVisible();
      await page.locator("#detailCloseBtn").click();
      await page.locator("#mapFriendsBtn").click();
      await expect(page.getByText("No active meetups.")).toBeVisible();
      await check("Meetups");
    }
  });
}
