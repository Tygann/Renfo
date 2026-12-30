import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";

test("monitor disclosures keep leads out of the pending queue and link new proposals", async ({
  page,
}) => {
  test.setTimeout(35000);
  await page.setViewportSize({ width: 390, height: 740 });
  await stubMobileApp(page);
  await page.route("**/src/lib/auth.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
        export const isAuthConfigured = () => true;
        export const getCurrentSession = async () => ({ user: { id: "reviewer" }, access_token: "test" });
        export const getCurrentProfile = async () => ({ username: "Reviewer", role: "admin" });
        export const onAuthStateChange = () => {};
        export const signInWithPassword = () => {};
        export const signOut = () => {};
        export const signUpWithPassword = () => {};
        export const updateCurrentAvatar = () => {};
        export const updateCurrentProfile = () => {};
        export const updateCurrentPassword = () => {};
        export const updateCurrentEmail = () => {};
      `,
    }),
  );
  const proposal = {
    id: "new-proposal",
    status: "pending",
    proposedChanges: { name: "Verified Faire" },
  };
  let submitted = false;
  let batchStarted = false;
  let batchResumed = false;
  let batchRequests = 0;
  const now = Date.now();
  await page.clock.install({ time: now });
  const nextReadyAt = new Date(now + 60000).toISOString();
  const batchId = "784773be-829e-4d38-a30d-a75317d890c4";
  let scheduled = false;
  await page.route(`**/api/admin/monitoring/audits?run=${batchId}`, (route) =>
    route.fulfill({
      json: {
        gaps: [
          {
            festivalId: 1,
            name: "Example Gap Faire",
            fields: [
              {
                field: "website",
                status: "conflict",
                notes: "Organizer pages disagree",
                sources: ["https://example.com/faire", "https://example.com/venue"],
              },
              {
                field: "address",
                status: "unverified",
                notes: "Sources reviewed did not establish the saved value for address.",
                sources: [],
              },
              {
                field: "attendance",
                status: "unverified",
                notes:
                  "Sources reviewed did not establish the saved value for attendance.",
                sources: [],
              },
            ],
          },
          ...Array.from({ length: 10 }, (_, index) => ({
            festivalId: index + 2,
            name: `Other Faire ${index + 1}`,
            fields: [{ field: "website", status: "unverified", notes: "", sources: [] }],
          })),
        ],
      },
    }),
  );
  await page.route("**/api/admin/monitoring/audits", (route) =>
    route.fulfill({
      json: {
        audits: [
          {
            id: batchId,
            outcome: "open",
            open: true,
            ready: true,
            checked: 4,
            total: 8,
            proposalIds: ["past-proposal"],
            attention: 2,
            lastActivityAt: "2026-12-01T12:00:00Z",
            startedAt: "2026-12-01T11:00:00Z",
          },
          { outcome: "finished", ready: true, checked: 8, total: 8 },
          { outcome: "ended_early", ready: true, checked: 2, total: 8 },
        ],
      },
    }),
  );
  await page.route("**/api/admin/monitoring/schedule", (route) => {
    if (route.request().method() === "POST")
      scheduled = route.request().postDataJSON().enabled;
    return route.fulfill({
      json: {
        schedule: {
          enabled: scheduled,
          nextRunAt: scheduled ? "2026-12-01T15:00:00Z" : null,
        },
      },
    });
  });
  await page.route("**/api/admin/festival-edits?*", (route) =>
    route.fulfill({
      json:
        new URL(route.request().url()).searchParams.get("status") === "pending"
          ? []
          : [
              {
                id: "past-proposal",
                status: "approved",
                festival: { name: "Archived Faire" },
              },
            ],
    }),
  );
  await page.route("**/api/admin/festival-creates?*", (route) =>
    route.fulfill({ json: submitted ? [proposal] : [] }),
  );
  await page.route("**/api/v1/admin/schedule-submissions*", (route) =>
    route.fulfill({ json: { items: [] } }),
  );
  await page.route("**/api/admin/monitoring/progress", (route) =>
    route.fulfill({
      json: {
        run: batchStarted
          ? {
              id: batchId,
              complete: batchResumed ? 3 : 1,
              total: 3,
              queued: batchResumed ? 0 : 2,
              running: 0,
              blocked: 0,
              finishedAt: batchResumed ? "2026-12-01" : null,
              festivalTotal: 2,
              festivalSettled: batchResumed ? 2 : 1,
              nextReadyAt: batchResumed ? null : nextReadyAt,
              nextRetry: batchResumed
                ? null
                : { festivalName: "Example Faire", reason: "source_http_error" },
              proposalIds: [],
            }
          : {
              complete: 1,
              total: 1,
              blocked: 0,
              festivalSettled: 1,
              finishedAt: "2026-11-30",
            },
      },
    }),
  );
  await page.route("**/api/admin/monitoring/run", (route) => {
    batchStarted = true;
    return route.fulfill({ status: 202, json: { batch: { id: batchId } } });
  });
  const historicalCheckId = "86ef2a31-438f-4b2a-8722-091595bb6262";
  await page.route("**/api/admin/monitoring/run?mode=history&offset=0", (route) =>
    route.fulfill({
      json: {
        runs: [
          { id: batchId, mode: "due", finished_at: "2026-11-29T12:00:00Z" },
          { id: historicalCheckId, mode: "due", finished_at: "2026-11-20T12:34:00Z" },
        ],
        nextOffset: null,
      },
    }),
  );
  await page.route(
    `**/api/admin/monitoring/run?mode=history&offset=0&run=${historicalCheckId}`,
    (route) =>
      route.fulfill({
        json: {
          jobs: [
            {
              festival_id: 9999,
              scope: "schedule",
              status: "complete",
              result: { findings: [{ outcome: "source_unchanged" }] },
            },
          ],
        },
      }),
  );
  await page.route(`**/api/admin/monitoring/run?batch=${batchId}`, (route) => {
    batchResumed = ++batchRequests === 5;
    return route.fulfill({ status: 202, json: { batch: { id: batchId } } });
  });
  await page.route("**/api/admin/monitoring/run?mode=discovery", (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({
        json: {
          runs: [
            {
              id: "saved-discovery",
              finishedAt: "2026-12-01T12:00:00Z",
              discovery: {
                leads: [
                  { name: "Saved Discovery Faire", url: "https://example.com/saved" },
                ],
              },
            },
          ],
        },
      });
    if (submitted)
      return route.fulfill({
        json: {
          discovery: {
            outcome: "submitted_for_review",
            proposalId: proposal.id,
            directories: [{ name: "RenFest.org", status: "unavailable" }],
          },
        },
      });
    submitted = true;
    return route.fulfill({
      json: {
        discovery: {
          outcome: "leads_need_verification",
          leads: [
            {
              name: "Unverified Faire",
              city: "Austin",
              state: "TX",
              url: "https://example.com/faire",
            },
            {
              name: "Second Faire",
              city: "Austin",
              state: "TX",
              url: "https://example.com/second",
            },
          ],
          directories: [{ name: "Directory", status: "checked" }],
        },
      },
    });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Open settings", exact: true }).click();
  await page.locator("#settingsMonitorOpenBtn").click();
  const audits = page.locator("#reviewMonitorRunList");
  const savedDiscovery = audits.locator('[data-run-kind="discovery"]');
  await savedDiscovery.getByText("Festival Discovery", { exact: true }).click();
  const details = page.getByRole("region", { name: "Run Details" });
  await details.getByText("Saved Discovery Faire", { exact: true }).click();
  await expect(details.getByRole("link", { name: "Open Source" })).toBeVisible();
  await details.getByRole("button", { name: "Back to Festival Monitor" }).click();
  const historyToggle = page.getByRole("button", { name: "View Run History" });
  await expect(historyToggle.locator(".sectionRowTrailing")).toHaveCSS("width", "20px");
  const specificTask = page.locator("#settingsMonitorView .monitorDisclosure > summary");
  await expect(specificTask.locator(".sectionRowTrailing")).toHaveCSS("width", "20px");
  const historicalCheck = audits.locator(`[data-run-id="${historicalCheckId}"]`);
  await expect(historicalCheck).toBeHidden();
  await historyToggle.click();
  await historicalCheck.click();
  await details.getByText("Festival 9999").click();
  await expect(details.getByText("Unchanged", { exact: true })).toBeVisible();
  await details.getByRole("button", { name: "Back to Festival Monitor" }).click();
  await expect(page.locator("#reviewMonitorResult")).toHaveText(
    "Festival updates complete",
  );
  await expect(audits).not.toContainText("Last activity");
  const auditSummary = audits.getByRole("button", { name: /Catalog audit open/ });
  await expect(audits.locator(":scope > :not([hidden])").first()).toHaveAttribute(
    "data-run-kind",
    "discovery",
  );
  const auditChevron = auditSummary.locator(".sectionDisclosureIndicator");
  await expect(auditChevron).toHaveCSS("width", "20px");
  await auditSummary.click();
  await expect(details).toBeVisible();
  await expect(details.getByRole("heading", { name: "Audit Summary" })).toBeVisible();
  await expect(details.getByRole("heading", { name: "Verification Gaps" })).toBeVisible();
  await expect(details.getByRole("heading", { name: "Proposals" })).toBeVisible();
  await expect(details).toContainText("Last activity");
  const archivedProposal = details.getByRole("button", {
    name: "Archived Faire Approved",
  });
  await expect(archivedProposal).toBeHidden();
  const proposalRow = details
    .locator("summary")
    .filter({ hasText: "Recorded proposals" });
  await expect(
    proposalRow.locator(".settingsRowCount + .sectionRowTrailing"),
  ).toBeVisible();
  await expect(proposalRow.locator(".settingsRowCount")).toHaveText("1");
  await proposalRow.click();
  await expect(archivedProposal).toBeVisible();
  const gapRow = details.locator("summary").filter({ hasText: "Festivals with gaps" });
  await expect(gapRow.locator(".settingsRowCount")).toHaveText("2");
  await gapRow.click();
  const gapSearch = details.getByRole("searchbox", {
    name: "Search festivals with verification gaps",
  });
  await gapSearch.fill("missing festival");
  await expect(details.getByText("No matching festivals")).toBeVisible();
  await gapSearch.fill("example");
  await expect(details.getByText("Other Faire 1", { exact: true })).toBeHidden();
  await details.getByText("Example Gap Faire", { exact: true }).click();
  const gapSummary = details.locator("summary").filter({ hasText: "Example Gap Faire" });
  await expect(gapSummary.locator(".sectionDisclosureIndicator")).toHaveCSS(
    "width",
    "20px",
  );
  await expect(details.getByText("Website · Conflicting evidence")).toBeVisible();
  await expect(details.getByText("Address, Attendance · Unverified")).toBeVisible();
  await expect(
    details.getByText("Sources reviewed did not establish the saved values.", {
      exact: true,
    }),
  ).toHaveCount(1);
  await expect(details.getByRole("link", { name: "example.com/faire" })).toHaveAttribute(
    "href",
    "https://example.com/faire",
  );
  expect(
    await archivedProposal.evaluate((row) => {
      const view = row.ownerDocument.defaultView;
      return (
        view.getComputedStyle(row, "::before").left ===
        view.getComputedStyle(row).paddingLeft
      );
    }),
  ).toBe(true);
  await archivedProposal.click();
  await expect(page.locator('[data-submission-id="past-proposal"]')).toBeFocused();
  await page.locator("#settingsReviewBackBtn").click();
  await expect(archivedProposal).toBeFocused();
  await details.getByRole("button", { name: "Back to Festival Monitor" }).click();
  await expect(auditSummary).toBeFocused();
  await expect(audits).toContainText("Catalog audit finished");
  await expect(audits).toContainText("Catalog audit ended early");
  await specificTask.click();
  await expect(specificTask.locator(".sectionDisclosureIndicator")).toHaveCSS(
    "transform",
    "matrix(0, 1, -1, 0, 0, 0)",
  );
  await page.getByRole("button", { name: /Resume Catalog Audit/ }).click();
  await expect(
    page.getByRole("region", { name: "Festival Monitor" }).getByRole("textbox"),
  ).toHaveValue(new RegExp(batchId));
  await expect(page.getByRole("link", { name: "Open Codex" })).toHaveAttribute(
    "href",
    "https://chatgpt.com/codex/cloud",
  );
  const find = page.getByRole("button", { name: /Find New Festivals/ });
  const toggle = page.getByRole("switch", { name: "Schedule Existing Festival Checks" });
  await expect(find).toHaveClass(/\bsectionRow\b/);
  await expect(toggle).toHaveClass(/\bfieldRowToggleInput\b/);
  await expect(
    page.locator("[data-lg-toolbar]:has(#settingsMonitorBackBtn)"),
  ).toHaveClass(/\bsettingsHeaderBackBtn\b/);
  await expect(page.locator("#monitorScheduleStatus")).toHaveText(
    "No scheduled runs yet",
  );
  await expect(toggle).not.toBeChecked();
  await expect(page.getByText("Festival updates complete")).toBeVisible();
  await expect(page.locator("#reviewMonitorProgress")).toHaveText("1 festival checked");
  await expect(page.getByText("Run details", { exact: true })).toHaveCount(0);
  await toggle.check();
  await expect(page.locator("#monitorScheduleStatus")).toContainText("Next run");
  await toggle.uncheck();
  await expect(page.locator("#monitorScheduleStatus")).toHaveText(
    "No scheduled runs yet",
  );
  await expect(
    page.getByRole("button", { name: /Check Existing Festivals/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Check Existing Festivals/ }).click();
  const retry = page.locator("#reviewMonitorRetry");
  const resume = retry.getByRole("button", { name: "Resume", exact: true });
  await expect(retry).toContainText("Update Check Paused");
  await expect(retry).toContainText("1 of 2 festivals checked · Retry available");
  await expect(retry).toContainText("Example Faire · Source returned an error");
  await expect(resume).toBeHidden();
  await find.click();
  await expect(find).toBeEnabled();
  const disclosure = page.locator("#reviewMonitorLeads > summary");
  await expect(disclosure.locator(".sectionRowTitle")).toHaveText("Festival Discovery");
  await expect(disclosure.locator("#reviewMonitorLeadLabel")).toHaveText(
    "2 leads need verification",
  );
  await expect(disclosure.locator("#reviewMonitorLeadMeta")).toHaveText(
    "1 directory checked",
  );
  await expect(retry).toBeVisible();
  await expect(disclosure.locator(".sectionRowIcon [data-renfo-icon]")).toHaveAttribute(
    "data-renfo-icon",
    "compass",
  );
  const surface = await page.locator(".reviewMonitorBody").boundingBox();
  const row = await disclosure.boundingBox();
  expect(row?.x).toBeCloseTo(surface?.x, 0);
  expect(row?.width).toBeCloseTo(surface?.width, 0);
  await expect(page.locator("#reviewMonitorResult")).toBeHidden();
  await expect(page.locator("#reviewMonitorDiagnostics")).toBeHidden();
  const link = page.getByRole("link", { name: /Unverified Faire/ });
  await expect(link).toBeHidden();
  await disclosure.click();
  await expect(link).toBeVisible();
  await expect(link).toHaveClass(/\bsectionRow\b/);
  await expect(link).toHaveAttribute("target", "_blank");
  const second = page.getByRole("link", { name: /Second Faire/ });
  await expect(link).toHaveCSS("border-top-style", "solid");
  expect(
    await second.evaluate(
      (row) =>
        row.ownerDocument.defaultView.getComputedStyle(row, "::before").borderTopStyle,
    ),
  ).toBe("solid");
  const arrow = await disclosure.locator(".sectionRowTrailing").boundingBox();
  const external = await link.locator(".sectionRowTrailing").boundingBox();
  expect(arrow?.x).toBeCloseTo(external?.x, 0);
  await expect(page.locator("#reviewList")).not.toContainText("Unverified Faire");

  await find.click();
  await expect(page.locator("#reviewMonitorResult")).toHaveText(
    "1 proposal ready for review",
  );
  await expect(page.locator("#reviewMonitorProgress")).toHaveText(
    "1 directory with limited access",
  );
  await expect(page.locator("#reviewMonitorDiagnostics")).toHaveText(
    "RenFest.org · unavailable",
  );
  await expect(link).toBeHidden();
  await page
    .locator("#reviewMonitorProposal")
    .getByRole("button", { name: "View proposal" })
    .click();
  await expect(page.locator('[data-submission-id="new-proposal"]')).toBeFocused();

  await page.locator("#settingsReviewBackBtn").click();
  await page.locator("#settingsMonitorOpenBtn").click();
  await page.clock.fastForward(60000);
  await expect(retry).toContainText("Update Check Paused");
  await expect(retry).not.toContainText("Retry available");
  await expect(resume).toBeEnabled();
  await expect(resume).toHaveClass(/\btoolbarButton--compact\b/);
  await retry.locator(".sectionRowTitle").click();
  expect(batchResumed).toBe(false);
  await resume.click();
  await expect(page.locator("#reviewMonitorResult")).toHaveText(
    "Festival updates complete",
    { timeout: 20000 },
  );
  const completedRow = page.locator("#reviewMonitorStatusRow");
  expect(
    await completedRow.evaluate(
      (row) => row.ownerDocument.defaultView.getComputedStyle(row, "::before").content,
    ),
  ).toBe("none");
  await expect(page.locator("#reviewMonitorProgress")).toHaveText(
    "2 festivals checked · 3 checks complete",
  );
  await expect(
    page.locator("#reviewMonitorStatusIcon [data-renfo-icon]"),
  ).toHaveAttribute("data-renfo-icon", "circle-check");
  expect(batchResumed).toBe(true);
});
