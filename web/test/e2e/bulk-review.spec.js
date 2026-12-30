async function enterSelection(page) {
  await page.getByRole("button", { name: "Review options", exact: true }).click();
  await page.getByRole("button", { name: "Select", exact: true }).click();
}
async function chooseSource(page, value) {
  await page.getByRole("button", { name: "Review options", exact: true }).click();
  await page.locator("#reviewSourceMenuRow").click();
  await page.locator(`#reviewSourceChoices [data-source="${value}"]`).click();
}
import { expect, test } from "@playwright/test";
const bot = "d1be6ffb-c3d6-47a9-b0aa-dcb9bd90798d";
test("resource domains preserve destinations and reviewed notes expand on demand", async ({
  page,
}) => {
  await setup(page);
  await page.locator("#reviewList").evaluate(async (list) => {
    const { enhanceReviewCardDisplay } =
      await import("/src/features/review-card-display.js");
    list.replaceChildren();
    for (const status of ["pending", "approved", "rejected"]) {
      const card = list.ownerDocument.createElement("section");
      card.dataset.status = status;
      card.className = "reviewCard submissionCard";
      card.innerHTML =
        '<div class="reviewField fieldRow"><span class="reviewFieldLabel">Tickets</span><p class="reviewFieldValue">https://www.example.com/tickets?event=2027</p></div><div class="reviewField"><span class="reviewFieldLabel">Website</span><p class="reviewFieldValue">javascript:alert(1)</p></div><section class="submissionCardSection"><p class="detailEditSectionTitle">Submission Notes</p><section class="sectionContent">Organizer evidence &amp; notes</section></section>';
      enhanceReviewCardDisplay(card, { status });
      list.append(card);
    }
  });
  const pending = page.locator('[data-status="pending"]');
  await expect(pending.locator(".sectionContent")).toBeVisible();
  await expect(pending.locator("details")).toHaveCount(0);
  await expect(pending.getByRole("link")).toHaveText("example.com");
  await expect(pending.getByRole("link")).toHaveAttribute(
    "href",
    "https://www.example.com/tickets?event=2027",
  );
  await expect(pending.getByRole("link")).toHaveAttribute(
    "title",
    "https://www.example.com/tickets?event=2027",
  );
  await expect(pending.getByRole("link")).toHaveCount(1);
  for (const status of ["approved", "rejected"]) {
    const card = page.locator(`[data-status="${status}"]`);
    const rowHeight = await card
      .locator(".reviewField")
      .first()
      .evaluate((row) => row.getBoundingClientRect().height);
    const notesHeight = await card
      .locator("summary")
      .evaluate((row) => row.getBoundingClientRect().height);
    expect(notesHeight).toBe(rowHeight);
    await expect(
      card.locator("summary .reviewNotesChevron svg[data-phosphor-icon=caret-right]"),
    ).toBeVisible();
    await expect(card.locator("details.panelSurface > .reviewNotesBody")).toHaveCount(1);
    await expect(card.locator(".reviewNotesBody.panelSurface")).toHaveCount(0);
    await expect(card.locator(".sectionContent")).toBeHidden();
    await card.locator("summary").click();
    await expect(card.locator("summary")).toHaveText("Submission Notes", {
      useInnerText: true,
    });
    await expect(card.locator(".sectionContent")).toHaveText(
      "Organizer evidence & notes",
    );
    await card.locator("summary").press("Enter");
    await expect(card.locator(".sectionContent")).toBeHidden();
  }
});
const rows = Array.from({ length: 7 }, (_, i) => ({
  id: `20000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
  status: "pending",
  submissionType: "edit",
  festivalId: i + 1,
  submittedBy: i === 0 ? "human" : bot,
}));

async function setup(page, items = rows) {
  await page.route("**/fixture-refresh", (r) => r.fulfill({ json: {} }));
  await page.route("**/fixture-submissions", (r) => r.fulfill({ json: items }));
  await page.goto("/test/e2e/fixtures/bulk-review-harness.html");
}

test("on-demand search combines with source and Select all targets matches", async ({
  page,
}) => {
  await setup(page);
  await expect(page.locator("#reviewSearchTools")).toBeHidden();
  await chooseSource(page, bot);
  await page.locator("#reviewMenuBtn").click();
  await page.getByRole("button", { name: "Search Festivals", exact: true }).click();
  const search = page.getByRole("searchbox", { name: "Search festival names" });
  await expect(search).toBeFocused();
  await expect(page.locator("#reviewSearchCount")).toBeHidden();
  await search.fill("festival 2");
  await expect(page.locator(".reviewCard:visible")).toHaveCount(1);
  await expect(page.locator("#reviewSearchCount")).toHaveText("1 matching submission");
  await expect(page.locator("#reviewSearchCount")).toBeVisible();
  expect(
    await page
      .locator("#reviewSearchCount")
      .evaluate((count) => count.previousElementSibling.id),
  ).toBe("reviewActiveSubmitter");
  await page.getByRole("button", { name: "Clear festival search", exact: true }).click();
  await expect(search).toHaveValue("");
  await expect(page.locator("#reviewSearchCount")).toBeHidden();
  await expect(search).toBeFocused();
  await expect(page.locator("#reviewSearchTools")).toBeVisible();
  await expect(page.locator(".reviewCard:visible")).toHaveCount(6);
  await search.fill("festival 2");
  await expect(page.locator("#reviewFilterPendingBtn")).toHaveAccessibleName(
    "Pending (6)",
  );
  await enterSelection(page);
  await page.getByLabel("Select all from Renfo Bot", { exact: true }).check();
  await expect(page.locator("#reviewApproveSelected")).toHaveText("Approve selected (1)");
  await search.fill("no such festival");
  await expect(page.locator("#reviewEmptyState")).toHaveText(
    "No festivals match “no such festival”.",
  );
  await page.locator("#reviewSearchCancel").click();
  await expect(page.locator("#reviewSearchTools")).toBeHidden();
  await expect(page.locator(".reviewCard:visible")).toHaveCount(6);
  await expect(page.locator("#reviewApproveSelected")).toHaveText("Approve selected (0)");
});

test("fresh-visit reset removes submitter and search filters", async ({ page }) => {
  await setup(page);
  await chooseSource(page, bot);
  await page.locator("#reviewMenuBtn").click();
  await page.locator("#reviewSearchToggle").click();
  await page.locator("#reviewFestivalSearch").fill("festival 2");
  await page.locator("#settingsReviewBackBtn").click();
  await expect(page.locator("#reviewSearchTools")).toBeHidden();
  await expect(page.locator("#reviewFestivalSearch")).toHaveValue("");
  await expect(page.locator("#reviewSourceFilter")).toHaveValue("all");
  await expect(page.locator("#reviewActiveSubmitter")).toBeHidden();
  await expect(page.locator(".reviewCard:visible")).toHaveCount(7);
});

test("changing submitter resets scroll but rebuilding the queue restores opened notes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 500 });
  await setup(
    page,
    rows.map((row) => ({ ...row, status: "approved", submissionNotes: "Evidence" })),
  );
  await page.locator(".settingsPageBody").evaluate((body) => {
    body.scrollTop = 200;
  });
  await chooseSource(page, bot);
  expect(await page.locator(".settingsPageBody").evaluate((body) => body.scrollTop)).toBe(
    0,
  );
  await page.locator(".reviewCard").nth(1).locator("summary").click();
  await page.locator("#reviewMenuBtn").click();
  await page.locator("#reviewRefreshBtn").click();
  await expect(page.locator(".reviewCard")).toHaveCount(7);
  await expect(page.locator(".reviewCard").nth(1).locator("details")).toHaveAttribute(
    "open",
  );
});

test("review menu dismisses outside clicks even when the panel stops bubbling", async ({
  page,
}) => {
  await setup(page);
  await page.locator("#settingsReviewView").evaluate((panel) => {
    panel.addEventListener("click", (event) => {
      event.stopPropagation();
    });
  });
  const trigger = page.getByRole("button", { name: "Review options", exact: true });
  const menu = page.locator("#reviewOptionsMenu");
  await trigger.click();
  await page.locator("#reviewSourceMenuRow").click();
  await expect(menu).toBeVisible();
  await expect(page.locator("#reviewSourceChoices")).toBeVisible();
  await page.locator(".reviewCardTitle").first().click();
  await expect(menu).toBeHidden();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await trigger.click();
  await expect(menu).toBeVisible();
  await expect(page.locator("#reviewSourceChoices")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("active submitter stays visible across status tabs and clears back to All", async ({
  page,
}) => {
  await setup(page);
  const chip = page.locator("#reviewActiveSubmitter");
  await expect(chip).toBeHidden();
  await page.getByRole("button", { name: "Review options", exact: true }).click();
  await expect(page.locator("#reviewSourceMenuRow")).toContainText("Submitted By");
  await page.locator("#reviewSourceMenuRow").click();
  await page.locator(`#reviewSourceChoices [data-source="${bot}"]`).click();
  await expect(chip).toBeVisible();
  await expect(chip).toHaveAccessibleName("Clear submitted by filter: Renfo Bot");
  await expect(page.locator(".reviewCard:visible")).toHaveCount(6);
  await page.getByRole("tab", { name: "Approved (0)", exact: true }).click();
  await expect(chip).toBeVisible();
  await page.getByRole("tab", { name: "Pending (6)", exact: true }).click();
  await enterSelection(page);
  await page.getByLabel("Select all from Renfo Bot", { exact: true }).check();
  await chip.click();
  await expect(chip).toBeHidden();
  await expect(page.locator("#reviewSourceFilter")).toHaveValue("all");
  await expect(page.locator(".reviewCard:visible")).toHaveCount(7);
  await expect(page.locator("#reviewApproveSelected")).toHaveText("Approve selected (0)");
  await expect(page.locator("#reviewMenuBtn")).toBeFocused();
});

test("a bot-only queue offers All and Renfo Bot without empty categories", async ({
  page,
}) => {
  await setup(page, rows.slice(1));
  await page.getByRole("button", { name: "Review options", exact: true }).click();
  await page.locator("#reviewSourceMenuRow").click();
  await expect(page.locator("#reviewSourceChoices .optionChoice")).toHaveText([
    "All",
    "Renfo Bot",
  ]);
});

test("filter labels count the active source across all statuses", async ({ page }) => {
  await setup(page, [
    ...rows,
    { ...rows[0], id: "approved", status: "approved" },
    { ...rows[1], id: "rejected", status: "rejected" },
  ]);
  await expect(page.getByRole("tab", { name: "Pending (7)", exact: true })).toBeVisible();
  await expect(
    page.getByRole("tab", { name: "Approved (1)", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("tab", { name: "All (9)", exact: true })).toBeVisible();
  await chooseSource(page, bot);
  await expect(page.getByRole("tab", { name: "Pending (6)", exact: true })).toBeVisible();
  await expect(
    page.getByRole("tab", { name: "Approved (0)", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("tab", { name: "All (7)", exact: true })).toBeVisible();
});

test("button announces batch progress and remains busy through refresh", async ({
  page,
}) => {
  await setup(page);
  let releaseBatch;
  let releaseRefresh;
  await page.route("**/api/admin/submissions/approve-batch", async (r) => {
    await new Promise((resolve) => {
      releaseBatch = resolve;
    });
    await r.fulfill({
      json: {
        results: r
          .request()
          .postDataJSON()
          .items.map((item) => ({ ...item, approved: true, message: null })),
      },
    });
  });
  await page.route("**/fixture-refresh", async (r) => {
    await new Promise((resolve) => {
      releaseRefresh = resolve;
    });
    await r.fulfill({ json: {} });
  });
  await enterSelection(page);
  await page.getByLabel("Select all", { exact: true }).check();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: /Approve selected/ }).click();
  const button = page.locator("#reviewApproveSelected");
  await expect(button).toHaveText("Approving… 0 of 7");
  await expect(button).toBeDisabled();
  await expect(button).toHaveAttribute("aria-busy", "true");
  await expect(page.locator("#reviewStatus")).not.toContainText("Approving");
  await expect.poll(() => typeof releaseBatch).toBe("function");
  const firstRelease = releaseBatch;
  firstRelease();
  await expect(button).toHaveText("Approving… 5 of 7");
  await expect.poll(() => releaseBatch !== firstRelease).toBe(true);
  releaseBatch();
  await expect(button).toHaveText("Refreshing submissions…");
  await expect(button).toBeDisabled();
  await expect.poll(() => typeof releaseRefresh).toBe("function");
  releaseRefresh();
  await expect(page.locator("#reviewStatus")).toHaveText("7 approved; 0 need attention.");
  await expect(button).toHaveAttribute("aria-busy", "false");
  await expect(button).toHaveText("Approve selected (0)");
});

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
  await enterSelection(page);
  await page.getByLabel(`Review notes ${rows[1].id}`).fill("Checked organizer source");
  await page.getByLabel("Select all", { exact: true }).check();
  await expect(page.getByRole("button", { name: /Approve selected/ })).toHaveText(
    "Approve selected (7)",
  );
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: /Approve selected/ }).click();
  await expect(page.locator("#reviewStatus")).toHaveText("6 approved; 1 need attention.");
  expect(writes.map((batch) => batch.length)).toEqual([5, 2]);
  expect(writes[0][1].reviewNotes).toBe("Checked organizer source");
  await expect(page.getByLabel(`Review notes ${rows[1].id}`)).toHaveValue(
    "Checked organizer source",
  );
  await expect(page.getByRole("button", { name: /Approve selected/ })).toHaveText(
    "Approve selected (1)",
  );
  await expect(page.getByText("Schedule changed", { exact: true })).toBeVisible();
});

