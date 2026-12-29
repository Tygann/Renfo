import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";

async function measure(page, trigger, listId, expectedVisible) {
  return page.evaluate(
    ({ trigger, listId, expectedVisible }) =>
      new Promise((resolve) => {
        const list = globalThis.document.getElementById(listId);
        const start = globalThis.performance.now();
        const observer = new globalThis.MutationObserver(() => {
          const cards = [...list.querySelectorAll(".reviewCard")];
          if (cards.filter((card) => !card.hidden).length !== expectedVisible) return;
          observer.disconnect();
          globalThis.requestAnimationFrame(() =>
            globalThis.requestAnimationFrame(() =>
              resolve({
                ms: Math.round(globalThis.performance.now() - start),
                mountedCards: cards.length,
                visibleCards: expectedVisible,
                domNodes: list.querySelectorAll("*").length,
                heapMB: globalThis.performance.memory
                  ? Math.round(globalThis.performance.memory.usedJSHeapSize / 1048576)
                  : null,
              }),
            ),
          );
        });
        observer.observe(list, { childList: true, subtree: true, attributes: true });
        globalThis.document.querySelector(trigger).click();
      }),
    { trigger, listId, expectedVisible },
  );
}

for (const size of [100, 500, 2000]) {
  test(`profile ${size} submission histories`, async ({ page }, info) => {
    await stubMobileApp(page);
    await page.route("**/src/lib/auth.js", (route) =>
      route.fulfill({
        contentType: "text/javascript",
        body: `
      export const isAuthConfigured = () => true;
      export const getCurrentSession = async () => ({ user: { id: "owner" }, access_token: "token" });
      export const getCurrentProfile = async () => ({ username: "Tester", role: "admin" });
      export const onAuthStateChange = () => {};
      export const signInWithPassword = async () => {};
      export const signOut = async () => {};
      export const signUpWithPassword = async () => {};
      export const updateCurrentAvatar = async () => {};
      export const updateCurrentProfile = async () => {};
    export const updateCurrentEmail = async () => {};
    export const updateCurrentPassword = async () => {};
    `,
      }),
    );
    const rows = Array.from({ length: size }, (_, index) => ({
      id: `20000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      submissionType: "edit",
      status: ["pending", "approved", "rejected", "approved"][index % 4],
      festivalId: index + 1,
      festival: { name: `Festival ${index}` },
      submittedBy: "owner",
      submitter: { username: "Tester" },
      proposedChanges: {
        tickets: "https://example.com/tickets",
        city: "Bristol",
        state: "WI",
      },
      submissionNotes: "Organizer evidence",
      reviewNotes: index % 4 ? "Verified" : "",
      createdAt: new Date(2026, 0, 1 + (index % 28)).toISOString(),
    }));
    let requests = 0;
    await page.route(/\/api\/(?:admin\/)?festival-(edits|creates)\?/, (route) => {
      requests++;
      const url = new URL(route.request().url());
      const offset = Number(url.searchParams.get("offset"));
      const status = url.searchParams.get("status");
      const matching =
        status && status !== "all" ? rows.filter((row) => row.status === status) : rows;
      return route.fulfill({
        json: url.pathname.endsWith("edits") ? matching.slice(offset, offset + 100) : [],
      });
    });
    await page.route("**/api/v1/**schedule-submissions**", (route) => {
      requests++;
      return route.fulfill({ json: { items: [], nextOffset: null } });
    });
    await page.goto("/");
    await expect(page.locator('[data-id="1"]')).toBeVisible();
    await page.locator("#accountOpenBtn").click();
    const myLoad = await measure(
      page,
      "#settingsSubmissionsOpenBtn",
      "submissionsList",
      size,
    );
    const pending = size / 4;
    const beforeMyFilter = requests;
    const myFilter = await measure(
      page,
      "#submissionsFilterPendingBtn",
      "submissionsList",
      pending,
    );
    expect(requests).toBe(beforeMyFilter);
    await page.locator("#settingsSubmissionsBackBtn").click();
    const reviewLoad = await measure(
      page,
      "#settingsReviewOpenBtn",
      "reviewList",
      pending,
    );
    const reviewAll = await measure(page, "#reviewFilterAllBtn", "reviewList", size);
    const beforeFilters = requests;
    const reviewPending = await measure(
      page,
      "#reviewFilterPendingBtn",
      "reviewList",
      pending,
    );
    expect(requests).toBe(beforeFilters);
    await page.locator("[data-renfo-control=reviewMenuBtn]").click();
    await page.locator("#reviewSelectMode").click();
    await page.locator("#reviewSelectAll").click();
    await expect(page.locator("#reviewList input:checked")).toHaveCount(pending);
    const result = {
      size,
      requests,
      myLoad,
      myFilter,
      reviewLoad,
      reviewAll,
      reviewPending,
    };
    console.log(`RENFO_PROFILE_RESULT ${JSON.stringify(result)}`);
    await info.attach("history-profile.json", {
      body: JSON.stringify(result, null, 2),
      contentType: "application/json",
    });
  });
}
