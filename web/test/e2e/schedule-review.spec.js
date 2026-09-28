import { expect, test } from "@playwright/test";

const seasonId = "10000000-0000-4000-8000-000000000001";
const season = {
  id: seasonId,
  label: "2027 season",
  year: 2027,
  start_date: "2027-10-02",
  end_date: "2027-10-03",
  date_status: "confirmed",
  event_status: "scheduled",
  schedule_completeness: "unknown",
  timezone: "America/Chicago",
};
const submission = {
  id: "20000000-0000-4000-8000-000000000001",
  festival_id: 1,
  status: "pending",
  submittedBy: "bot",
  createdAt: "2026-09-26T12:00:00Z",
  proposal: {
    seasonId,
    expectedVersion: 4,
    season: {
      label: "2027 season",
      startDate: "2027-10-02",
      endDate: "2027-10-04",
      timezone: "America/Chicago",
    },
    dates: [],
    evidence: [],
  },
};
async function setup(page, { version = 4, unavailable = false, delay = 0 } = {}) {
  const writes = [];
  await page.route("**/fixture-submission", (r) => r.fulfill({ json: submission }));
  await page.route("**/api/v1/festivals/1/seasons?*", async (r) => {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    await r.fulfill(
      unavailable
        ? { status: 503, json: { error: "unavailable" } }
        : {
            json: { items: [season], scheduleVersion: version, nextOffset: null },
          },
    );
  });
  await page.route("**/api/v1/seasons/*/dates?*", (r) =>
    r.fulfill({ json: { items: [], nextOffset: null } }),
  );
  await page.route("**/api/v1/admin/schedule-submissions/*/*", async (r) => {
    writes.push({
      url: r.request().url(),
      body: r.request().postDataJSON(),
      auth: r.request().headers().authorization,
    });
    await r.fulfill({ json: { id: submission.id } });
  });
  await page.goto("/test/e2e/fixtures/schedule-review-harness.html");
  return writes;
}

test("loads the published comparison and approves with review notes", async ({
  page,
}) => {
  const writes = await setup(page);
  await page.getByText("Compare with current published schedule").click();
  await expect(
    page
      .locator("details")
      .filter({ hasText: "Compare with current published schedule" }),
  ).toContainText("Oct 3, 2027");
  await expect(page.locator(".reviewCardTitle")).toHaveText("Test Renaissance Faire");
  await expect(page.locator(".scheduleReviewChanges")).toContainText("Last date");
  await expect(page.locator(".scheduleReviewChanges")).toContainText("Oct 3, 2027");
  await expect(page.locator(".scheduleReviewChanges")).toContainText("Oct 4, 2027");
  await page.getByLabel("Schedule review notes").fill("Verified official dates.");
  await page.getByRole("button", { name: "Approve schedule" }).click();
  await expect(page.getByRole("status")).toHaveText("Schedule approved.");
  expect(writes).toHaveLength(1);
  expect(writes[0].url).toContain(`/${submission.id}/approve`);
  expect(writes[0].body).toEqual({ reviewNotes: "Verified official dates." });
  expect(writes[0].auth).toBe("Bearer fixture-token");
});

test("summarizes opening days and evidence without empty form fields", async ({
  page,
}) => {
  const denseSubmission = structuredClone(submission);
  denseSubmission.submittedBy = "d1be6ffb-c3d6-47a9-b0aa-dcb9bd90798d";
  denseSubmission.proposal.dates = Array.from({ length: 6 }, (_, index) => ({
    startDate: `2024-10-${String(index + 5).padStart(2, "0")}`,
    endDate: `2024-10-${String(index + 5).padStart(2, "0")}`,
    openingTime: "11:00:00",
    closingTime: "18:00:00",
    eventType: "general_admission",
    admissionType: "unknown",
    lastEntryTime: null,
  }));
  denseSubmission.proposal.evidence = [
    {
      sourceType: "ticketing",
      url: "https://example.com/2024-tickets",
      excerpt: "Six documented opening days.",
    },
  ];
  denseSubmission.submissionNotes = "Historical context and source limitations. ".repeat(
    8,
  );
  await page.route("**/fixture-submission", (r) => r.fulfill({ json: denseSubmission }));
  await page.route("**/api/v1/festivals/1/seasons?*", (r) =>
    r.fulfill({ json: { items: [season], scheduleVersion: 4, nextOffset: null } }),
  );
  await page.route("**/api/v1/seasons/*/dates?*", (r) =>
    r.fulfill({ json: { items: [], nextOffset: null } }),
  );
  await page.goto("/test/e2e/fixtures/schedule-review-harness.html");
  await expect(page.locator(".scheduleReviewOpening")).toHaveCount(6);
  await expect(page.locator(".scheduleReviewOpening").first()).toContainText(
    "11:00 AM – 6:00 PM",
  );
  await expect(page.locator(".scheduleReviewEvidenceItem")).toContainText(
    "Six documented opening days.",
  );
  await expect(page.locator(".scheduleReviewEvidenceItem a")).toHaveText(
    "2024 Ticket page",
  );
  await expect(page.locator(".scheduleReviewNotes")).not.toHaveAttribute("open");
  await page.locator(".scheduleReviewNotes summary").click();
  await expect(page.locator(".scheduleReviewNotes .sectionContentText")).toContainText(
    "source limitations",
  );
  await expect(page.locator(".scheduleReview")).toContainText("Submitted by Renfo Bot");
  await expect(page.locator(".scheduleReview")).not.toContainText("Unknown");
});

for (const variant of [{ version: 5 }, { unavailable: true }, { delay: 1500 }]) {
  test(`blocks approval when comparison is unsafe: ${JSON.stringify(variant)}`, async ({
    page,
  }) => {
    const writes = await setup(page, variant);
    if (variant.version)
      await expect(
        page.getByText("This proposal is stale.", { exact: false }),
      ).toBeVisible();
    if (variant.unavailable)
      await expect(
        page
          .locator("details")
          .filter({ hasText: "Compare with current published schedule" }),
      ).toContainText("Could not load");
    await page.getByRole("button", { name: "Approve schedule" }).click();
    await expect(page.getByRole("status")).toContainText("Refresh and review");
    expect(writes).toHaveLength(0);
    await page.getByLabel("Schedule review notes").fill("Please recheck the source.");
    await page.getByRole("button", { name: "Reject schedule" }).click();
    await expect(page.getByRole("status")).toHaveText("Schedule rejected.");
    expect(writes).toHaveLength(1);
    expect(writes[0].url).toContain("/reject");
  });
}