test("canceling confirmation sends no approvals", async ({ page }) => {
  let writes = 0;
  await page.route("**/api/admin/submissions/approve-batch", (r) => {
    writes++;
    return r.fulfill({ json: {} });
  });
  await setup(page);
  await enterSelection(page);
  await page.getByLabel("Select all", { exact: true }).check();
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("button", { name: /Approve selected/ }).click();
  expect(writes).toBe(0);
  await expect(page.getByRole("button", { name: /Approve selected/ })).toBeEnabled();
});

test("filtering never selects, and Select all targets matching pending items", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await setup(page);
  await page.getByLabel(`Review notes ${rows[1].id}`).fill("Organizer verified");
  await expect(page.getByLabel(/Select .* submission/).first()).toBeHidden();
  await expect(page.locator("#reviewApprovalBar")).toBeHidden();
  await chooseSource(page, bot);
  await expect(page.locator(".reviewCard:visible")).toHaveCount(6);
  await expect(page.locator("#reviewApprovalBar")).toBeHidden();
  await enterSelection(page);
  await expect(page.getByLabel("Submission source")).toBeHidden();
  await expect(page.getByRole("button", { name: /Approve selected/ })).toHaveText(
    "Approve selected (0)",
  );
  await page.getByLabel("Select all from Renfo Bot", { exact: true }).check();
  await expect(page.getByRole("button", { name: /Approve selected/ })).toHaveText(
    "Approve selected (6)",
  );
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await chooseSource(page, "human");
  await expect(page.locator(".reviewCard:visible")).toHaveCount(1);
  await expect(page.locator("#reviewApprovalBar")).toBeHidden();
  await chooseSource(page, "all");
  await expect(page.getByLabel(`Review notes ${rows[1].id}`)).toHaveValue(
    "Organizer verified",
  );
  expect(
    await page.evaluate(
      () => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth,
    ),
  ).toBe(true);
});

