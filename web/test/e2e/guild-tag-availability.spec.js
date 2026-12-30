import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";

test("automatic guild tag checks debounce, deduplicate, reject stale results and recover without blocking authoritative submit", async ({
  page,
}) => {
  test.setTimeout(45000);
  await page.setViewportSize({ width: 390, height: 844 });
  await stubMobileApp(page, { standaloneApp: true });
  await page.route("**/src/lib/auth.js", (r) =>
    r.fulfill({
      contentType: "text/javascript",
      body: `
  const session={user:{id:"owner",email:"fixture@example.invalid"},access_token:"fixture-token"};export const isAuthConfigured=()=>true;export const getCurrentSession=async()=>session;export const getCurrentProfile=async()=>({username:"Fixture",role:"user"});export const onAuthStateChange=()=>{};export const signInWithPassword=async()=>{};export const signOut=async()=>{};export const signUpWithPassword=async()=>{};export const updateCurrentAvatar=async()=>{};export const updateCurrentProfile=async()=>{};export const updateCurrentPassword=async()=>{};export const updateCurrentEmail=async()=>{};
  `,
    }),
  );
  await page.route("**/api/festival-badges", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/friends", (r) =>
    r.fulfill({ json: { enabled: true, people: [], blocked: [] } }),
  );
  const checks = [],
    writes = [];
  let releaseOld,
    releaseTimeout,
    failures = 0;
  const old = new Promise((resolve) => {
    releaseOld = resolve;
  });
  const hang = new Promise((resolve) => {
    releaseTimeout = resolve;
  });
  await page.route("**/api/guild-directory", (r) =>
    r.fulfill({
      json:
        r.request().postDataJSON().op === "visibility"
          ? { discoverable: false }
          : { items: [], hasMore: false },
    }),
  );
  await page.route("**/api/guilds", async (r) => {
    const body = r.request().postDataJSON();
    if (body.op === "tag_availability") {
      expect(r.request().headers().authorization).toBe("Bearer fixture-token");
      expect(Object.keys(body).sort()).toEqual(["op", "tag"]);
      checks.push(body.tag);
      if (body.tag === "OLD1") {
        await old;
        return r.fulfill({ json: { available: false } }).catch(() => {});
      }
      if (body.tag === "TIME" && checks.filter((x) => x === "TIME").length === 1) {
        await hang;
        return r.fulfill({ json: { available: true } }).catch(() => {});
      }
      if (body.tag === "ERR1" && failures++ === 0)
        return r.fulfill({ status: 503, json: { message: "Fixture outage" } });
      if (body.tag === "TAKEN") return r.fulfill({ json: { available: false } });
      return r.fulfill({ json: { available: true } });
    }
    if (body.op === "create_with_emblem") {
      writes.push(body);
      return r.fulfill({
        status: 409,
        json: { message: "That tag is unavailable. Choose another." },
      });
    }
    return r.fulfill({ json: { guilds: [], invites: [], badge: null } });
  });
  await page.goto("/");
  await page.locator("#accountOpenBtn").click();
  await page.getByRole("button", { name: "Open account", exact: true }).click();
  await page
    .locator("#settingsAccountView")
    .getByRole("button", { name: "Guilds", exact: true })
    .click();
  await page.getByRole("button", { name: "Create Guild", exact: true }).click();
  const tag = page.getByLabel("Guild tag", { exact: true }),
    submit = page.getByRole("button", { name: "Create Guild", exact: true }),
    status = page.locator("#guild-tag-status");
  await page.getByLabel("Guild name").fill("Fixture Guild");
  await tag.fill("1A");
  await expect(tag).toHaveAttribute("aria-invalid", "true");
  await expect(status).toContainText("Use 3–6");
  await expect(submit).toBeDisabled();
  await page.waitForTimeout(1100);
  expect(checks).toEqual([]);
  await tag.fill("ab1");
  await page.waitForTimeout(180);
  await tag.fill("ab2");
  await page.waitForTimeout(180);
  await tag.fill("ab3");
  await expect(tag).toHaveValue("AB3");
  await expect(status).toHaveText("Tag is available.");
  await expect(status).toHaveAttribute("role", "status");
  await expect(status).toHaveCSS("position", "absolute");
  await expect(status).toHaveCSS("clip-path", "inset(50%)");
  await expect(page.locator(".guildTagStatusLine")).toHaveCSS("height", "0px");
  await expect(page.locator(".guildTagIndicator[data-state=available]")).toBeVisible();
  await expect(tag).toHaveAttribute(
    "aria-describedby",
    "guild-tag-help guild-tag-status",
  );

  expect(checks).toEqual(["AB3"]);
  await tag.blur();
  await tag.focus();
  await page.waitForTimeout(1100);
  expect(checks).toEqual(["AB3"]);
  await tag.fill("old1");
  await expect.poll(() => checks).toEqual(["AB3", "OLD1"]);
  await tag.fill("new1");
  await expect(status).toHaveText("Tag is available.");
  expect(checks).toEqual(["AB3", "OLD1", "NEW1"]);
  releaseOld();
  await page.waitForTimeout(200);
  await expect(status).toHaveText("Tag is available.");
  await tag.fill("AB3");
  await expect(status).toHaveText("Tag is available.");
  expect(checks).toHaveLength(3);
  await tag.fill("TAKEN");
  await expect(status).toContainText("Tag is unavailable");
  await expect(tag).toHaveAttribute("aria-invalid", "true");
  await expect(submit).toBeDisabled();
  await tag.fill("ERR1");
  await expect(status).toHaveText("Could not check availability.");
  await expect(submit).toBeEnabled();
  await page.waitForTimeout(1100);
  expect(checks.filter((x) => x === "ERR1")).toHaveLength(1);
  await page.getByRole("button", { name: "Retry availability" }).click();
  await expect(status).toHaveText("Tag is available.");
  expect(checks.filter((x) => x === "ERR1")).toHaveLength(2);
  await tag.fill("TIME");
  await expect(status).toHaveText("Could not check availability.", { timeout: 12000 });
  await expect(submit).toBeEnabled();
  releaseTimeout();
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("That tag is unavailable");
  expect(writes).toHaveLength(1);
  expect(writes[0].tag).toBe("TIME");
  await tag.fill("BACK1");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Guilds" })).toBeVisible();
  await page.waitForTimeout(1100);
  expect(checks).not.toContain("BACK1");
  await page.getByRole("button", { name: "Create Guild", exact: true }).click();
  await expect(page.getByLabel("Guild tag", { exact: true })).toHaveValue("");
  await expect(page.locator("#guild-tag-status")).toHaveText("");
});
