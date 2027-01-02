import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";
test("Attendance requires explicit visibility and reuses an interrupted request without sharing location", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await stubMobileApp(page);
  await page.route("**/src/lib/auth.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
 const session={user:{id:"owner",email:"owner@example.invalid"},access_token:"fixture-token"};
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
          : { people: [], blocked: [] },
    }),
  );
  const slot = { seasonId: "00000000-0000-4000-8000-000000000011", openingId: null };
  const choices = [
    { ...slot, label: "Fixture Season", startDate: "2027-10-09", endDate: "2027-10-10" },
  ];
  let current = null,
    reads = 0;
  const writes = [];
  await page.route("**/api/attendance", (r) => {
    const b = r.request().postDataJSON();
    expect(b.festivalId).toBe(1);
    expect(r.request().headers().authorization).toBe("Bearer fixture-token");
    expect(b).not.toHaveProperty("coordinate");
    expect(b).not.toHaveProperty("latitude");
    if (b.op === "list" && ++reads === 1)
      return r.fulfill({
        status: 503,
        json: { message: "Fixture attendance unavailable" },
      });
    if (b.op === "set") {
      writes.push(b);
      current = b.visibility;
      if (writes.length === 1)
        return r.fulfill({ status: 503, json: { message: "Fixture write interrupted" } });
    } else if (b.op === "remove") {
      writes.push(b);
      current = null;
    }
    return r.fulfill({
      json: {
        choices,
        mine: current ? [{ ...slot, visibility: current }] : [],
        friends: [{ ...slot, id: "fixture-peer", username: "Fixture Friend" }],
      },
    });
  });
  await page.goto("/");
  await page.locator('[data-id="1"]').click();
  const entry = page.getByRole("button", { name: "Attendance", exact: true });
  await expect(entry).toBeVisible();
  expect(reads).toBe(0);
  await entry.click();
  const dialog = page.getByRole("dialog", { name: "Attendance", exact: true });
  await expect(dialog.getByRole("alert")).toContainText("Fixture attendance unavailable");
  await dialog.getByRole("button", { name: "Refresh Plans" }).click();
  await expect(dialog.getByLabel("Visible To")).toHaveValue("private");
  await expect(dialog.getByRole("region", { name: "Friends Attending" })).toContainText(
    "Fixture Friend",
  );
  await dialog.getByRole("button", { name: "Add Plan" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Fixture write interrupted");
  await dialog.getByRole("button", { name: "Refresh Plans" }).click();
  await dialog.getByRole("button", { name: "Retry Same Update" }).click();
  await expect(dialog.getByText("Plan Saved")).toBeVisible();
  expect(writes[0]).toEqual(writes[1]);
  expect(writes[0].visibility).toBe("private");
  await dialog.getByLabel("Visible To").selectOption("friends");
  await dialog.getByRole("button", { name: "Save Plan" }).click();
  await expect(dialog.getByRole("region", { name: "Planned Visits" })).toContainText(
    "Friends",
  );
  expect(writes[2].visibility).toBe("friends");
  await dialog.getByRole("button", { name: "Remove Plan" }).click();
  await expect(dialog.getByRole("button", { name: "Add Plan" })).toBeEnabled();
  expect(writes[3].op).toBe("remove");
  await page.evaluate(() => {
    Object.defineProperty(globalThis.document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    globalThis.document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("Fixture Friend")).toHaveCount(0);
});