test("Cancel exits selection and preserves notes", async ({ page }) => {
  await setup(page);
  await page.getByLabel(`Review notes ${rows[1].id}`).fill("Keep this note");
  await enterSelection(page);
  await page.getByLabel("Select all", { exact: true }).check();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.locator("#reviewApprovalBar")).toBeHidden();
  await expect(page.getByLabel(/Select .* submission/).first()).toBeHidden();
  await expect(page.getByLabel(`Review notes ${rows[1].id}`)).toHaveValue(
    "Keep this note",
  );
  await enterSelection(page);
  await expect(page.getByRole("button", { name: /Approve selected/ })).toHaveText(
    "Approve selected (0)",
  );
});

test("Select all excludes reviewed items and selects entries below the viewport", async ({
  page,
}) => {
  await setup(page, [...rows, { ...rows[0], id: "reviewed", status: "approved" }]);
  await enterSelection(page);
  await page.getByLabel("Select all", { exact: true }).check();
  await expect(page.getByRole("button", { name: /Approve selected/ })).toHaveText(
    "Approve selected (7)",
  );
  await expect(page.getByLabel(/Select .* submission/)).toHaveCount(7);
});

test("approval stays inside the mobile panel while the queue scrolls", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await setup(page);
  await enterSelection(page);
  await page.getByLabel("Select all", { exact: true }).check();
  const bar = page.locator("#reviewApprovalBar");
  const before = await bar.boundingBox();
  const tabs = page.locator("#reviewFilterTabs");
  const tabsBefore = await tabs.boundingBox();
  await page.locator(".settingsPageBody").evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await expect(bar).toBeInViewport();
  const after = await bar.boundingBox();
  expect((await tabs.boundingBox()).y).toBeCloseTo(tabsBefore.y, 1);
  expect(after.y).toBeCloseTo(before.y, 1);
  expect(after.y + after.height).toBeLessThanOrEqual(812);
  await page.locator(".settingsPageBody").evaluate((element) => {
    element.scrollTop = 0;
  });
  await page.screenshot({ path: testInfo.outputPath("selection-mobile.png") });
});

test("review menu expands filter choices and dismisses with Escape", async ({ page }) => {
  await setup(page);
  const trigger = page.getByRole("button", { name: "Review options", exact: true });
  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await page.locator("#reviewSourceMenuRow").click();
  await expect(page.locator('#reviewSourceChoices [data-source="all"]')).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.keyboard.press("Escape");
  await expect(page.locator("#reviewOptionsMenu")).toBeHidden();
  await expect(trigger).toBeFocused();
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
    await enterSelection(page);
    await page.getByLabel("Select all", { exact: true }).check();
    await page.getByRole("button", { name: /Approve selected/ }).click();
    await expect(page.locator("#reviewStatus")).toContainText(message);
  });
}
