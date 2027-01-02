import { expect, test } from "@playwright/test";
import { enterGuild, gid } from "./fixtures/guild-activity.js";
test("Guild announcement preference is explicitly enabled, retried and turned off", async ({
  page,
}) => {
  test.setTimeout(45000);
  let enabled = false,
    revision = 0,
    firstId = null,
    writes = 0;
  const membershipEpoch = "2027-01-01T00:00:00+00:00";
  await page.route("**/api/guild-feed", (r) => r.fulfill({ json: { items: [] } }));
  await page.route("**/api/guild-events", (r) => r.fulfill({ json: { items: [] } }));
  await page.route("**/api/guild-announcements", (r) => {
    const b = r.request().postDataJSON();
    expect(r.request().headers().authorization).toBe("Bearer fixture-token");
    expect(b.guildId).toBe(gid);
    if (b.op === "read")
      return r.fulfill({ json: { enabled, revision, membershipEpoch } });
    if (b.op === "enable") {
      writes++;
      firstId ??= b.requestId;
      expect(b.requestId).toBe(firstId);
      expect(b.revision).toBe(0);
      expect(b.membershipEpoch).toBe(membershipEpoch);
      enabled = true;
      revision = 1;
      if (writes === 1)
        return r.fulfill({
          status: 503,
          json: { message: "Fixture preference interrupted" },
        });
    } else if (b.op === "disable") {
      enabled = false;
      revision = 2;
    } else return r.fulfill({ status: 599, json: {} });
    return r.fulfill({ json: { enabled, revision, membershipEpoch } });
  });
  await enterGuild(page);
  await page.getByRole("tab", { name: "Members" }).click();
  await page.getByRole("button", { name: "Announcement Notifications" }).click();
  const region = page.getByRole("region", { name: "Announcement Notifications" }),
    toggle = region.getByRole("checkbox", { name: "Guild Announcement Alerts" });
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(region.getByText("Fixture preference interrupted")).toBeVisible();
  await expect(toggle).toBeDisabled();
  await region.getByRole("button", { name: "Retry same update" }).click();
  await expect(toggle).toBeChecked();
  expect(writes).toBe(2);
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(region.getByText("Announcement alerts disabled.")).toBeVisible();
});
