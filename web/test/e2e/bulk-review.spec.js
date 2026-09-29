import { expect, test } from "@playwright/test";
const bot = "d1be6ffb-c3d6-47a9-b0aa-dcb9bd90798d";
const rows = Array.from({ length: 7 }, (_, i) => ({
  id: `20000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
  status: "pending",
  submissionType: "edit",
  festivalId: i + 1,
  submittedBy: i === 0 ? "human" : bot,
}));

async function setup(page, items = rows) {
  await page.route("**/fixture-submissions", (r) => r.fulfill({ json: items }));
  await page.goto("/test/e2e/fixtures/bulk-review-harness.html");
}

test("approves a frozen selection in batches, preserving notes and showing partial failures", async ({
  page,
}) => {
  const writes = [];
  await page.route("**/api/admin/submissions/approve-batch", async (r) => {
    const { items } = r.request().postDataJSON();
    writes.push(items);
    expect(r.request().headers().authorization).toBe("Bearer fixture-token");
    await r.fulfill({
      json: {
        results: items.map((item) => ({
          ...item,
          approved: item.id !== rows[1].id,
          message: "Schedule changed",
        })),
      },
    });
  });
  await setup(page);
  await page.getByLabel(`Review notes ${rows[1].id}`).fill("Checked organizer source");
  await page.getByLabel("Select all pending").check();
  await expect(page.getByRole("button")).toHaveText("Approve selected (7)");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button").click();
  await expect(page.getByRole("status")).toHaveText("6 approved; 1 need attention.");
  expect(writes.map((batch) => batch.length)).toEqual([5, 2]);
  expect(writes[0][1].reviewNotes).toBe("Checked organizer source");
  await expect(page.getByLabel(`Review notes ${rows[1].id}`)).toHaveValue(
    "Checked organizer source",
  );
  await expect(page.getByRole("button")).toHaveText("Approve selected (1)");
  await expect(page.getByText("Schedule changed", { exact: true })).toBeVisible();
});

test("canceling confirmation sends no approvals", async ({ page }) => {
  let writes = 0;
  await page.route("**/api/admin/submissions/approve-batch", (r) => {
    writes++;
    return r.fulfill({ json: {} });
  });
  await setup(page);
  await page.getByLabel("Select all pending").check();
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("button").click();
  expect(writes).toBe(0);
  await expect(page.getByRole("button")).toBeEnabled();
});

test("selects only pending bot submissions without hiding cards or clearing notes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await setup(page);
  await page.getByLabel(`Review notes ${rows[1].id}`).fill("Organizer verified");
  await page.getByLabel("Select bot submissions").check();
  await expect(page.getByRole("button")).toHaveText("Approve selected (6)");
  await expect(page.locator(".reviewCard")).toHaveCount(7);
  await expect(
    page.locator(".reviewCard").first().getByRole("checkbox"),
  ).not.toBeChecked();
  await expect(page.getByLabel(`Review notes ${rows[1].id}`)).toHaveValue(
    "Organizer verified",
  );
  await page.getByLabel("Select bot submissions").uncheck();
  await expect(page.getByRole("button")).toHaveText("Approve selected (0)");
  expect(
    await page.evaluate(
      () => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth,
    ),
  ).toBe(true);
});

test("selects every item when all pending submissions are from the bot", async ({
  page,
}) => {
  await setup(page, rows.slice(1));
  await page.getByLabel("Select bot submissions").check();
  await expect(page.getByRole("button")).toHaveText("Approve selected (6)");
  await expect(page.getByLabel("Select all pending")).toBeChecked();
});

test("disables bot selection when no pending bot submissions exist", async ({ page }) => {
  await setup(page, [rows[0]]);
  await expect(page.getByLabel("Select bot submissions")).toBeDisabled();
  await expect(page.locator(".reviewCard")).toHaveCount(1);
});

for (const [name, items, message] of [
  [
    "overlapping proposals",
    [{ ...rows[0] }, { ...rows[1], festivalId: 1 }],
    "Multiple selected proposals",
  ],
  ["unready schedules", [{ ...rows[0], ready: false }], "A selected schedule is loading"],
]) {
  test(`blocks ${name} before publishing`, async ({ page }) => {
    await setup(page, items);
    await page.getByLabel("Select all pending").check();
    await page.getByRole("button").click();
    await expect(page.getByRole("status")).toContainText(message);
  });
}
