import { stubMobileApp } from "./fixtures/app-fixture.js";
import { expect, test } from "@playwright/test";
let glassControlThemes, glassControlGlyphSizes;
test.beforeAll(async () => {
  ({ glassControlThemes, glassControlGlyphSizes } =
    await import("@tygann/glasskit/theme"));
});
import trf from "./fixtures/trf-2026-schedule.json";
import { festivalsPayload } from "./fixtures/app-fixture-data.mjs";
import { assertRenderedStockText } from "./fixtures/stock-visible-text.js";

async function expectPureActionMenu(menu, previousWidth) {
  await expect(menu).toBeVisible();
  await expect(menu).toHaveAttribute("data-lg-menu-popup", "");
  await expect(menu).toHaveCSS("--lg-menu-width", "max-content");
  const commands = menu.getByRole("menuitem");
  expect(await commands.count()).toBeGreaterThan(0);
  await expect(menu.getByRole("menuitemradio")).toHaveCount(0);
  await expect(menu.getByRole("menuitemcheckbox")).toHaveCount(0);
  for (const command of await commands.all()) {
    await expect(command).toHaveCSS("padding-inline-start", "16px");
    await expect(command).toHaveCSS("min-height", "36px");
    await expect(command).not.toHaveAttribute("aria-checked");
    const label = command.locator("[data-lg-menu-label]");
    await expect(label.locator("span")).toHaveCSS("white-space", "normal");
    expect(await command.getAttribute("data-lg-label")).toBe(
      (await label.textContent()).trim(),
    );
  }
  await expect
    .poll(async () => {
      const metrics = await menu.evaluate((node, previousWidth) => {
        const box = node.getBoundingClientRect();
        const width = globalThis.innerWidth;
        return {
          within: box.left >= -1 && box.right <= width + 1,
          fit: node.offsetWidth < Math.min(width - 15, previousWidth),
          rowOverflow: [...node.querySelectorAll("[data-lg-menu-item]")].some(
            (row) => row.scrollWidth > row.clientWidth + 1,
          ),
        };
      }, previousWidth);
      return metrics;
    })
    .toEqual({ within: true, fit: true, rowOverflow: false });
}

test("submission views share counted status tabs, search menus, and review sorting", async ({
  page,
}, info) => {
  test.setTimeout(90000); // full two-panel flow plus actual neutral paint in both appearances
  await page.route("**/src/lib/auth.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
    export const isAuthConfigured = () => true;
    export const getCurrentSession = async () => ({ user: { id: "owner", email: "test@example.com" }, access_token: "token" });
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
  const rows = [
    {
      id: "a",
      submissionType: "edit",
      status: "pending",
      festival: { name: "Texas Festival" },
      proposedChanges: { tickets: "https://example.com" },
      createdAt: "2026-01-01",
    },
    {
      id: "b",
      submissionType: "edit",
      status: "approved",
      festival: { name: "Florida Festival" },
      proposedChanges: { tickets: "https://example.com" },
      createdAt: "2026-02-01",
    },
    {
      id: "c",
      submissionType: "edit",
      status: "rejected",
      festival: { name: "Texas Festival" },
      proposedChanges: { tickets: "https://example.com" },
      createdAt: "2026-03-01",
      submissionNotes: "Keep this note",
    },
  ];
  await page.route("**/api/festival-edits?*", (route) => route.fulfill({ json: rows }));
  await page.route("**/api/festival-creates?*", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/admin/festival-edits?*", (route) =>
    route.fulfill({ json: rows }),
  );
  await page.route("**/api/admin/festival-creates?*", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/api/v1/**schedule-submissions**", (route) =>
    route.fulfill({ json: { items: [], nextOffset: null } }),
  );
  await gotoMobileApp(page);
  await page.locator("#accountOpenBtn").click();
  await page.locator("#settingsSubmissionsOpenBtn").click();
  await expect(page.locator("#submissionsFilterAllBtn")).toHaveAccessibleName("All (3)");
  // Genuine stock widgets, with no legacy baked face applied.
  for (const selector of [
    "#settingsSubmissionsBackBtn",
    "[data-renfo-control=submissionsMenuBtn]",
  ]) {
    const control = page.locator(selector);
    await expect(control).toHaveAttribute("data-lg-toolbar-item", "");
    expect((await getButtonStyle(page, selector)).material).toBe("none");
  }
  const tabs = page.locator("#submissionsFilterTabs");
  await expect(tabs).toHaveAttribute("data-lg-segmented", "");
  await expect(tabs).toHaveAttribute("data-lg-native-labels", "true");
  await expect(page.locator("#submissionsFilterAllBtn")).toHaveCSS(
    "min-height",
    glassControlThemes.touchSegmented["--lg-segment-height"],
  );
  await expect(tabs).toHaveCSS("--lg-segment-selected-color", "currentColor");
  const selectedMaterial = async (id) => {
    const selected = page.locator(id);
    await expect(selected).toHaveAttribute("data-lg-segment", "");
    await expect(selected).toHaveAttribute("aria-selected", "true");
    expect((await getButtonStyle(page, id)).material).toBe("none");
  };
  await selectedMaterial("#submissionsFilterAllBtn");
  for (const scheme of ["dark", "light"]) {
    await page.emulateMedia({ colorScheme: scheme });
    await expect(page.locator("html")).toHaveAttribute("data-effective-theme", scheme);
    await selectedMaterial("#submissionsFilterAllBtn");
    await assertRenderedStockText(
      page,
      "#submissionsFilterAllBtn",
      info,
      "stock-selected-filter-" + scheme,
    );
    await assertRenderedStockText(
      page,
      "#submissionsFilterPendingBtn",
      info,
      "stock-unselected-filter-" + scheme,
    );
    await page.locator("#submissionsFilterTabs").screenshot({
      path: info.outputPath("submission-filter-" + scheme + ".png"),
      animations: "disabled",
    });
  }

  await page.locator("#submissionsFilterAllBtn").focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#submissionsFilterPendingBtn")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await selectedMaterial("#submissionsFilterPendingBtn");
  await page.keyboard.press("Home");
  await expect(page.locator("#submissionsFilterAllBtn")).toBeFocused();
  await page.screenshot({
    animations: "disabled",
    path: info.outputPath("my-submissions-status-picker.png"),
  });
  await page
    .locator('#submissionsList [data-submission-id="c"] details')
    .evaluate((element) => {
      element.open = true;
      element.dataset.preserved = "yes";
    });
  await page.locator("#submissionsFilterRejectedBtn").click();
  await expect(
    page.locator('#submissionsList [data-submission-id="c"] details'),
  ).toHaveAttribute("data-preserved", "yes");
  await expect(
    page.locator('#submissionsList [data-submission-id="c"] details'),
  ).toHaveAttribute("open", "");
  await expect(page.locator("#submissionsList .reviewCard:visible")).toHaveCount(1);
  await expect(
    page.locator(
      "[data-renfo-control=submissionsMenuBtn] [data-renfo-glyph=menuTrigger] svg",
    ),
  ).toHaveCSS("width", "28px");
  await expect(
    page.locator(
      "[data-renfo-control=submissionsMenuBtn] [data-renfo-glyph=menuTrigger] svg",
    ),
  ).toHaveAttribute("data-phosphor-weight", "bold");
  await page.locator("[data-renfo-control=submissionsMenuBtn]").click();
  const submissionsMenu = page.getByRole("menu", { name: "Submission options" });
  await expectPureActionMenu(submissionsMenu, 220);
  await expect(submissionsMenu.getByRole("menuitem")).toHaveCount(2);
  await page.keyboard.press("s");
  await expect(
    submissionsMenu.getByRole("menuitem", { name: "Search Festivals" }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("#settingsSubmissionsView")).toBeVisible();
  await expect(page.locator("[data-renfo-control=submissionsMenuBtn]")).toBeFocused();
  await page.locator("[data-renfo-control=submissionsMenuBtn]").click();
  await page.locator("#submissionsSearchToggle").click();
  await page.locator("#submissionsFestivalSearch").fill("Florida");
  await expect(page.locator("#submissionsEmptyState")).toContainText(
    "No festivals match",
  );
  await page.locator("#submissionsFestivalSearch").press("Escape");
  await expect(page.locator("#submissionsSearchTools")).toBeHidden();
  await expect(page.locator("[data-renfo-control=submissionsMenuBtn]")).toBeFocused();
  let releaseRefresh;
  await page.route("**/api/festival-edits?*", async (route) => {
    await new Promise((resolve) => {
      releaseRefresh = resolve;
    });
    await route.fulfill({ json: rows });
  });
  await page.locator("[data-renfo-control=submissionsMenuBtn]").click();
  await page.locator("#submissionsRefreshBtn").click();
  await page.locator("[data-renfo-control=submissionsMenuBtn]").click();
  await expect(page.locator("#submissionsRefreshBtn")).toHaveAttribute(
    "aria-busy",
    "true",
  );
  await expect(page.locator("#submissionsRefreshBtn")).toBeDisabled();
  await expect(page.locator("#submissionsFilterAllBtn")).toHaveAccessibleName("All (3)");
  await expect.poll(() => typeof releaseRefresh).toBe("function");
  releaseRefresh();
  await expect(page.locator("#submissionsRefreshBtn")).toHaveAttribute(
    "aria-busy",
    "false",
  );
  await page.keyboard.press("Escape");
  await page.locator("#settingsSubmissionsBackBtn").click();
  await page.locator("#settingsReviewOpenBtn").click();
  await expect(page.locator("#reviewFilterPendingBtn")).toHaveAccessibleName(
    "Pending (1)",
  );
  await expect(page.locator("#reviewFilterTabs")).toHaveAttribute(
    "data-lg-segmented",
    "",
  );
  await selectedMaterial("#reviewFilterPendingBtn");
  await page.locator("#reviewFilterAllBtn").click();
  await selectedMaterial("#reviewFilterAllBtn");
  for (const scheme of ["dark", "light"]) {
    await page.emulateMedia({ colorScheme: scheme });
    await expect(page.locator("html")).toHaveAttribute("data-effective-theme", scheme);
    await selectedMaterial("#reviewFilterAllBtn");
    await page.locator("#reviewFilterTabs").screenshot({
      path: info.outputPath("review-filter-" + scheme + ".png"),
      animations: "disabled",
    });
  }
  await expect(
    page.locator("[data-renfo-control=reviewMenuBtn] [data-renfo-glyph=menuTrigger] svg"),
  ).toHaveCSS("width", "28px");
  await expect(
    page.locator("[data-renfo-control=reviewMenuBtn] [data-renfo-glyph=menuTrigger] svg"),
  ).toHaveAttribute("data-phosphor-weight", "bold");
  await page.locator("[data-renfo-control=reviewMenuBtn]").click();
  const reviewMenu = page.getByRole("menu", { name: "Review options" });
  await expect(reviewMenu).toHaveCSS("width", "256px");
  await page.locator("[data-renfo-control=reviewSortMenuRow]").click();
  await expect(page.locator('[data-sort="oldest"]')).toHaveText("Oldest Submitted");
  await expect(
    page.locator("[data-renfo-menu=reviewOptionsMenu]:not([inert])"),
  ).toHaveAttribute("data-lg-menu-popup", "");
  await page.locator('[data-sort="oldest"]').click();
  await expect(page.locator("#reviewList .reviewCard").first()).toHaveAttribute(
    "data-submission-id",
    "a",
  );
  await page.screenshot({
    animations: "disabled",
    path: info.outputPath("review-status-picker.png"),
  });
  const tabBounds = await page.locator("#reviewFilterTabs").boundingBox();
  const bodyBounds = await page
    .locator("#settingsReviewView .settingsPageBody")
    .boundingBox();
  expect(tabBounds.y + tabBounds.height).toBeLessThanOrEqual(bodyBounds.y);
  await page.locator("#reviewFilterRejectedBtn").click();
  await expect(page.locator("#reviewList .reviewCard")).toHaveCount(1);
  await page.locator("#reviewFilterRejectedBtn").press("ArrowRight");
  await expect(page.locator("#reviewFilterAllBtn")).toBeFocused();
  await page.locator("#settingsReviewBackBtn").click();
  await page.locator("#settingsReviewOpenBtn").click();
  await page.locator("[data-renfo-control=reviewMenuBtn]").click();
  await expect(
    page.locator("[data-renfo-control=reviewSortMenuRow] [data-lg-menu-detail]"),
  ).toHaveText("Oldest Submitted");
  await page.locator("#reviewSearchToggle").click();
  await page.locator("#reviewFestivalSearch").press("Escape");
  await expect(page.locator("#reviewSearchTools")).toBeHidden();
  await expect(page.locator("[data-renfo-control=reviewMenuBtn]")).toBeFocused();
});

test("schedule editing belongs to the edit form rather than the detail menu", async ({
  page,
}) => {
  await gotoMobileApp(page);
  await page.locator('[data-id="1"]').dispatchEvent("click");
  await expect(
    page.locator("[data-renfo-menu=detailOptionsMenu]:not([inert]) #detailScheduleBtn"),
  ).toHaveCount(0);
  await expect(page.locator("#detailEditForm #detailScheduleBtn")).toHaveCount(0);
});

test("themed schedule matches the mobile detail card surfaces", async ({
  page,
}, info) => {
  await page.clock.setFixedTime(new Date(`${trf.season.start_date}T12:00:00Z`));
  await page.route("**/api/v1/festivals/1/seasons?*", (route) =>
    route.fulfill({ json: { items: [trf.season], nextOffset: null } }),
  );
  await page.route("**/api/v1/seasons/*/dates?*", (route) =>
    route.fulfill({ json: { items: trf.openings, nextOffset: null } }),
  );
  await gotoMobileApp(page);
  await page.locator('[data-id="1"]').dispatchEvent("click");
  await expect(page.locator(".publicScheduleGroup")).toHaveCount(8);
  const toggle = page.locator("#detailDateRow");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(
    toggle.locator(".detailScheduleChevron svg[data-phosphor-icon=caret-right]"),
  ).toBeVisible();

  await expect(page.locator("#detailScheduleCard")).toBeHidden();
  await expect(page.locator("#detailTimeValue")).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#detailInfoCard #detailScheduleCard")).toBeVisible();
  await page.screenshot({ path: info.outputPath("schedule-in-detail.png") });
  await toggle.focus();
  await page.keyboard.press("Space");
  await expect(page.locator("#detailScheduleCard")).toBeHidden();
  await page.keyboard.press("Enter");
  await expect(page.locator("#detailScheduleCard")).toBeVisible();
});

test.use({
  viewport: { width: 412, height: 915 },
  isMobile: true,
  hasTouch: true,
});

async function gotoMobileApp(page, path = "/", options = {}) {
  const {
    expectedMode = "list",
    festivalResponseDelayMs = 0,
    standaloneApp = false,
  } = options;
  await stubMobileApp(page, { festivalResponseDelayMs, standaloneApp });
  await page.goto(path);
  await expect(page.locator("#mobileSheetShell")).toHaveAttribute(
    "data-mode",
    expectedMode,
  );
  if (expectedMode === "list") {
    await expect(page.locator('[data-id="1"]')).toBeVisible();
  }
}

async function gotoApp(page, path = "/", options = {}) {
  const { festivalResponseDelayMs = 0 } = options;
  await stubMobileApp(page, { festivalResponseDelayMs });
  await page.goto(path);
  await expect(page.locator('[data-id="1"]')).toBeVisible();
}

async function dragSheet(page, deltaY, options = {}) {
  const { steps = 12 } = options;
  const header = page.locator("#listHeader");
  const box = await header.boundingBox();
  if (!box) throw new Error("List header is not visible.");
  const startX = box.x + box.width / 2;
  const startY = box.y + Math.min(40, box.height / 2);
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX, startY + deltaY, { steps });
  await page.mouse.up();
}

async function readSheetOffset(shell) {
  return shell.evaluate((element) =>
    Number.parseFloat(element.style.getPropertyValue("--mobile-sheet-offset")),
  );
}

async function dragListSheetToFull(page) {
  const shell = page.locator("#mobileSheetShell");
  await expect(shell).toHaveAttribute("data-snap", "peek");
  const offset = await readSheetOffset(shell);
  expect(offset).toBeGreaterThan(12);
  // The starting list drag is setup for the detail flow, not a fling test.
  // Drag close to the full geometry so whichever real frame cadence the runner
  // delivers, the nearest snap is full. Retain actual pointer movement and
  // wait for the actual settled offset before interacting with the detail.
  await dragSheet(page, 12 - offset);
  await expect(shell).toHaveAttribute("data-snap", "full");
  await expect(shell).not.toHaveClass(/is-animating/);
  await expect.poll(() => readSheetOffset(shell)).toBe(0);
}

async function measureListDrag(page, deltas, intervalMs) {
  const shell = page.locator("#mobileSheetShell");
  const header = page.locator("#listHeader");
  const box = await header.boundingBox();
  if (!box) throw new Error("List header is not visible.");
  const x = box.x + box.width / 2;
  const y = box.y + Math.min(40, box.height / 2);
  const initialOffset = await readSheetOffset(shell);
  await page.evaluate(() => {
    const samples = [];
    globalThis.__renfoListDragSamples = samples;
    globalThis.addEventListener(
      "pointermove",
      (event) => {
        if (event.buttons === 1)
          samples.push({ y: event.clientY, time: event.timeStamp });
      },
      { capture: true, passive: true },
    );
  });
  await page.mouse.move(x, y);
  await page.mouse.down();
  await expect(shell).toHaveClass(/is-dragging/);
  for (const delta of deltas) {
    // Intentional cadence for a slow physical drag; actual event timestamps
    // are measured below so the test never assumes scheduler speed.
    if (intervalMs > 0) await page.waitForTimeout(intervalMs);
    await page.mouse.move(x, y + delta);
  }
  const heldOffset = await readSheetOffset(shell);
  const heldSnap = await shell.getAttribute("data-snap");
  await page.mouse.up();
  await expect(shell).not.toHaveClass(/is-dragging|is-animating/);
  const finalOffset = await readSheetOffset(shell);
  const finalSnap = await shell.getAttribute("data-snap");
  const samples = await page.evaluate(() => globalThis.__renfoListDragSamples);
  expect(samples.length).toBeGreaterThanOrEqual(2);
  const last = samples.at(-1);
  const previous = samples.at(-2);
  // Measure the actual last two pointermove events used by the controller,
  // without altering test/browser clocks or programmatically changing snaps.
  const velocity = (last.y - previous.y) / Math.max(1, last.time - previous.time);
  return { initialOffset, heldOffset, heldSnap, finalOffset, finalSnap, velocity };
}

async function dragDetailSheet(page, deltaY) {
  const header = page.locator("#detailHeader");
  const box = await header.boundingBox();
  if (!box) throw new Error("Detail header is not visible.");
  const startX = box.x + box.width / 2;
  const startY = box.y + Math.min(40, box.height / 2);
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX, startY + deltaY, { steps: 12 });
  await page.mouse.up();
}

async function getShellStyleMetrics(page) {
  return page.locator("#mobileSheetShell").evaluate((element) => {
    const styles = globalThis.getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return {
      left: Number.parseFloat(styles.left || "0") || 0,
      right: Number.parseFloat(styles.right || "0") || 0,
      bottom: Number.parseFloat(styles.bottom || "0") || 0,
      renderedBottomGap: Math.max(0, globalThis.innerHeight - rect.bottom),
      borderBottomLeftRadius:
        Number.parseFloat(styles.borderBottomLeftRadius || "0") || 0,
      borderBottomRightRadius:
        Number.parseFloat(styles.borderBottomRightRadius || "0") || 0,
    };
  });
}

async function getVerticalBounds(page, selector) {
  return page.locator(selector).evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return {
      top: rect.top,
      bottom: rect.bottom,
      height: rect.height,
    };
  });
}

async function getRowStyles(page, selector) {
  return page.locator(selector).evaluateAll((elements) =>
    elements.map((element) => {
      const styles = globalThis.getComputedStyle(element);
      return {
        backgroundColor: styles.backgroundColor,
        cursor: styles.cursor,
      };
    }),
  );
}

async function getButtonStyle(page, selector) {
  return page.locator(selector).evaluate((element) => {
    const styles = globalThis.getComputedStyle(element);
    return {
      backgroundColor: styles.backgroundColor,
      backgroundImage: styles.backgroundImage,
      material: (() => {
        const face = globalThis.getComputedStyle(element, "::before");
        return face.borderImageSource === "none"
          ? face.backgroundImage
          : face.borderImageSource;
      })(),
      materialTheme: styles.getPropertyValue("--panel-material-theme").trim(),
      backdropFilter: styles.backdropFilter || styles.webkitBackdropFilter,
      faceOpacity: Number(globalThis.getComputedStyle(element, "::before").opacity),
      depth: styles.boxShadow,
      sheen: globalThis.getComputedStyle(element, "::before").boxShadow,
      mask:
        globalThis.getComputedStyle(element, "::before").maskImage ||
        globalThis.getComputedStyle(element, "::before").webkitMaskImage,
    };
  });
}

async function getElementBounds(page, selector) {
  return page.locator(selector).evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return {
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
      left: rect.left,
      width: rect.width,
      height: rect.height,
    };
  });
}

test("keeps the mobile sheet at peek while the list is still loading", async ({
  page,
}) => {
  await stubMobileApp(page, { festivalResponseDelayMs: 1200 });
  await page.goto("/");

  const shell = page.locator("#mobileSheetShell");
  await expect(shell).toHaveAttribute("data-mode", "list");
  await expect(shell).toHaveAttribute("data-snap", "peek");
  await expect(page.locator(".loadingSkeletonListRow").first()).toBeVisible();

  const shellBounds = await getVerticalBounds(page, "#mobileSheetShell");
  expect(shellBounds.height).toBeGreaterThan(100);
  expect(shellBounds.height).toBeLessThan(220);
});

test("matches the standalone mobile sheet bottom gap to the side inset", async ({
  page,
}) => {
  await gotoMobileApp(page, "/", { standaloneApp: true });

  await expect
    .poll(() =>
      page.evaluate(() => globalThis.document.body.classList.contains("standalone-app")),
    )
    .toBe(true);

  const shellMetrics = await getShellStyleMetrics(page);
  expect(
    Math.abs(shellMetrics.renderedBottomGap - shellMetrics.left),
  ).toBeLessThanOrEqual(1);
});

const mapMaterialViewports = [
  [412, 844],
  [461, 678],
  [951, 669],
  [1280, 900],
];

async function openMapMaterialFixture(page, desktop = false) {
  await page.route("**/*", (route) =>
    new URL(route.request().url()).hostname === "127.0.0.1"
      ? route.continue()
      : route.abort(),
  );
  if (desktop) await gotoApp(page);
  else await gotoMobileApp(page, "/", { standaloneApp: true });
}

async function assertMapMaterialAtViewport(page, info, width, height) {
  await page.evaluate(
    (safeRight) => {
      globalThis.document.body.style.setProperty("--mobile-sheet-safe-right", safeRight);
      globalThis.dispatchEvent(new Event("resize"));
    },
    width === 461 || width === 951 ? "84px" : "0px",
  );
  if (width === 461) {
    await expect(page.locator("body")).toHaveClass(/folded-rail-mode/);
  } else {
    await expect(page.locator("body")).not.toHaveClass(/folded-rail-mode/);
  }
  const readViewport = () =>
    page.evaluate(() => ({
      innerWidth: globalThis.innerWidth,
      innerHeight: globalThis.innerHeight,
      visualWidth: globalThis.visualViewport?.width ?? globalThis.innerWidth,
      visualHeight: globalThis.visualViewport?.height ?? globalThis.innerHeight,
    }));
  await expect.poll(async () => (await readViewport()).innerWidth).toBe(width);
  await expect.poll(async () => (await readViewport()).innerHeight).toBe(height);
  await expect
    .poll(async () => Math.abs((await readViewport()).visualWidth - width))
    .toBeLessThanOrEqual(1);
  await expect
    .poll(async () => Math.abs((await readViewport()).visualHeight - height))
    .toBeLessThanOrEqual(1);
  console.log(
    "MAP_ACTUAL_VIEWPORT",
    JSON.stringify({ expected: [width, height], actual: await readViewport() }),
  );
  for (const theme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: theme });
    // A viewport/rail change starts the actual sheet-following transition.
    // Verify settled placement before sampling hit targets or taking a frame.
    await expect
      .poll(
        async () => {
          const controls = await getElementBounds(page, "#mobileMapControls");
          const group = await getElementBounds(page, ".mobileMapControlGroup");
          const checkIn = await getElementBounds(page, ".mapCheckInToolbar");
          const sheet = await getElementBounds(page, "#mobileSheetShell");
          if (width === 1280) return Math.abs(controls.top - 10);
          if (width === 461) {
            return Math.max(
              Math.abs(sheet.top - group.bottom - 14),
              Math.abs(group.bottom - checkIn.bottom),
            );
          }
          return Math.abs(sheet.top - controls.bottom - 10);
        },
        { timeout: 3000, message: `Map controls settle at ${width}px in ${theme}` },
      )
      .toBeLessThanOrEqual(1);
    await expect(page.locator("html")).toHaveAttribute("data-effective-theme", theme);
    const touchContext = await page.evaluate(
      () => globalThis.matchMedia("(pointer: coarse), (max-width: 640px)").matches,
    );
    const itemSize = touchContext ? 44 : 36;
    const group = page.locator(".mobileMapControlGroup");
    const checkIn = page.locator("#mapCheckInBtn");
    await expect(group).toHaveAttribute("data-gk-live-toolbar", "");
    await expect(group).toHaveCSS("backdrop-filter", /blur\(/);
    await expect(group).toHaveAttribute("data-orientation", "vertical");
    await expect(group).toHaveCSS("gap", "4px");
    await expect(group).toHaveCSS("padding-top", width === 1280 ? "3px" : "0px");
    await expect(group).toHaveCSS("width", width === 1280 ? `${itemSize + 6}px` : "44px");
    await expect(group).toHaveCSS(
      "height",
      width === 1280 ? `${itemSize * 2 + 10}px` : "92px",
    );
    await expect(checkIn).toHaveAttribute("data-gk-live-item", "");
    await expect(checkIn).toHaveCSS("height", `${itemSize}px`);
    await expect(checkIn).toHaveCSS("padding-left", "0px");
    expect(
      await checkIn.evaluate((node) => [node.offsetWidth, node.offsetHeight]),
    ).toEqual([itemSize, itemSize]);
    await expect
      .poll(async () => {
        const target = await checkIn.boundingBox();
        return Math.max(
          Math.abs(target.width - itemSize),
          Math.abs(target.height - itemSize),
        );
      })
      .toBeLessThanOrEqual(0.1);
    const checkInSurface = checkIn.locator("xpath=ancestor::*[@data-gk-live-toolbar][1]");
    await expect(checkInSurface).toHaveCSS("backdrop-filter", /blur\(/);
    await expect(checkInSurface.locator("canvas, [data-lg-canvas]")).toHaveCount(0);
    const expectedFill =
      theme === "dark" ? "rgba(63, 63, 63, 0.63)" : "rgba(248, 248, 248, 0.55)";
    for (const face of [group, checkInSurface]) {
      await expect(face).toHaveCSS("background-color", expectedFill);
      await expect(face).toHaveCSS("box-shadow", /0px 3px 9px/);
      const paint = await face.evaluate((node) => {
        const s = globalThis.getComputedStyle(node, "::before");
        return {
          background: s.backgroundImage,
          sheen: s.boxShadow,
          mask: s.maskImage || s.webkitMaskImage,
        };
      });
      expect(paint.background).toBe("none");
      expect(paint.sheen).toMatch(/inset.*inset/);
      expect(paint.mask).toContain("linear-gradient");
    }
    for (const selector of ["#mobileMapStyleBtn", "#mobileUserLocationBtn"]) {
      const item = page.locator(selector);
      await expect(item).toHaveAttribute("data-gk-live-item", "");
      await expect(item).toHaveCSS("height", `${itemSize}px`);
      const target = await item.boundingBox();
      expect(target.width).toBeGreaterThanOrEqual(itemSize);
      expect(target.height).toBeGreaterThanOrEqual(itemSize);
    }
    for (const id of ["#mobileMapStyleBtn", "#mobileUserLocationBtn", "#mapCheckInBtn"]) {
      await expect(page.locator(id)).toBeVisible();
      const readHit = () =>
        page.locator(id).evaluate((e) => {
          const doc = globalThis.document;
          const describe = (node) => {
            if (!node) return null;
            const r = node.getBoundingClientRect();
            const computed = globalThis.getComputedStyle(node);
            const before = globalThis.getComputedStyle(node, "::before");
            return {
              tag: node.tagName,
              id: node.id,
              className: node.getAttribute("class"),
              bounds: { x: r.x, y: r.y, width: r.width, height: r.height },
              pointerEvents: computed.pointerEvents,
              zIndex: computed.zIndex,
              position: computed.position,
              transform: computed.transform,
              isolation: computed.isolation,
              overflow: computed.overflow,
              visibility: computed.visibility,
              opacity: computed.opacity,
              before: {
                content: before.content,
                pointerEvents: before.pointerEvents,
                zIndex: before.zIndex,
                clipPath: before.clipPath,
              },
            };
          };
          const ancestors = (node) => {
            const out = [];
            while (node && out.length < 10) {
              out.push(describe(node));
              node = node.parentElement;
            }
            return out;
          };
          const r = e.getBoundingClientRect();
          const x = r.x + r.width / 2;
          const y = r.y + r.height / 2;
          const hit = doc.elementFromPoint(x, y);
          const vv = globalThis.visualViewport;
          return {
            point: { x, y },
            viewport: {
              innerWidth: globalThis.innerWidth,
              innerHeight: globalThis.innerHeight,
              clientWidth: doc.documentElement.clientWidth,
              clientHeight: doc.documentElement.clientHeight,
              devicePixelRatio: globalThis.devicePixelRatio,
              visualViewport: vv && {
                width: vv.width,
                height: vv.height,
                offsetLeft: vv.offsetLeft,
                offsetTop: vv.offsetTop,
                scale: vv.scale,
              },
            },
            rail: {
              bodyClass: doc.body.className,
              safeRight: globalThis
                .getComputedStyle(doc.body)
                .getPropertyValue("--mobile-sheet-safe-right")
                .trim(),
              shell: describe(doc.querySelector("#mobileSheetShell")),
              map: describe(doc.querySelector("#mobileMapControls")),
            },
            expectedAncestors: ancestors(e),
            actualAncestors: ancestors(hit),
            stack: doc.elementsFromPoint(x, y).slice(0, 10).map(describe),
            // A null target outside the initial CSS viewport is evidence of the
            // WebKit live-resize fixture limitation, not a control failure.
            clampedHit: describe(
              doc.elementFromPoint(
                Math.min(x, globalThis.innerWidth - 1),
                Math.min(y, globalThis.innerHeight - 1),
              ),
            ),
            receivesHit: e.contains(hit),
          };
        });
      try {
        await expect
          .poll(
            async () =>
              page.locator(id).evaluate((e) => {
                const r = e.getBoundingClientRect();
                return e.contains(
                  globalThis.document.elementFromPoint(
                    r.x + r.width / 2,
                    r.y + r.height / 2,
                  ),
                );
              }),
            {
              timeout: 3000,
              message: `${id} center receives the native hit at ${width}px in ${theme}`,
            },
          )
          .toBe(true);
      } catch (failure) {
        // Preserve the original failure. Diagnostics are deliberately only
        // executed after a failed assertion in this synthetic browser fixture.
        const original = await readHit();
        console.log("MAP_HIT_FAILURE", JSON.stringify({ id, width, theme, ...original }));
        await page
          .screenshot({ path: info.outputPath("map-hit-failure.png") })
          .catch(() => {});
        const diagnostic = await page.addStyleTag({
          content: `
              #mobileMapControls > .mobileMapControlGroup,
              #mapCheckInBtn { isolation: auto !important; }
              #mobileMapControls > .mobileMapControlGroup::before,
              #mapCheckInBtn::before { content: none !important; }
            `,
        });
        try {
          await page.evaluate(
            () =>
              new Promise((resolve) =>
                globalThis.requestAnimationFrame(() =>
                  globalThis.requestAnimationFrame(resolve),
                ),
              ),
          );
          console.log(
            "MAP_HIT_WITHOUT_FACE_DIAGNOSTIC",
            JSON.stringify({ id, width, theme, ...(await readHit()) }),
          );
          await page
            .screenshot({
              path: info.outputPath("map-hit-without-face-diagnostic.png"),
            })
            .catch(() => {});
        } finally {
          await diagnostic.evaluate((node) => node.remove());
        }
        throw failure;
      }
    }
    await page.locator("#mobileMapControls").screenshot({
      path: info.outputPath("map-" + width + "-" + theme + ".png"),
      animations: "disabled",
    });
  }
  // Every viewport retains live material media/accessibility handling and native hit/focus.
  await page.emulateMedia({ contrast: "more" });
  for (const selector of [
    "#mobileMapStyleBtn",
    "#mobileUserLocationBtn",
    "#mapCheckInBtn",
  ]) {
    await page.locator(selector).focus();
    await expect(page.locator(selector)).toBeFocused();
    expect((await getButtonStyle(page, selector)).material).toBe("none");
  }
  await page.emulateMedia({ contrast: "no-preference" });
}

test("floating map controls use opt-in live material across a live viewport cycle", async ({
  page,
}, info) => {
  // Playwright WebKit mobile emulation retains its initial hit-test viewport
  // after setViewportSize. The fresh-context tests below prove the full
  // geometry, both themes and native center hit targets on both engines.
  test.skip(
    info.project.name === "webkit",
    "WebKit mobile viewport changes require fresh contexts",
  );
  test.setTimeout(45000);
  await page.setViewportSize({ width: 412, height: 844 });
  await openMapMaterialFixture(page);
  for (const [width, height] of mapMaterialViewports) {
    await page.setViewportSize({ width, height });
    await assertMapMaterialAtViewport(page, info, width, height);
  }
});

// Decode only fictional local browser screenshots. The application never
// reads a map or screenshot; its native compositor applies the shared material.
async function readNeutralControlPaint(
  page,
  selectors,
  backdropSelector,
  colors,
  info,
  theme,
) {
  for (const selector of selectors) await page.locator(selector).scrollIntoViewIfNeeded();
  const backdrop = page.locator(backdropSelector);
  const old = await backdrop.getAttribute("style");
  const samples = [];
  // Measure glyph strokes and adjoining body from ONE genuinely rendered frame. The previous
  // hide-glyph subtraction mutates the captured DOM and stock optics may change tone/whole face.
  // A standalone alpha mask of the fixture SVG identifies real foreground pixels without
  // touching the page, worker, rendering mode or any visible control.
  let lastFrame;
  async function capture() {
    const png = await page.screenshot({ animations: "disabled" });
    lastFrame = png;
    return page.evaluate(
      async ({ data, ids }) => {
        const image = new globalThis.Image();
        image.src = "data:image/png;base64," + data;
        await image.decode();
        const c = globalThis.document.createElement("canvas");
        c.width = image.naturalWidth;
        c.height = image.naturalHeight;
        const g = c.getContext("2d");
        g.drawImage(image, 0, 0);
        const pixels = g.getImageData(0, 0, c.width, c.height).data;
        const scale = c.width / globalThis.innerWidth;
        const pixel = (x, y) =>
          Array.from(pixels.slice((y * c.width + x) * 4, (y * c.width + x) * 4 + 3));
        const lum = (rgb) =>
          rgb
            .map((v) => v / 255)
            .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
            .reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
        const contrast = (a, b) =>
          (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
        const median = (values) =>
          [0, 1, 2].map(
            (i) =>
              values.map((v) => v[i]).sort((a, b) => a - b)[
                Math.floor(values.length / 2)
              ],
          );
        const results = [];
        for (const selector of ids) {
          const control = globalThis.document.querySelector(selector),
            svg = control?.querySelector("svg");
          if (!control || !svg)
            throw new Error("Missing real fixture glyph: " + selector);
          const box = control.getBoundingClientRect(),
            glyph = svg.getBoundingClientRect();
          if (
            !glyph.width ||
            !glyph.height ||
            box.x < 0 ||
            box.y < 0 ||
            box.right > globalThis.innerWidth + 1 ||
            box.bottom > globalThis.innerHeight + 1
          )
            throw new Error("Fixture glyph outside viewport: " + selector);
          const clone = svg.cloneNode(true);
          clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
          clone.setAttribute("width", String(glyph.width * scale));
          clone.setAttribute("height", String(glyph.height * scale));
          const originals = [svg, ...svg.querySelectorAll("*")],
            copies = [clone, ...clone.querySelectorAll("*")];
          originals.forEach((node, index) => {
            const style = globalThis.getComputedStyle(node),
              copy = copies[index];
            for (const prop of [
              "stroke-width",
              "stroke-linecap",
              "stroke-linejoin",
              "stroke-dasharray",
              "stroke-dashoffset",
              "fill-rule",
              "clip-rule",
              "vector-effect",
            ])
              copy.style.setProperty(prop, style.getPropertyValue(prop));
            copy.style.setProperty("stroke", style.stroke === "none" ? "none" : "black");
            copy.style.setProperty("fill", style.fill === "none" ? "none" : "black");
            copy.style.setProperty("opacity", "1");
            copy.style.setProperty("stroke-opacity", "1");
            copy.style.setProperty("fill-opacity", "1");
          });
          const maskImage = new globalThis.Image();
          maskImage.src =
            "data:image/svg+xml;charset=utf-8," +
            encodeURIComponent(new globalThis.XMLSerializer().serializeToString(clone));
          await maskImage.decode();
          const left = Math.floor(glyph.x * scale),
            top = Math.floor(glyph.y * scale);
          const mask = globalThis.document.createElement("canvas");
          mask.width = Math.ceil(glyph.width * scale) + 2;
          mask.height = Math.ceil(glyph.height * scale) + 2;
          const mg = mask.getContext("2d");
          mg.drawImage(
            maskImage,
            glyph.x * scale - left,
            glyph.y * scale - top,
            glyph.width * scale,
            glyph.height * scale,
          );
          const mp = mg.getImageData(0, 0, mask.width, mask.height).data;
          const alpha = (x, y) =>
            x < left || y < top || x >= left + mask.width || y >= top + mask.height
              ? 0
              : mp[((y - top) * mask.width + x - left) * 4 + 3];
          const x0 = Math.ceil((box.x + 2) * scale),
            x1 = Math.floor((box.right - 2) * scale),
            y0 = Math.ceil((box.y + 2) * scale),
            y1 = Math.floor((box.bottom - 2) * scale);
          const interior = (x, y) => x >= x0 && x < x1 && y >= y0 && y < y1;
          const bg = [];
          const contrasts = [];
          const glyphColors = [];
          const cx = (box.x + box.width / 2) * scale,
            cy = (box.y + box.height / 2) * scale;
          for (let y = y0; y < y1; y++)
            for (let x = x0; x < x1; x++) {
              if (
                alpha(x, y) < 12 &&
                Math.abs(x - cx) < box.width * scale * 0.34 &&
                Math.abs(y - cy) < box.height * scale * 0.34
              )
                bg.push(pixel(x, y));
              if (alpha(x, y) < 200) continue;
              const neighbors = [];
              const r = Math.max(2, Math.ceil(scale * 3));
              for (let dy = -r; dy <= r; dy++)
                for (let dx = -r; dx <= r; dx++) {
                  if (
                    !interior(x + dx, y + dy) ||
                    alpha(x + dx, y + dy) > 12 ||
                    Math.abs(dx) + Math.abs(dy) < Math.ceil(scale)
                  )
                    continue;
                  neighbors.push(pixel(x + dx, y + dy));
                }
              if (neighbors.length < 3) continue;
              const fg = pixel(x, y),
                local = median(neighbors);
              if (Math.max(...fg.map((v, i) => Math.abs(v - local[i]))) < 12) continue;
              contrasts.push(contrast(fg, local));
              glyphColors.push(fg);
            }
          if (!bg.length) throw new Error("No painted body in " + selector);
          contrasts.sort((a, b) => b - a);
          results.push({
            center: median(bg),
            contrast: contrasts[Math.min(3, contrasts.length - 1)] || 0,
            glyphPixels: contrasts.length,
            glyph: glyphColors.length ? median(glyphColors) : [0, 0, 0],
            tone: control.closest("[data-lg-tone]")?.getAttribute("data-lg-tone") ?? null,
          });
        }
        return results;
      },
      { data: png.toString("base64"), ids: selectors },
    );
  }
  const delta = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  try {
    for (const color of colors) {
      await backdrop.evaluate(
        (node, value) => node.style.setProperty("background", value, "important"),
        color,
      );
      // Two successive real frames must agree. Worker's asynchronous adaptation can otherwise
      // sample a mismatched earlier theme. The unchanged test watchdog bounds this observation.
      // The pinned upstream keeps a requested tone for 350ms, crossfades for 500ms,
      // and regular adaptation settles over 290ms. Two early equal images may precede
      // the tone change. Keep the actual first reading as a diagnostic and require
      // the declared transition interval plus stable consecutive visible pixels.
      const notBefore = Date.now() + 1140;
      let prior = await capture(),
        settled = prior;
      const initial = prior;
      // The development material freezes label ink to its actual appearance.
      // A late native worker tone event must not make real detail glyphs
      // unreadable even before the effect settles.
      if (selectors.every((selector) => selector.startsWith("#detail"))) {
        for (const [index, observed] of initial.entries()) {
          expect(
            observed.contrast,
            selectors[index] + " initial painted icon contrast",
          ).toBeGreaterThanOrEqual(3);
        }
      }
      await expect
        .poll(
          async () => {
            settled = await capture();
            const diff = Math.max(
              ...settled.map((v, i) =>
                Math.max(
                  delta(v.center, prior[i].center),
                  delta(v.glyph, prior[i].glyph),
                  v.tone === prior[i].tone ? 0 : 255,
                ),
              ),
            );
            prior = settled;
            return Date.now() < notBefore ? Number.POSITIVE_INFINITY : diff;
          },
          {
            timeout: 12000,
            message: "Stock optical frame settles without foreground DOM changes",
          },
        )
        .toBeLessThanOrEqual(8);
      samples.push(settled);
      console.log(
        "STOCK_INITIAL_OPTIC",
        JSON.stringify({ theme, backdrop: color, initial }),
      );
      await info.attach("stock-optical-" + theme + "-" + color.slice(1), {
        body: lastFrame,
        contentType: "image/png",
      });
    }
  } finally {
    await backdrop.evaluate(
      (node, value) =>
        value === null
          ? node.removeAttribute("style")
          : node.setAttribute("style", value),
      old,
    );
  }
  return samples;
}

async function assertSharedNeutralTransmission(
  page,
  selectors,
  backdropSelector,
  info,
  theme,
) {
  const samples = await readNeutralControlPaint(
    page,
    selectors,
    backdropSelector,
    ["#00c6ec", "#ed297b", "#ffffff", "#000000"],
    info,
    theme,
  );
  const delta = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  for (let i = 0; i < selectors.length; i++) {
    const control = selectors[i];
    const observations = samples.map((s) => s[i]);
    const chroma = delta(observations[0].center, observations[1].center);
    const range = delta(observations[2].center, observations[3].center);
    const contrast = Math.min(...observations.map((s) => s.contrast));
    console.log(
      "NEUTRAL_PAINT",
      JSON.stringify({ theme, control, chroma, range, contrast, observations }),
    );
    expect(chroma, control + " actual cyan/magenta transmission").toBeGreaterThanOrEqual(
      20,
    );
    expect(range, control + " actual black/white transmission").toBeGreaterThanOrEqual(
      20,
    );
    // These specific controls are icon-only, not visible text labels. Use WCAG
    // 2.2 SC 1.4.11 non-text contrast (3:1) for actual painted glyphs; the old
    // baked-material custom icon target was 4.5:1. Ordinary visible text keeps
    // its separate 4.5:1 requirement in the stock-text regression.
    const semantic = await page.locator(control).evaluate((node) => ({
      text: node.textContent.trim(),
      label: node.getAttribute("aria-label"),
    }));
    expect(semantic.text, control + " is an icon-only surface").toBe("");
    expect(semantic.label, control + " retains an accessible name").toBeTruthy();
    expect(
      contrast,
      control + " actual rendered non-text glyph contrast",
    ).toBeGreaterThanOrEqual(3);
    expect(Math.min(...observations.map((s) => s.glyphPixels))).toBeGreaterThan(8);
  }
  await page.screenshot({
    path: info.outputPath("neutral-paint-" + theme + ".png"),
    animations: "disabled",
  });
}

for (const [width, height] of mapMaterialViewports) {
  test.describe(`fresh optical map control context ${width}×${height}`, () => {
    test.use({
      viewport: { width, height },
      screen: { width, height },
      isMobile: width !== 1280,
      hasTouch: width !== 1280,
    });
    test("floating map controls use opt-in live material without legacy effects", async ({
      page,
    }, info) => {
      test.setTimeout(45000);
      await openMapMaterialFixture(page, width === 1280);
      await assertMapMaterialAtViewport(page, info, width, height);
    });
    test("neutral map material transmits real backdrop while every control glyph remains readable", async ({
      page,
    }, info) => {
      test.setTimeout(90000);
      await openMapMaterialFixture(page, width === 1280);
      await page.evaluate(
        (safeRight) => {
          globalThis.document.body.style.setProperty(
            "--mobile-sheet-safe-right",
            safeRight,
          );
          globalThis.dispatchEvent(new Event("resize"));
        },
        width === 461 || width === 951 ? "84px" : "0px",
      );
      // Measure actual shipped Phosphor glyphs, not synthetic stand-ins.
      await expect(
        page.locator("#mobileMapStyleBtn svg[data-phosphor-icon]"),
      ).toBeVisible();
      await expect(
        page.locator("#mobileUserLocationBtn svg[data-phosphor-icon=navigation-arrow]"),
      ).toBeVisible();
      await expect(
        page.locator("#mapCheckInBtn svg[data-phosphor-icon=seal-check]"),
      ).toBeVisible();
      const selectors = [
        "#mobileMapStyleBtn",
        "#mobileUserLocationBtn",
        "#mapCheckInBtn",
      ];
      const expectedGlyphSize = glassControlGlyphSizes.touchToolbar;
      for (const id of selectors) {
        await expect(page.locator(id)).toBeVisible();
        await expect(page.locator(id + " svg[data-phosphor-icon]")).toHaveCSS(
          "width",
          expectedGlyphSize + "px",
        );
        await expect(page.locator(id + " svg[data-phosphor-icon]")).toHaveCSS(
          "height",
          expectedGlyphSize + "px",
        );
      }
      for (const theme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        await expect(page.locator("html")).toHaveAttribute("data-effective-theme", theme);
        await expect
          .poll(async () => {
            const group = await getElementBounds(page, ".mobileMapControlGroup");
            const checkIn = await getElementBounds(page, ".mapCheckInToolbar");
            const sheet = await getElementBounds(page, "#mobileSheetShell");
            const host = await getElementBounds(page, "#mobileMapControls");
            if (width === 1280) return Math.abs(host.top - 10);
            if (width === 461)
              return Math.max(
                Math.abs(sheet.top - group.bottom - 14),
                Math.abs(group.bottom - checkIn.bottom),
              );
            return Math.abs(sheet.top - host.bottom - 10);
          })
          .toBeLessThanOrEqual(1);
        await assertSharedNeutralTransmission(page, selectors, "#map", info, theme);
      }
      await page.locator("#mobileMapStyleBtn").focus();
      await expect(page.locator("#mobileMapStyleBtn")).toBeFocused();
    });
  });
}

async function openFoldedRailFixture(page) {
  await page.setViewportSize({ width: 461, height: 678 });
  await gotoMobileApp(page, "/", { standaloneApp: true });
  await expect.poll(() => page.evaluate(() => globalThis.innerWidth)).toBe(461);
  // Simulate a right-side OS rail inside the CSS viewport. Actual hardware
  // reports this through env(safe-area-inset-right).
  await page.addStyleTag({
    content: "body { --mobile-sheet-safe-right: 84px; }",
  });
  const shell = page.locator("#mobileSheetShell");
  const controls = page.locator("#mobileMapControls");
  await page.evaluate(() => globalThis.dispatchEvent(new Event("resize")));
  await expect(page.locator("body")).toHaveClass(/folded-rail-mode/);
  const readRailGeometry = () =>
    page.evaluate(() => {
      const doc = globalThis.document;
      const box = (selector) => {
        const r = doc.querySelector(selector).getBoundingClientRect();
        return {
          top: r.top,
          right: r.right,
          bottom: r.bottom,
          left: r.left,
          width: r.width,
          height: r.height,
        };
      };
      const groupElement = doc.querySelector(".mobileMapControlGroup");
      const groupStyle = globalThis.getComputedStyle(groupElement);
      const list = doc.querySelector("#list");
      return {
        sheet: box("#mobileSheetShell"),
        group: box(".mobileMapControlGroup"),
        checkIn: box(".mapCheckInToolbar"),
        mode: doc.querySelector("#mobileSheetShell").dataset.mode,
        detail: box("#detailPanel"),
        search: box("#searchWrap"),
        profile: box("#headerActions [data-lg-toolbar]:has(#accountOpenBtn)"),
        menu: box(
          "#headerActions [data-lg-toolbar]:has([data-renfo-control=optionsBtn])",
        ),
        padding: groupStyle.paddingTop,
        gap: groupStyle.gap,
        checkHeight: globalThis.getComputedStyle(doc.querySelector("#mapCheckInBtn"))
          .height,
        menuHeight: globalThis.getComputedStyle(
          doc.querySelector("[data-renfo-control=optionsBtn]"),
        ).height,
        firstControl: doc.querySelector("#headerActions [data-lg-toolbar-item]").id,
        listWidth:
          list.clientWidth - parseFloat(globalThis.getComputedStyle(list).paddingRight),
      };
    });
  const assertAboveSheet = async () => {
    await expect(controls).toBeVisible();
    await expect
      .poll(async () => {
        const { sheet, group, checkIn } = await readRailGeometry();
        return Math.max(
          Math.abs(sheet.top - group.bottom - 14),
          Math.abs(group.bottom - checkIn.bottom),
        );
      })
      .toBeLessThanOrEqual(1);
    // After returning from a detail sheet, the map gap may settle one frame
    // before the list header. Wait for the same precise existing right rail
    // boundary; do not widen the permitted content or round its viewport box.
    await expect
      .poll(async () => {
        const geometry = await readRailGeometry();
        return geometry.mode === "detail" ? geometry.detail.right : geometry.search.right;
      })
      .toBeLessThanOrEqual(377.25);
    const {
      sheet,
      group,
      checkIn,
      mode,
      search,
      profile,
      menu,
      padding,
      gap,
      checkHeight,
      menuHeight,
      firstControl,
      listWidth,
    } = await readRailGeometry();
    expect(sheet.right).toBeGreaterThanOrEqual(452);
    expect(Math.abs((group.left + group.width / 2) / 461 - 0.896)).toBeLessThan(0.02);
    expect(Math.abs((checkIn.left + checkIn.width / 2) / 461 - 0.103)).toBeLessThan(0.02);
    expect(padding).toBe("0px");
    expect(gap).toBe("4px");
    expect(group.width).toBe(44);
    expect(group.height).toBe(92);
    expect(checkHeight).toBe(glassControlThemes.touchToolbar["--lg-toolbar-item-size"]);
    expect(checkIn.width).toBeGreaterThan(0);
    expect(group.top).toBeGreaterThanOrEqual(10);
    if (mode === "detail") {
      await expect
        .poll(async () => (await readRailGeometry()).detail.right)
        .toBeLessThanOrEqual(377.25);
    } else {
      await expect(page.locator("#brandHomeLink")).toBeHidden();
      expect(search.right).toBeLessThanOrEqual(377.25);
      expect(search.right).toBeGreaterThanOrEqual(370);
      expect(search.top - sheet.top).toBeLessThanOrEqual(25);
      expect(profile.width).toBeGreaterThan(0);
      expect(menu.width).toBe(44);
      expect(profile.width).toBe(menu.width);
      expect(menuHeight).toBe(glassControlThemes.touchToolbar["--lg-toolbar-item-size"]);
      await expect(
        page.locator("[data-renfo-control=optionsBtn] [data-renfo-glyph=menuTrigger]"),
      ).toHaveCSS("width", "28px");
      await expect(
        page.locator(
          "#headerActions [data-lg-toolbar]:has([data-renfo-control=optionsBtn])",
        ),
      ).not.toHaveAttribute("data-renfo-menu-trigger-toolbar");
      expect(
        Math.abs(profile.left + profile.width / 2 - (group.left + group.width / 2)),
      ).toBeLessThanOrEqual(1);
      expect(Math.abs(profile.top - sheet.top - 18)).toBeLessThanOrEqual(1);
      expect(Math.abs(menu.top - profile.bottom - 16)).toBeLessThanOrEqual(1);
      expect(menu.bottom).toBeLessThanOrEqual(sheet.bottom);
      expect(firstControl).toBe("accountOpenBtn");
      expect(listWidth).toBeLessThanOrEqual(377);
    }
  };
  const dragFoldedGrabber = async (delta, hold = false) => {
    const grabber = await page.locator("#listGrabber").boundingBox();
    if (!grabber) throw new Error("Grabber unavailable");
    const x = grabber.x + grabber.width / 2,
      y = grabber.y + grabber.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + delta, { steps: 20 });
    if (!hold) await page.mouse.up();
    return { x, y: y + delta };
  };
  return { shell, controls, assertAboveSheet, dragFoldedGrabber };
}

async function settleFoldedList(page, info, fixture) {
  const { shell, assertAboveSheet, dragFoldedGrabber } = fixture;
  // The grabber is the explicit drag affordance (the compact header center
  // is now search, not the former blank brand row).
  const held = await dragFoldedGrabber(-170, true);
  await assertAboveSheet();
  if (info.project.name === "chromium") {
    await page.screenshot({
      path: info.outputPath("duo-folded-native-list.png"),
      animations: "disabled",
    });
  }
  // A final one-pixel movement after the layout checks models a settled
  // drag rather than flinging with the previous synthetic movement velocity.
  await page.mouse.move(held.x, held.y + 1);
  await page.mouse.up();
  await expect(shell).toHaveAttribute("data-snap", "mid");
  await expect
    .poll(async () =>
      Math.abs((await getElementBounds(page, "#mobileSheetShell")).top / 678 - 0.518),
    )
    .toBeLessThanOrEqual(0.005);
  await expect
    .poll(async () => {
      const bounds = await getElementBounds(page, ".mapCheckInToolbar");
      const sheetBounds = await getElementBounds(page, "#mobileSheetShell");
      return (
        Math.abs(
          bounds.top + bounds.height / 2 - (sheetBounds.top - 14 - bounds.height / 2),
        ) / 678
      );
    })
    .toBeLessThanOrEqual(0.005);
  await assertAboveSheet();
  if (info.project.name === "chromium") {
    await page.screenshot({
      path: info.outputPath("duo-folded-native-list-settled.png"),
      animations: "disabled",
    });
  }
}

// Each independent user journey has a fresh Home Screen context. Retain the
// full geometry, actual native hits, snap, and return transitions, without
// putting unrelated menu/Settings interactions into a single 15s watchdog.
test("standalone mobile map controls follow the sheet above the safe rail", async ({
  page,
}, info) => {
  const fixture = await openFoldedRailFixture(page);
  const { shell, controls, assertAboveSheet } = fixture;
  await expect(shell).toHaveAttribute("data-snap", "peek");
  await assertAboveSheet();
  // The visible rail is actually interactive, while the full-width map
  // controls container does not intercept the map between its buttons.
  for (const selector of [
    "#mobileMapStyleBtn",
    "#mobileUserLocationBtn",
    "#mapCheckInBtn",
    "#accountOpenBtn",
    "[data-renfo-control=optionsBtn]",
  ]) {
    expect(
      await page.locator(selector).evaluate((button) => {
        const r = button.getBoundingClientRect();
        return button.contains(
          globalThis.document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
        );
      }),
    ).toBe(true);
  }
  expect(
    await controls.evaluate((element) => {
      const r = element.getBoundingClientRect();
      return !element.contains(
        globalThis.document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
      );
    }),
  ).toBe(true);
  await page.locator("#mobileMapStyleBtn").click();
  await expect
    .poll(() => page.evaluate(() => globalThis.__mockMapInstances?.[0]?.mapType))
    .toBe("hybrid");
  await page.locator("#mobileMapStyleBtn").click();
  await expect
    .poll(() => page.evaluate(() => globalThis.__mockMapInstances?.[0]?.mapType))
    .toBe("standard");
  await page.locator("[data-renfo-control=optionsBtn]").click();
  await expect(page.locator("[data-renfo-menu=optionsMenu]:not([inert])")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-renfo-menu=optionsMenu]:not([inert])")).toBeHidden();
  await page.locator("#accountOpenBtn").click();
  await expect(page.locator("#settingsRootView")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#authModal")).toBeHidden();
  await page.locator("#accountOpenBtn").blur();
  await assertAboveSheet();
  await settleFoldedList(page, info, fixture);
});

async function moveFoldedListToMid(page, fixture) {
  const held = await fixture.dragFoldedGrabber(-170, true);
  await page.mouse.move(held.x, held.y + 1);
  await page.mouse.up();
  await expect(fixture.shell).toHaveAttribute("data-snap", "mid");
  await expect
    .poll(async () =>
      Math.abs((await getElementBounds(page, "#mobileSheetShell")).top / 678 - 0.518),
    )
    .toBeLessThanOrEqual(0.005);
}

test("folded detail drag and back preserve native rail geometry", async ({
  page,
}, info) => {
  const fixture = await openFoldedRailFixture(page);
  const { shell, controls, assertAboveSheet } = fixture;
  await expect(shell).toHaveAttribute("data-snap", "peek");
  await assertAboveSheet();
  await moveFoldedListToMid(page, fixture);
  await page.locator('[data-id="1"]').dispatchEvent("click");
  await expect(shell).toHaveAttribute("data-mode", "detail");
  await expect(shell).toHaveAttribute("data-snap", "mid");
  await assertAboveSheet();
  if (info.project.name === "chromium") {
    await page.screenshot({
      path: info.outputPath("duo-folded-rail.png"),
      animations: "disabled",
    });
  }
  // During a drag toward full, the paired controls must not overlap the
  // folded OS status area in the upper rail even before the full snap.
  const detailGrabber = await page.locator("#detailGrabber").boundingBox();
  if (!detailGrabber) throw new Error("Detail grabber unavailable");
  const gx = detailGrabber.x + detailGrabber.width / 2;
  const gy = detailGrabber.y + detailGrabber.height / 2;
  await page.mouse.move(gx, gy);
  await page.mouse.down();
  // The shared stock theme sets actual 44px toolbar items. Cross the actual
  // top edge of the reserved folded status rail before releasing the drag;
  // a fixed displacement would depend on control geometry. Use observed geometry, and retain
  // the exact independent upper-quarter rail and 14px sheet-gap contract.
  const railTop = Math.round(678 * 0.26);
  const initialGroup = await getElementBounds(page, ".mobileMapControlGroup");
  const initialSheet = await getElementBounds(page, "#mobileSheetShell");
  const partialDrag = Math.ceil(
    initialSheet.top - (railTop + initialGroup.height + 14) + 8,
  );
  expect(partialDrag).toBeGreaterThan(0);
  expect(partialDrag).toBeLessThan(280);
  await page.mouse.move(gx, gy - partialDrag, { steps: 12 });
  await expect(shell).toHaveAttribute("data-snap", "mid");
  await expect
    .poll(async () => {
      const sheet = await getElementBounds(page, "#mobileSheetShell");
      return sheet.top - initialGroup.height - 14;
    })
    .toBeLessThan(railTop);
  await expect(controls).toBeHidden();
  await page.mouse.move(gx, gy - 280, { steps: 12 });
  await page.mouse.up();
  await expect(shell).toHaveAttribute("data-snap", "full");
  await expect(controls).toBeHidden();
  await expect
    .poll(async () => (await getElementBounds(page, "#mobileSheetShell")).right)
    .toBeGreaterThanOrEqual(460);
  await page.locator("#detailCloseBtn").click();
  await expect(shell).toHaveAttribute("data-snap", "mid");
  await assertAboveSheet();
});

test("folded detail back then live unfold and refold retain native rail geometry", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "chromium",
    "WebKit mobile emulation retains its initial CSS viewport; the fresh unfolded context tests both engines.",
  );
  const fixture = await openFoldedRailFixture(page);
  const { shell, assertAboveSheet } = fixture;
  await moveFoldedListToMid(page, fixture);
  await page.locator('[data-id="1"]').dispatchEvent("click");
  await expect(shell).toHaveAttribute("data-mode", "detail");
  await expect(shell).toHaveAttribute("data-snap", "mid");
  await page.locator("#detailCloseBtn").click();
  await expect(shell).toHaveAttribute("data-mode", "list");
  await expect(shell).toHaveAttribute("data-snap", "mid");
  await assertAboveSheet();
  await page.setViewportSize({ width: 951, height: 669 });
  await assertUnfoldedRailGeometry(page, "mid");
  await page.setViewportSize({ width: 461, height: 678 });
  await expect.poll(() => page.evaluate(() => globalThis.innerWidth)).toBe(461);
  await assertAboveSheet();
});

async function assertUnfoldedRailGeometry(page, expectedSnap = "peek") {
  await expect(page.locator("body")).not.toHaveClass(/folded-rail-mode/);
  await expect.poll(() => page.evaluate(() => globalThis.innerWidth)).toBe(951);
  await expect(page.locator("#mobileSheetShell")).toHaveAttribute(
    "data-snap",
    expectedSnap,
  );
  await expect(page.locator("#mobileMapControls")).toBeVisible();
  await expect
    .poll(async () => {
      const sheet = await getElementBounds(page, "#mobileSheetShell");
      const map = await getElementBounds(page, "#mobileMapControls");
      return Math.abs(sheet.top - map.bottom - 10);
    })
    .toBeLessThanOrEqual(1);
  expect(
    (await getElementBounds(page, "#mobileSheetShell")).right,
  ).toBeGreaterThanOrEqual(942);
  expect((await getElementBounds(page, "#listPanel")).right).toBeLessThanOrEqual(867);
  expect((await getElementBounds(page, "#mobileMapControls")).right).toBeLessThanOrEqual(
    857,
  );
  const group = await getElementBounds(page, ".mobileMapControlGroup");
  const check = await getElementBounds(page, ".mapCheckInToolbar");
  const account = await getElementBounds(page, "#accountOpenBtn");
  expect(group.width).toBe(44);
  expect(group.height).toBe(92);
  expect(Math.abs(group.right - account.right)).toBeLessThanOrEqual(1);
  expect(Math.abs(check.right - account.right)).toBeLessThanOrEqual(1);
}

test.describe("fresh unfolded Home Screen context", () => {
  test.use({
    viewport: { width: 951, height: 669 },
    screen: { width: 951, height: 669 },
  });
  test("fresh wide standalone touch window retains the unfolded sheet and safe rail", async ({
    page,
  }, info) => {
    await gotoMobileApp(page, "/", { standaloneApp: true });
    await page.addStyleTag({ content: "body { --mobile-sheet-safe-right: 84px; }" });
    await assertUnfoldedRailGeometry(page);
    if (info.project.name === "chromium") {
      await page.screenshot({
        path: info.outputPath("duo-unfolded-rail.png"),
        animations: "disabled",
      });
    }
  });
});

test("regular phone map controls follow the sheet without changing its side inset", async ({
  page,
}, info) => {
  await gotoMobileApp(page);
  await expect(page.locator("body")).not.toHaveClass(/folded-rail-mode/);
  await expect(page.locator("#brandHomeLink")).toBeVisible();
  await expect(page.locator("#mobileMapControls")).toBeVisible();
  const sheet = await getElementBounds(page, "#mobileSheetShell");
  const controls = await getElementBounds(page, "#mobileMapControls");
  expect(Math.abs(sheet.top - controls.bottom - 10)).toBeLessThanOrEqual(1);
  expect(sheet.left).toBe(8);
  expect(sheet.right).toBe(404);
  await expect.poll(() => page.evaluate(() => globalThis.innerWidth)).toBe(412);
  if (info.project.name === "chromium") {
    await page.setViewportSize({ width: 951, height: 669 });
    await assertWideBrowserDesktopGeometry(page);
  }
});

for (const width of [320, 375, 390, 412]) {
  test.describe(`aligned mobile map column at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 }, hasTouch: true, isMobile: true });
    test("map pill, separate circle and Account share a safe center column", async ({
      page,
    }) => {
      await gotoMobileApp(page);
      await expect(page.locator("body")).not.toHaveClass(/folded-rail-mode/);
      const group = page.locator(".mobileMapControlGroup");
      const account = page.locator("#accountOpenBtn");
      const check = page.locator("#mapCheckInBtn");
      await expect(group).toHaveCSS("width", "44px");
      await expect(group).toHaveCSS("height", "92px");
      await expect(group).toHaveCSS("padding", "0px");
      await expect(group).toHaveCSS("gap", "4px");
      for (const id of [
        "#mobileMapStyleBtn",
        "#mobileUserLocationBtn",
        "#mapCheckInBtn",
        "#accountOpenBtn",
      ]) {
        const target = page.locator(id);
        await expect(target).toHaveCSS("width", "44px");
        await expect(target).toHaveCSS("height", "44px");
        expect(
          await target.evaluate((node) => {
            const r = node.getBoundingClientRect();
            return node.contains(
              globalThis.document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
            );
          }),
        ).toBe(true);
      }
      const align = async () => {
        const g = await group.boundingBox(),
          a = await account.boundingBox(),
          c = await check.boundingBox();
        return Math.max(Math.abs(g.x - a.x), Math.abs(c.x - a.x));
      };
      await expect.poll(align).toBeLessThanOrEqual(0.1);
      const mapStyle = page.locator("#mobileMapStyleBtn");
      await mapStyle.tap();
      await expect(
        mapStyle.locator("svg[data-phosphor-icon=globe-hemisphere-west]"),
      ).toHaveAttribute("data-phosphor-weight", "fill");
      await mapStyle.tap();
      await expect(
        mapStyle.locator("svg[data-phosphor-icon=map-trifold]"),
      ).toHaveAttribute("data-phosphor-weight", "fill");
      const location = page.locator("#mobileUserLocationBtn");
      await expect(location.locator('svg g[transform="rotate(90 128 128)"]')).toHaveCount(
        1,
      );
      await mapStyle.focus();
      await page.keyboard.press("ArrowDown");
      await expect(location).toBeFocused();
      await expect.poll(align).toBeLessThanOrEqual(0.1);
    });
  });
}

async function assertWideBrowserDesktopGeometry(page) {
  await expect.poll(() => page.evaluate(() => globalThis.innerWidth)).toBe(951);
  await expect(page.locator("#mobileSheetShell")).not.toHaveAttribute(
    "data-snap",
    "peek",
  );
  await expect(page.locator("#mobileMapControls")).toBeVisible();
  expect((await getElementBounds(page, "#mobileMapControls")).top).toBeLessThanOrEqual(
    11,
  );
  await expect(page.locator(".mobileMapControlGroup")).toHaveCSS("padding-top", "3px");
}

test.describe("fresh wide ordinary browser context", () => {
  test.use({
    viewport: { width: 951, height: 669 },
    screen: { width: 951, height: 669 },
  });
  test("fresh wide touch browser keeps desktop-style map chrome outside standalone", async ({
    page,
  }) => {
    await gotoApp(page);
    await assertWideBrowserDesktopGeometry(page);
  });
});

test.describe("floating sheet material", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  test("floating sheet transmits the map while retaining readable text and strong expanded backing", async ({
    page,
  }, info) => {
    test.setTimeout(120000);
    await page.addInitScript(() =>
      globalThis.localStorage.setItem("renfo.showStatusIndicators", "true"),
    );
    await stubMobileApp(page);
    // Future fictional start dates ensure the actual secondary days label is rendered.
    await page.route("**/api/festivals", (route) =>
      route.fulfill({
        json: festivalsPayload.map((f) => ({
          ...f,
          dateBegin: "2098-06-06",
          dateEnd: "2098-06-07",
        })),
      }),
    );
    await page.goto("/");
    const shell = page.locator("#mobileSheetShell");
    await expect(shell).toHaveAttribute("data-snap", "peek");
    await expect(shell).toHaveAttribute("data-lock", "none");
    const appearance = async () =>
      shell.evaluate((node) => {
        const style = globalThis.getComputedStyle(node, "::before"),
          host = globalThis.getComputedStyle(node),
          c = globalThis.document.createElement("canvas");
        c.width = c.height = 1;
        const ctx = c.getContext("2d");
        ctx.fillStyle = style.backgroundColor;
        ctx.fillRect(0, 0, 1, 1);
        return {
          alpha: ctx.getImageData(0, 0, 1, 1).data[3] / 255,
          filter: style.backdropFilter || style.webkitBackdropFilter,
          hostFilter: host.backdropFilter || host.webkitBackdropFilter,
          hit: style.pointerEvents,
        };
      });
    const map = page.locator("#map");
    const paint = async (color) => {
      await map.evaluate((node, value) => {
        node.style.backgroundColor = value;
      }, color);
      await page.waitForTimeout(120);
      const frame = await page.screenshot({ animations: "disabled" });
      const samples = await shell.evaluate(async (node, encoded) => {
        const r = node.getBoundingClientRect(),
          im = new globalThis.Image();
        im.src = "data:image/png;base64," + encoded;
        await im.decode();
        const c = globalThis.document.createElement("canvas");
        c.width = im.width;
        c.height = im.height;
        const ctx = c.getContext("2d");
        ctx.drawImage(im, 0, 0);
        const scale = im.width / globalThis.innerWidth;
        const points = [0.28, 0.72].map((x) =>
          Array.from(
            ctx.getImageData(
              Math.round((r.x + r.width * x) * scale),
              Math.round((r.y + 7) * scale),
              1,
              1,
            ).data,
          ).slice(0, 3),
        );
        const sample = (selector, x, y) => {
          const box = globalThis.document.querySelector(selector).getBoundingClientRect();
          return Array.from(
            ctx.getImageData(
              Math.round((box.x + box.width * x) * scale),
              Math.round((box.y + box.height * y) * scale),
              1,
              1,
            ).data,
          ).slice(0, 3);
        };
        return {
          rgb: points[0].map((x, i) => (x + points[1][i]) / 2),
          search: sample("[data-lg-field=search]", 0.78, 0.5),
          account: sample("#accountOpenBtn", 0.18, 0.5),
        };
      }, frame.toString("base64"));
      return { ...samples, frame };
    };
    // A settled sample requires consecutive real screenshots of the same
    // map color to agree. WebKit's compositor may commit backdrop/filter
    // changes separately from a computed CSS value or animation frame.
    const settledPaint = async (color) => {
      const channels = (sample) => [...sample.rgb, ...sample.search, ...sample.account];
      let previous = await paint(color);
      let settled = previous;
      await expect
        .poll(
          async () => {
            settled = await paint(color);
            const before = channels(previous),
              after = channels(settled);
            previous = settled;
            return Math.max(...after.map((value, i) => Math.abs(value - before[i])));
          },
          {
            timeout: 6000,
            message: "Actual map hue paint settles across consecutive screenshots",
          },
        )
        .toBeLessThanOrEqual(1);
      return settled;
    };
    const readNestedPaint = () =>
      shell.evaluate((node) => {
        const search = node.querySelector("[data-lg-field=search]"),
          account = node.querySelector("#accountOpenBtn").closest("[data-lg-toolbar]"),
          mapSurface = globalThis.document.querySelector(".mobileMapControlGroup");
        const c = globalThis.document.createElement("canvas");
        c.width = c.height = 1;
        const ctx = c.getContext("2d");
        const parse = (value) => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = value;
          ctx.fillRect(0, 0, 1, 1);
          return Array.from(ctx.getImageData(0, 0, 1, 1).data);
        };
        return [search, account, mapSurface].map((control) => {
          const style = globalThis.getComputedStyle(control);
          return {
            fill: parse(style.backgroundColor),
            ink: parse(style.color),
            filter: style.backdropFilter || style.webkitBackdropFilter,
            size: [control.offsetWidth, control.offsetHeight],
          };
        });
      });
    const contrastRatio = (fg, bg) => {
      const luminance = (rgb) =>
        rgb.slice(0, 3).reduce((sum, value, i) => {
          const x = value / 255;
          return (
            sum +
            [0.2126, 0.7152, 0.0722][i] *
              (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)
          );
        }, 0);
      const f = luminance(fg),
        b = luminance(bg);
      return (Math.max(f, b) + 0.05) / (Math.min(f, b) + 0.05);
    };
    const assertNativeControlContrast = async (sample) => {
      const [search, account] = await readNestedPaint();
      expect(contrastRatio(search.ink, sample.search)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(account.ink, sample.account)).toBeGreaterThanOrEqual(4.5);
    };
    // Some compositor paths show the raw white map behind the fill despite
    // a computed brightness filter (observed WebKit). Exercise that exact
    // worst-case luminance as well as each browser's normal painted path.
    const assertUndimmedWhite = async (selectors, label) => {
      await shell.evaluate((node) =>
        node.style.setProperty("--mobile-sheet-backdrop", "blur(18px) saturate(1.2)"),
      );
      try {
        await paint("#ffffff");
        for (const [selector, role] of selectors)
          await assertRenderedStockText(page, selector, info, label + "-" + role);
      } finally {
        await shell.evaluate((node) =>
          node.style.removeProperty("--mobile-sheet-backdrop"),
        );
      }
    };
    for (const theme of ["dark", "light"]) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await expect(page.locator("html")).toHaveAttribute("data-effective-theme", theme);
      const material = await appearance();
      expect(material.alpha).toBeGreaterThan(0.68);
      expect(material.alpha).toBeLessThan(theme === "dark" ? 0.69 : 0.73);
      expect(material.filter).toContain("blur(18px)");
      expect(material.hostFilter).toBe("none");
      expect(material.hit).toBe("none");
      const normalFaces = await readNestedPaint();
      // One inherited catalog-context fill in both appearances; the map
      // control retains the exact approved shared fill, tint and filter.
      const contextAlpha = theme === "dark" ? 0.504 : 0.44;
      const sharedAlpha = theme === "dark" ? 0.63 : 0.55;
      expect(normalFaces[0].fill).toEqual(normalFaces[1].fill);
      expect(normalFaces[0].fill.slice(0, 3)).toEqual(normalFaces[2].fill.slice(0, 3));
      expect(normalFaces[0].fill[3] / 255).toBeCloseTo(contextAlpha, 2);
      expect(normalFaces[2].fill[3] / 255).toBeCloseTo(sharedAlpha, 2);
      expect(normalFaces[0].filter).toEqual(normalFaces[2].filter);
      expect(normalFaces[1].filter).toEqual(normalFaces[2].filter);
      const black = await paint("#000000"),
        white = await paint("#ffffff");
      await assertNativeControlContrast(black);
      await assertNativeControlContrast(white);
      const delta = white.rgb[0] - black.rgb[0];
      console.log(
        "FLOATING_SHEET_TRANSMISSION",
        theme,
        material,
        black.rgb,
        white.rgb,
        delta,
      );
      // Real same-frame browser paint, not only computed alpha.
      expect(delta).toBeGreaterThan(theme === "dark" ? 70 : 60);
      // Actual nested Live Glass faces must remain responsive after the sheet
      // gets its filter. A filtered parent previously made them flat gray.
      for (const key of ["search", "account"]) {
        const response = Math.max(
          ...white[key].map((v, i) => Math.abs(v - black[key][i])),
        );
        console.log(
          "FLOATING_NESTED_TRANSMISSION",
          theme,
          key,
          black[key],
          white[key],
          response,
        );
        expect(response, key + " map response").toBeGreaterThan(10);
      }
      for (const color of ["#ffffff", "#000000", "#005b5e", "#243878"]) {
        await paint(color);
        await assertRenderedStockText(
          page,
          "#brandTitle h1",
          info,
          "sheet-peek-" + theme + "-" + color,
        );
      }
      // Prove normal nested Live Glass first; the separate undimmed-white
      // stress changes the sheet filter intentionally and must not perturb
      // the actual unmodified material under this chroma comparison.
      const proof = await settledPaint("#005b5e");
      const blue = await settledPaint("#243878");
      for (const key of ["search", "account"]) {
        const response = Math.max(
          ...blue[key].map((v, i) => Math.abs(v - proof[key][i])),
        );
        console.log(
          "FLOATING_NESTED_CHROMA",
          theme,
          key,
          proof[key],
          blue[key],
          response,
        );
        expect(response, key + " distinct map hues").toBeGreaterThan(5);
      }
      await info.attach("sheet-peek-real-" + theme, {
        body: proof.frame,
        contentType: "image/png",
      });
      {
        // Independently exercise the raw-blend compositor path seen in
        // hosted WebKit. Keep the exact original hue pair and >5 threshold.
        // This is a fixture-only filter stress, never production CSS;
        // normal material evidence has already been collected above.
        await shell.evaluate((node) => {
          node.style.setProperty("--mobile-sheet-backdrop", "blur(18px)");
          node.style.setProperty("--gk-live-tone-ramp", "blur(10px)");
        });
        try {
          const rawTeal = await settledPaint("#005b5e");
          const rawBlue = await settledPaint("#243878");
          for (const key of ["search", "account"]) {
            const response = Math.max(
              ...rawBlue[key].map((v, i) => Math.abs(v - rawTeal[key][i])),
            );
            console.log(
              "FLOATING_NESTED_RAW_CHROMA",
              theme,
              key,
              rawTeal[key],
              rawBlue[key],
              response,
            );
            expect(response, key + " raw-blend distinct map hues").toBeGreaterThan(5);
          }
          const rawBlack = await settledPaint("#000000");
          const rawWhite = await settledPaint("#ffffff");
          await assertNativeControlContrast(rawBlack);
          await assertNativeControlContrast(rawWhite);
        } finally {
          await shell.evaluate((node) => {
            node.style.removeProperty("--mobile-sheet-backdrop");
            node.style.removeProperty("--gk-live-tone-ramp");
          });
        }
        if (theme === "dark")
          await assertUndimmedWhite(
            [["#brandTitle h1", "title"]],
            "sheet-peek-dark-undimmed-white",
          );
        const restored = await settledPaint("#243878");
        for (const key of ["rgb", "search", "account"]) {
          expect(
            Math.max(...restored[key].map((v, i) => Math.abs(v - blue[key][i]))),
            key + " real material restored after undimmed stress",
          ).toBeLessThanOrEqual(1);
        }
        // Even while still floating and unlocked, OS high contrast bypasses
        // the contextual translucency. Restore normal preference immediately.
        await page.emulateMedia({ colorScheme: theme, contrast: "more" });
        await expect.poll(async () => (await appearance()).alpha).toBe(1);
        // The currently pinned shared kit can retain its translucent
        // token in high contrast, but the floating SHEET is opaque. The
        // contextual compensation must be completely bypassed; actual face
        // pixels must not transmit the map through that opaque backing.
        const sharedFill = await shell.evaluate((node) => {
          const c = globalThis.document.createElement("canvas");
          c.width = c.height = 1;
          const ctx = c.getContext("2d");
          ctx.fillStyle = globalThis
            .getComputedStyle(node)
            .getPropertyValue("--gk-live-fill");
          ctx.fillRect(0, 0, 1, 1);
          return Array.from(ctx.getImageData(0, 0, 1, 1).data);
        });
        await expect
          .poll(async () => (await readNestedPaint()).slice(0, 2).map((v) => v.fill))
          .toEqual([sharedFill, sharedFill]);
        const highBlack = await settledPaint("#000000");
        const highWhite = await settledPaint("#ffffff");
        for (const key of ["rgb", "search", "account"])
          expect(
            Math.max(...highWhite[key].map((v, i) => Math.abs(v - highBlack[key][i]))),
            key + " actual high-contrast opaque backing",
          ).toBeLessThanOrEqual(1);
        await assertNativeControlContrast(highWhite);
        await page.emulateMedia({ colorScheme: theme, contrast: "no-preference" });
        await expect
          .poll(async () => (await readNestedPaint())[0].fill[3] / 255)
          .toBeCloseTo(contextAlpha, 2);
      }
    }
    // Actual slow gesture to mid; the final small move prevents a fling.
    const initial = await readSheetOffset(shell);
    const midTarget = Math.round(844 * 0.54);
    const delta = midTarget - initial;
    await measureListDrag(
      page,
      [
        Math.round(delta * 0.25),
        Math.round(delta * 0.5),
        Math.round(delta * 0.75),
        delta,
        delta - 1,
      ],
      150,
    );
    await expect(shell).toHaveAttribute("data-snap", "mid");
    await expect(page.locator("#list .rowTitle").first()).toBeVisible();
    const firstRow = page.locator("#list .rowTitle").first();
    const firstId = await firstRow.evaluate((node) =>
      node.closest("[data-id]").getAttribute("data-id"),
    );
    for (const theme of ["dark", "light"]) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await expect(page.locator("html")).toHaveAttribute("data-effective-theme", theme);
      for (const color of ["#ffffff", "#000000"]) {
        await paint(color);
        await assertRenderedStockText(
          page,
          `[data-id="${firstId}"] .rowTitle`,
          info,
          "sheet-mid-title-" + theme + "-" + color,
        );
        await assertRenderedStockText(
          page,
          `[data-id="${firstId}"] .rowDaysUntilLabel`,
          info,
          "sheet-mid-secondary-" + theme + "-" + color,
        );
      }
      if (theme === "dark")
        await assertUndimmedWhite(
          [
            [`[data-id="${firstId}"] .rowTitle`, "title"],
            [`[data-id="${firstId}"] .rowDaysUntilLabel`, "secondary"],
          ],
          "sheet-mid-dark-undimmed-white",
        );
      const material = await appearance();
      expect(material.alpha).toBeLessThan(theme === "dark" ? 0.69 : 0.73);
    }
    // Actual search focus locks/expands the sheet. Expanded material retains
    // the former stronger backing; reduced transparency requests solid paint.
    await page.getByRole("searchbox", { name: "Search festivals" }).tap();
    await expect(shell).not.toHaveAttribute("data-lock", "none");
    expect((await appearance()).alpha).toBeGreaterThan(0.82);
    await page.emulateMedia({ colorScheme: "dark", contrast: "more" });
    await expect.poll(async () => (await appearance()).alpha).toBe(1);
    expect((await appearance()).filter).toBe("none");
  });
});

test("keeps the same floating width at peek and mid before expanding at full", async ({
  page,
}) => {
  await gotoMobileApp(page);

  const shell = page.locator("#mobileSheetShell");
  await expect(shell).toHaveAttribute("data-snap", "peek");
  await expect(shell).toHaveAttribute("data-lock", "none");
  // The layout class and measured snap may settle on separate frames; preserve
  // the exact rounded peek geometry expectation after its existing transition.
  await expect
    .poll(async () => {
      const metrics = await getShellStyleMetrics(page);
      return Math.min(metrics.borderBottomLeftRadius, metrics.borderBottomRightRadius);
    })
    .toBeGreaterThanOrEqual(33);
  const floatingMetrics = await getShellStyleMetrics(page);
  expect(floatingMetrics.left).toBeGreaterThan(0);
  expect(floatingMetrics.right).toBeGreaterThan(0);
  expect(floatingMetrics.bottom).toBeGreaterThan(4);
  expect(floatingMetrics.renderedBottomGap).toBeGreaterThan(4);
  expect(floatingMetrics.borderBottomLeftRadius).toBeGreaterThanOrEqual(33);
  expect(floatingMetrics.borderBottomRightRadius).toBeGreaterThanOrEqual(33);

  await page.locator('[data-id="1"]').dispatchEvent("click");
  await expect(shell).toHaveAttribute("data-mode", "detail");
  await expect(shell).toHaveAttribute("data-snap", "mid");
  await expect
    .poll(async () => {
      const metrics = await getShellStyleMetrics(page);
      return Math.max(
        ...[
          "left",
          "right",
          "bottom",
          "renderedBottomGap",
          "borderBottomLeftRadius",
          "borderBottomRightRadius",
        ].map((key) => Math.abs(metrics[key] - floatingMetrics[key])),
      );
    })
    .toBeLessThanOrEqual(1);
  const midMetrics = await getShellStyleMetrics(page);
  expect(Math.abs(midMetrics.left - floatingMetrics.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(midMetrics.right - floatingMetrics.right)).toBeLessThanOrEqual(1);
  expect(Math.abs(midMetrics.bottom - floatingMetrics.bottom)).toBeLessThanOrEqual(1);
  expect(
    Math.abs(midMetrics.renderedBottomGap - floatingMetrics.renderedBottomGap),
  ).toBeLessThanOrEqual(1);
  expect(
    Math.abs(midMetrics.borderBottomLeftRadius - floatingMetrics.borderBottomLeftRadius),
  ).toBeLessThanOrEqual(1);
  expect(
    Math.abs(
      midMetrics.borderBottomRightRadius - floatingMetrics.borderBottomRightRadius,
    ),
  ).toBeLessThanOrEqual(1);

  await dragDetailSheet(page, -280);
  await expect(shell).toHaveAttribute("data-snap", "full");
  await expect
    .poll(async () => {
      const metrics = await getShellStyleMetrics(page);
      return Math.max(
        metrics.left,
        metrics.right,
        metrics.bottom,
        metrics.renderedBottomGap,
      );
    })
    .toBeLessThanOrEqual(1);
  const expandedMetrics = await getShellStyleMetrics(page);
  expect(expandedMetrics.left).toBeLessThanOrEqual(1);
  expect(expandedMetrics.right).toBeLessThanOrEqual(1);
  expect(expandedMetrics.bottom).toBeLessThanOrEqual(1);
  expect(expandedMetrics.renderedBottomGap).toBeLessThanOrEqual(1);
  expect(expandedMetrics.borderBottomLeftRadius).toBeLessThan(
    floatingMetrics.borderBottomLeftRadius,
  );
  expect(expandedMetrics.borderBottomRightRadius).toBeLessThan(
    floatingMetrics.borderBottomRightRadius,
  );

  await page.locator("#detailCloseBtn").click();
  await expect(shell).toHaveAttribute("data-mode", "list");
  await expect(shell).toHaveAttribute("data-snap", "peek");
});

test("allows the mobile options menu to escape the sheet at peek", async ({ page }) => {
  await gotoMobileApp(page);

  const optionsMenu = page.locator("[data-renfo-menu=optionsMenu]:not([inert])");

  await page.locator("[data-renfo-control=optionsBtn]").click();
  await expect(optionsMenu).toBeVisible();
  await expect(optionsMenu).toHaveAttribute("data-lg-menu-popup", "");
  expect(
    await optionsMenu.evaluate((node) => node.closest("#mobileSheetShell") === null),
  ).toBe(true);
  await expect(page.locator("#mobileSheetShell")).not.toHaveClass(/has-floating-menu/);

  const [shellBounds, menuBounds] = await Promise.all([
    getVerticalBounds(page, "#mobileSheetShell"),
    getVerticalBounds(page, "[data-renfo-menu=optionsMenu]:not([inert])"),
  ]);

  expect(menuBounds.height).toBeGreaterThan(0);
  expect(menuBounds.top).toBeLessThan(shellBounds.top);
  expect(menuBounds.bottom).toBeGreaterThan(shellBounds.top);
});

test("hides native map compass and zoom controls on mobile", async ({ page }) => {
  await gotoMobileApp(page);

  await expect
    .poll(async () =>
      page.evaluate(() => {
        const map = globalThis.__mockMapInstances?.[0];
        return {
          showsCompass: map?.showsCompass ?? null,
          showsZoomControl: map?.showsZoomControl ?? null,
        };
      }),
    )
    .toEqual({
      showsCompass: false,
      showsZoomControl: false,
    });
});

test("locks full while search is focused and restores the prior snap on blur", async ({
  page,
}) => {
  await gotoMobileApp(page);

  const shell = page.locator("#mobileSheetShell");
  const search = page.locator("#search");

  await expect(shell).toHaveAttribute("data-snap", "peek");
  await search.focus();
  await expect(shell).toHaveAttribute("data-lock", "search");
  await expect(shell).toHaveAttribute("data-snap", "full");

  await search.blur();
  await expect(shell).toHaveAttribute("data-lock", "none");
  await expect(shell).toHaveAttribute("data-snap", "peek");
});

test("opens settings as a full-height mobile sheet", async ({ page }) => {
  await gotoMobileApp(page);

  await page.locator("#accountOpenBtn").click();
  await expect(page.locator("#authDialog")).toBeVisible();
  await expect(page.locator("#settingsRootView")).toBeVisible();

  const dialogBounds = await getElementBounds(page, "#authDialog");
  const viewport = page.viewportSize();
  if (!viewport) {
    throw new Error("Viewport size is unavailable.");
  }

  expect(dialogBounds.top).toBeLessThanOrEqual(2);
  expect(dialogBounds.left).toBeLessThanOrEqual(2);
  expect(dialogBounds.bottom).toBeGreaterThanOrEqual(viewport.height - 2);
  expect(dialogBounds.right).toBeGreaterThanOrEqual(viewport.width - 2);
  expect(dialogBounds.height).toBeGreaterThan(viewport.height * 0.85);
});

test("loads the public season schedule inside festival details and clears it on close", async ({
  page,
}) => {
  await page.route("**/api/v1/festivals/1/seasons?*", (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: "season-one",
            label: "2026 Summer",
            start_date: "2026-06-06",
            end_date: "2026-06-07",
            event_status: "scheduled",
            schedule_completeness: "unknown",
            timezone: null,
            needs_review: true,
          },
        ],
        nextOffset: null,
      },
    }),
  );
  await page.route("**/api/v1/seasons/season-one/dates?*", (route) =>
    route.fulfill({ json: { items: [], nextOffset: null } }),
  );
  await gotoMobileApp(page);
  await page.locator('[data-id="1"]').dispatchEvent("click");
  await expect(page.locator("#detailScheduleCard")).toBeHidden();
  await page.locator("#detailCloseBtn").click();
  await expect(page.locator("#detailScheduleCard")).toBeHidden();
  await expect(page.locator("#detailScheduleCard")).toBeEmpty();
});

test("opens detail mode in the shared shell without forcing modal semantics", async ({
  page,
}) => {
  await gotoMobileApp(page);

  const shell = page.locator("#mobileSheetShell");
  await dragListSheetToFull(page);
  await expect(shell).toHaveAttribute("data-snap", "full");
  await page.locator('[data-id="1"]').dispatchEvent("click");

  await expect(shell).toHaveAttribute("data-mode", "detail");
  await expect(shell).toHaveAttribute("data-snap", "full");
  await expect(page.locator("#detailPanel")).toBeVisible();
  await expect(page.locator("#listPanel")).toBeHidden();
  await expect(page.locator("#map")).not.toHaveAttribute("inert", "");
  await expect(page.locator("#detailPanel")).not.toHaveAttribute("role", "dialog");
  await expect(page.locator("#detailTitle")).toHaveText("Mock Festival One");

  await page.locator("#detailCloseBtn").click();

  await expect(shell).toHaveAttribute("data-mode", "list");
  await expect(page.locator("#detailPanel")).toBeHidden();
  await expect(page.locator("#listPanel")).toBeVisible();
  await expect(page.locator("#map")).not.toHaveAttribute("inert", "");
});

test("opens a shared festival route on load and clears it when dismissed", async ({
  page,
}) => {
  await gotoMobileApp(page, "/f/wi-mock-festival-one", {
    expectedMode: "detail",
  });

  const shell = page.locator("#mobileSheetShell");
  await expect(shell).toHaveAttribute("data-mode", "detail");
  await expect(page.locator("#detailTitle")).toHaveText("Mock Festival One");
  await expect(page).toHaveURL(/\/f\/wi-mock-festival-one$/);

  await page.locator("#detailCloseBtn").click();

  await expect(shell).toHaveAttribute("data-mode", "list");
  await expect(page.locator("#detailPanel")).toBeHidden();
  await expect(page).toHaveURL(/\/$/);
});

test("canonicalizes legacy query festival links to the slug path", async ({ page }) => {
  await gotoMobileApp(page, "/?festival=wi-mock-festival-one", {
    expectedMode: "detail",
  });

  await expect(page.locator("#detailTitle")).toHaveText("Mock Festival One");
  await expect(page).toHaveURL(/\/f\/wi-mock-festival-one$/);
});

test("renders static detail rows as non-interactive content", async ({ page }) => {
  await gotoMobileApp(page);
  await page.locator('[data-id="1"]').click();

  const detailInfoRows = page.locator("#detailInfoCard .detailInfoRow");
  const weatherRows = page.locator("#detailWeatherRows .detailWeatherRow");
  await expect(detailInfoRows).toHaveCount(2);
  await expect(detailInfoRows.first()).toBeVisible();
  await expect(weatherRows).toHaveCount(1);
  await expect(weatherRows.first()).toBeVisible();

  await page.mouse.move(1, 1);
  const beforeHover = await getRowStyles(page, "#detailInfoCard .detailInfoRow");
  expect(beforeHover).toEqual([
    { backgroundColor: "rgba(0, 0, 0, 0)", cursor: "default" },
    { backgroundColor: "rgba(0, 0, 0, 0)", cursor: "default" },
  ]);

  await detailInfoRows.first().hover();
  const afterHover = await getRowStyles(page, "#detailInfoCard .detailInfoRow");
  expect(afterHover).toEqual(beforeHover);

  const weatherBeforeHover = await getRowStyles(
    page,
    "#detailWeatherRows .detailWeatherRow",
  );
  expect(weatherBeforeHover).toEqual([
    { backgroundColor: "rgba(0, 0, 0, 0)", cursor: "default" },
  ]);

  await weatherRows.first().hover();
  const weatherAfterHover = await getRowStyles(
    page,
    "#detailWeatherRows .detailWeatherRow",
  );
  expect(weatherAfterHover).toEqual(weatherBeforeHover);
});

test("matches detail action and social button surfaces to the header controls", async ({
  page,
}, info) => {
  test.setTimeout(90000);
  await stubMobileApp(page);
  await page.route("**/api/festivals", (route) =>
    route.fulfill({
      json: [
        {
          ...festivalsPayload[0],
          phone: "+15550100123",
          email: "fixture@example.test",
          x: "mockfestivalone",
          youtube: "@mockfestivalone",
        },
        festivalsPayload[1],
      ],
    }),
  );
  await page.goto("/");
  await expect(page.locator('[data-id="1"]')).toBeVisible();
  await page.locator('[data-id="1"]').click();

  const address = page.getByRole("link", { name: "Open address in maps", exact: true });
  await expect(address).toHaveAttribute("href", /^https:\/\/maps\.apple\.com\//);
  await expect(address).toHaveAttribute("target", "_blank");
  await expect(address).toHaveAttribute("rel", "noopener noreferrer");
  await expect(address.locator("#detailAddressLine1")).toHaveText("123 Test Lane");
  const addressGlyph = address.locator(".detailAddressChevron svg");
  await expect(addressGlyph).toHaveAttribute("data-phosphor-icon", "arrow-bend-up-right");
  await expect(addressGlyph).toHaveAttribute("data-phosphor-weight", "regular");
  await expect(addressGlyph).toHaveCSS("width", "18px");
  await expect(addressGlyph).toBeVisible();
  await expect(page.locator(".detailSocialBtn")).toHaveCount(4);
  const socialMarks = [
    ["Facebook", "https://facebook.com/mockfestivalone", "facebook-logo", "fill"],
    ["Instagram", "https://instagram.com/mockfestivalone", "instagram-logo", "bold"],
    ["X", "https://x.com/mockfestivalone", "x-logo", "regular"],
    ["YouTube", "https://youtube.com/@mockfestivalone", "youtube-logo", "fill"],
  ];
  for (const [label, href, provider, weight] of socialMarks) {
    const link = page.getByRole("link", { name: label, exact: true });
    await expect(link).toHaveAttribute("href", href);
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    await expect(link).toHaveCSS("width", "44px");
    await expect(link).toHaveCSS("height", "44px");
    const svg = link.locator("svg");
    await expect(svg).toHaveAttribute("data-phosphor-icon", provider);
    await expect(svg).toHaveAttribute("data-phosphor-weight", weight);
    await expect(svg).toHaveAttribute("aria-hidden", "true");
    await expect(svg).toHaveCSS("width", "23px");
    await expect(svg).toHaveCSS("height", "23px");
    await expect(svg).toHaveCSS("stroke", "none");
  }

  await expect(page.locator("#detailCloseBtn")).toHaveAttribute(
    "data-lg-toolbar-item",
    "",
  );
  for (const selector of [
    "#detailActionDirections",
    "#detailSocials .detailSocialBtn:first-child",
  ]) {
    const control = page.locator(selector);
    await expect(control).toHaveRole("link");
    await expect
      .poll(
        () =>
          control.evaluate(
            (node) =>
              node.hasAttribute("data-lg-entered") ||
              node.hasAttribute("data-lg-fallback"),
          ),
        { timeout: 20000 },
      )
      .toBe(true);
    const paint = await getButtonStyle(page, selector);
    expect(paint.material).toBe("none");
    expect(paint.depth).toMatch(/0px 3px 9px/);
    expect(paint.sheen).toMatch(/inset.*inset/);
    expect(paint.mask).toContain("linear-gradient");
    expect(paint.backdropFilter).toContain("blur(10px)");
  }
  const actions = page.locator("#detailActions .detailAction:visible");
  const actionNames = await actions.evaluateAll((nodes) =>
    nodes.map((node) => {
      const rect = node.getBoundingClientRect();
      return {
        label: node.getAttribute("aria-label"),
        title: node.getAttribute("title"),
        href: node.getAttribute("href"),
        text: node.textContent.trim(),
        width: rect.width,
        height: rect.height,
        radius: globalThis.getComputedStyle(node).borderRadius,
      };
    }),
  );
  expect(actionNames.map((item) => item.label)).toEqual([
    "Get directions",
    "Call festival",
    "Email festival",
    "Open website",
  ]);
  // All four exact local native-style Phosphor glyphs remain visible without any icon SDK.
  await expect(actions.locator("svg[data-phosphor-weight=regular]")).toHaveCount(4);
  const actionProviders = ["navigation-arrow", "phone", "envelope", "globe"];
  for (const [index, provider] of actionProviders.entries()) {
    const glyph = actions.nth(index).locator("svg");
    await expect(glyph).toHaveAttribute("data-phosphor-icon", provider);
    await expect(glyph).toHaveCSS("width", "23px");
    await expect(glyph).toHaveCSS("height", "23px");
  }
  for (const glyph of await actions.locator("svg").all())
    await expect(glyph).toBeVisible();
  for (const action of actionNames) {
    expect(action.label).toBeTruthy();
    expect(action.title).toBe(action.label);
    expect(action.href).toBeTruthy();
    expect(action.text).toBe("");
    expect(action.width).toBe(44);
    expect(action.height).toBe(44);
    expect(action.radius).toBe("50%");
  }
  await expect(page.getByRole("link", { name: "Call festival" })).toHaveAttribute(
    "href",
    "tel:+15550100123",
  );
  await expect(page.getByRole("link", { name: "Email festival" })).toHaveAttribute(
    "href",
    "mailto:fixture@example.test",
  );
  await expect(page.getByRole("link", { name: "Open website" })).toHaveAttribute(
    "href",
    "https://example.com/festival-one",
  );
  for (const scheme of ["dark", "light"]) {
    await page.emulateMedia({ colorScheme: scheme });
    await expect(page.locator("html")).toHaveAttribute("data-effective-theme", scheme);
    await assertSharedNeutralTransmission(
      page,
      [
        "#detailActionDirections",
        "#detailActionCall",
        "#detailActionEmail",
        "#detailActionWebsite",
      ],
      "#detailActions",
      info,
      scheme,
    );
    await assertSharedNeutralTransmission(
      page,
      socialMarks.map(
        ([label]) => `#detailSocials .detailSocialBtn[aria-label="${label}"]`,
      ),
      "#detailSocials",
      info,
      scheme,
    );
    await page.locator("#detailSocials").screenshot({
      path: info.outputPath("festival-social-" + scheme + ".png"),
      animations: "disabled",
    });
    await address.screenshot({
      path: info.outputPath("festival-address-" + scheme + ".png"),
      animations: "disabled",
    });
    await page.locator("#detailActions").screenshot({
      path: info.outputPath("festival-action-circles-" + scheme + ".png"),
      animations: "disabled",
    });
  }
  // Links retain their destinations and accessible names; do not follow them.
  await expect(
    page.getByRole("link", { name: "Get directions", exact: true }),
  ).toHaveAttribute("target", "_blank");
});

for (const scenario of [
  {
    name: "slow short list drag settles at the nearest mid snap",
    deltas: Array.from({ length: 12 }, (_, i) => -35 * (i + 1)),
    intervalMs: 150,
    heldSnap: "mid",
    finalSnap: "mid",
    flings: false,
  },
  {
    name: "slow long list drag crosses the nearest full midpoint",
    deltas: Array.from({ length: 10 }, (_, i) => -65 * (i + 1)),
    intervalMs: 230,
    heldSnap: "full",
    finalSnap: "full",
    flings: false,
  },
  {
    name: "fast short list fling advances past the nearest mid snap",
    deltas: [-220, -420],
    intervalMs: 0,
    heldSnap: "mid",
    finalSnap: "full",
    flings: true,
  },
]) {
  test(scenario.name, async ({ page }) => {
    test.setTimeout(60000); // includes intentionally paced native pointer input
    await gotoMobileApp(page);
    const proof = await measureListDrag(page, scenario.deltas, scenario.intervalMs);
    expect(proof.heldOffset).toBe(proof.initialOffset + scenario.deltas.at(-1));
    expect(proof.heldSnap).toBe(scenario.heldSnap);
    if (scenario.flings) expect(proof.velocity).toBeLessThan(-0.35);
    else expect(Math.abs(proof.velocity)).toBeLessThan(0.35);
    expect(proof.finalSnap).toBe(scenario.finalSnap);
    if (scenario.finalSnap === "full") expect(proof.finalOffset).toBe(0);
    else expect(proof.finalOffset).toBeGreaterThan(proof.heldOffset);
    console.log(
      "LIST_GESTURE_PROOF",
      JSON.stringify({ scenario: scenario.name, ...proof }),
    );
  });
}

test("drags the detail sheet between full and mid, then dismisses it downward", async ({
  page,
}) => {
  await gotoMobileApp(page);

  const shell = page.locator("#mobileSheetShell");
  await dragListSheetToFull(page);
  await expect(shell).toHaveAttribute("data-snap", "full");
  await page.locator('[data-id="1"]').dispatchEvent("click");

  await expect(shell).toHaveAttribute("data-mode", "detail");
  await expect(shell).toHaveAttribute("data-snap", "full");

  await dragDetailSheet(page, 280);
  await expect(shell).toHaveAttribute("data-snap", "mid");
  await page.waitForTimeout(350);

  await dragDetailSheet(page, -280);
  await expect(shell).toHaveAttribute("data-snap", "full");
  await page.waitForTimeout(350);

  await dragDetailSheet(page, 280);
  await expect(shell).toHaveAttribute("data-snap", "mid");
  await page.waitForTimeout(350);

  await dragDetailSheet(page, 260);
  await expect(shell).toHaveAttribute("data-mode", "list");
  await expect(page.locator("#detailPanel")).toBeHidden();
  await expect(page.locator("#listPanel")).toBeVisible();
});

test("reopens detail at the shared height band instead of stale detail height", async ({
  page,
}) => {
  await gotoMobileApp(page);

  const shell = page.locator("#mobileSheetShell");
  await page.locator('[data-id="1"]').dispatchEvent("click");
  await expect(shell).toHaveAttribute("data-mode", "detail");
  await expect(shell).toHaveAttribute("data-snap", "mid");

  await dragDetailSheet(page, -280);
  await expect(shell).toHaveAttribute("data-snap", "full");
  await page.waitForTimeout(350);

  await page.locator("#detailCloseBtn").click();
  await expect(shell).toHaveAttribute("data-mode", "list");
  await expect(shell).toHaveAttribute("data-snap", "peek");

  await page.locator('[data-id="1"]').dispatchEvent("click");
  await expect(shell).toHaveAttribute("data-mode", "detail");
  await expect(shell).toHaveAttribute("data-snap", "mid");
});

test("browser back closes mobile detail before leaving the page", async ({ page }) => {
  await gotoMobileApp(page);

  const shell = page.locator("#mobileSheetShell");
  await dragListSheetToFull(page);
  await expect(shell).toHaveAttribute("data-snap", "full");
  await page.locator('[data-id="1"]').click();
  await expect(shell).toHaveAttribute("data-mode", "detail");
  await expect(page).toHaveURL(/\/f\/wi-mock-festival-one$/);

  await page.evaluate(() => {
    globalThis.history.back();
  });

  await expect(shell).toHaveAttribute("data-mode", "list");
  await expect(page.locator("#detailPanel")).toBeHidden();
  await expect(page.locator("#listPanel")).toBeVisible();
  await expect(page).toHaveURL(/\/$/);

  await page.evaluate(() => {
    globalThis.history.forward();
  });

  await expect(shell).toHaveAttribute("data-mode", "detail");
  await expect(page.locator("#detailTitle")).toHaveText("Mock Festival One");
  await expect(page).toHaveURL(/\/f\/wi-mock-festival-one$/);
});

test.describe("desktop brand home link", () => {
  test.use({
    viewport: { width: 1280, height: 900 },
    isMobile: false,
    hasTouch: false,
  });

  test("returns a shared festival route to the root view", async ({ page }) => {
    await gotoApp(page, "/f/wi-mock-festival-one");

    await expect(page.locator("#detailPanel")).toBeVisible();
    await expect(page.locator("#detailTitle")).toHaveText("Mock Festival One");
    await expect(page).toHaveURL(/\/f\/wi-mock-festival-one$/);

    await page.locator("#brandHomeLink").click();

    await expect(page.locator("#detailPanel")).toBeHidden();
    await expect(page.locator("#listPanel")).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });
});

test.describe("keyboard accessibility", () => {
  test("festival camera changes respect reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await gotoApp(page);
    await page.locator('[data-id="1"]').click();
    const animation = await page.evaluate(() => {
      const map = globalThis.__mockMapInstances[0];
      return map.lastCameraAnimation ?? map.lastShowItems?.animate;
    });
    expect(animation).toBe(false);
  });
  test("status foregrounds follow the selected theme", async ({ page }) => {
    await gotoApp(page);
    for (const theme of ["light", "dark"]) {
      const colors = await page.evaluate((theme) => {
        globalThis.document.documentElement.dataset.theme = theme;
        globalThis.document.documentElement.dataset.effectiveTheme = theme;
        return ["warning", "success", "danger", "info"].map((variant) => {
          const badge = globalThis.document.createElement("span");
          badge.className = `badge badge--${variant}`;
          badge.textContent = variant;
          globalThis.document.body.appendChild(badge);
          const color = globalThis.getComputedStyle(badge).color;
          badge.remove();
          return color;
        });
      }, theme);
      expect(colors).toEqual(
        theme === "light"
          ? [
              "rgb(117, 84, 0)",
              "rgb(33, 107, 53)",
              "rgb(180, 35, 24)",
              "rgb(8, 101, 184)",
            ]
          : [
              "rgb(244, 213, 125)",
              "rgb(140, 240, 168)",
              "rgb(255, 170, 162)",
              "rgb(154, 203, 255)",
            ],
      );
    }
  });
  test.use({ viewport: { width: 1280, height: 900 } });
  test("festival rows activate from the keyboard and search retains visible focus", async ({
    page,
  }) => {
    await gotoApp(page);
    const row = page.locator('[data-id="1"]');
    await expect(row).toHaveRole("button");
    await row.focus();
    await row.press("Enter");
    await expect(page.locator("#detailPanel")).toBeVisible();
    const search = page.locator("#search");
    await search.focus();
    await expect(search).toBeFocused();
    const field = search.locator("xpath=ancestor::*[@data-lg-field='search'][1]");
    await expect(field.locator("[data-lg-search-ring]")).toHaveCSS("opacity", "1");
  });
  test("account modes use arrow keys and descriptions have explicit names", async ({
    page,
  }, info) => {
    await gotoApp(page);
    await page.locator("#accountOpenBtn").click();
    await page.locator("#settingsProfileBtn").click();
    // Authentication form mode is deliberately a regular segmented form
    // control, not a counted status filter or a floating optical action.
    for (const scheme of ["dark", "light"]) {
      await page.emulateMedia({ colorScheme: scheme });
      await expect(page.locator("html")).toHaveAttribute("data-effective-theme", scheme);
      expect((await getButtonStyle(page, "#authModeSignInBtn")).material).toBe("none");
      await page.locator("#authModeTabs").screenshot({
        path: info.outputPath("account-mode-" + scheme + ".png"),
        animations: "disabled",
      });
    }
    await page.locator("#authModeSignInBtn").focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("#authModeSignUpBtn")).toBeFocused();
    await expect(page.locator("#authModeSignUpBtn")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.locator("#detailEditDescription")).toHaveAttribute(
      "aria-label",
      "Description",
    );
  });
});

test.describe("overlay focus and dismissal", () => {
  test("festival loading failure preserves the shell and retry recovers", async ({
    page,
  }) => {
    await stubMobileApp(page);
    let fail = true;
    await page.route("**/api/festivals", (route) =>
      fail
        ? route.fulfill({ status: 503, json: { error: "unavailable" } })
        : route.fallback(),
    );
    await page.goto("/");
    await expect(
      page.getByText("Could not load festivals. Please try again."),
    ).toBeVisible();
    await page.locator("#accountOpenBtn").click();
    await expect(page.locator("#authModal")).toBeVisible();
    await page.keyboard.press("Escape");
    fail = false;
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await expect(page.locator('[data-id="1"]')).toBeVisible();
  });
  test.use({ viewport: { width: 1280, height: 900 } });
  test("settings contains focus and restores its trigger", async ({ page }) => {
    await gotoApp(page);
    await page.locator("#accountOpenBtn").click();
    await page.locator("#settingsAboutBtn").click();
    await page.getByRole("link", { name: "Apple Weather" }).focus();
    await page.keyboard.press("Tab");
    await expect(page.locator("#settingsAboutBackBtn")).toBeFocused();
    await expect(page.locator("#mobileSheetHost")).toHaveAttribute("inert", "");
    await expect(page.locator("#appToast")).not.toHaveAttribute("inert", "");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(page.locator("#authModal")).toBeHidden();
    await expect(page.locator("#accountOpenBtn")).toBeFocused();
  });
  test("festival menu consumes Escape and restores focus", async ({ page }) => {
    await gotoApp(page);
    await page.locator('[data-id="1"]').click();
    await page.locator("[data-renfo-control=detailMoreBtn]").press("ArrowDown");
    await expect(page.locator("[data-renfo-control=detailMoreBtn]")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    const actions = page.getByRole("menu", { name: "Festival actions" });
    await expectPureActionMenu(actions, 256);
    await page.keyboard.press("s");
    await expect(actions.getByRole("menuitem", { name: "Share festival" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(
      page.locator("[data-renfo-menu=detailOptionsMenu]:not([inert])"),
    ).toBeHidden();
    await expect(page.locator("[data-renfo-control=detailMoreBtn]")).toBeFocused();
    await expect(page.locator("#detailPanel")).toBeVisible();
  });
});

test("festival action menu fits its commands at narrow true-touch width", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await gotoMobileApp(page);
  await page.locator('[data-id="1"]').tap();
  const trigger = page.getByRole("button", { name: "Open festival actions" });
  await expect(trigger).toHaveCSS("height", "44px");
  await expect(trigger.locator("[data-renfo-glyph=menuTrigger]")).toHaveCSS(
    "width",
    "28px",
  );
  await trigger.tap();
  const menu = page.getByRole("menu", { name: "Festival actions" });
  await expectPureActionMenu(menu, 256);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(page.locator("#detailPanel")).toBeVisible();
});

// Exercise the actual React dropdown actions, not only menu visibility.
test("catalog group and sort options activate through React event delegation", async ({
  page,
}) => {
  await gotoMobileApp(page);
  await page.locator("[data-renfo-control=optionsBtn]").click();
  await page.locator("[data-renfo-control=groupMenuRow]").click();
  await expect(page.locator("[data-renfo-menu=groupChoices]:not([inert])")).toBeVisible();
  await expect
    .poll(() =>
      page.locator("[data-renfo-menu=groupChoices]:not([inert])").evaluate((node) => {
        const parent = globalThis.document.querySelector("[data-renfo-menu=optionsMenu]");
        const expected = node.hasAttribute("data-lg-menu-stacked")
          ? parent.offsetWidth
          : 220;
        return Math.abs(node.offsetWidth - expected);
      }),
    )
    .toBe(0);
  await page
    .locator('[data-renfo-menu=groupChoices]:not([inert]) [data-value="state"]')
    .click();
  await expect(page.locator("[data-renfo-menu=optionsMenu]:not([inert])")).toBeHidden();
  await expect(page.locator("#groupSelect")).toHaveValue("state");
  await page.locator("[data-renfo-control=optionsBtn]").click();
  await page.locator("[data-renfo-control=sortMenuRow]").click();
  await expect(page.locator("[data-renfo-menu=sortChoices]:not([inert])")).toBeVisible();
  await expect
    .poll(() =>
      page.locator("[data-renfo-menu=sortChoices]:not([inert])").evaluate((node) => {
        const parent = globalThis.document.querySelector("[data-renfo-menu=optionsMenu]");
        const expected = node.hasAttribute("data-lg-menu-stacked")
          ? parent.offsetWidth
          : 220;
        return Math.abs(node.offsetWidth - expected);
      }),
    )
    .toBe(0);
  await page
    .locator('[data-renfo-menu=sortChoices]:not([inert]) [data-value="startDate"]')
    .click();
  await expect(page.locator("#sortSelect")).toHaveValue("startDate");
});

test("catalog Distance uses explicit location, unknown-last ordering, fallback and stable detail metadata", async ({
  page,
}) => {
  await page.addInitScript(() => {
    globalThis.__distanceFixture = { state: "prompt", calls: 0, fail: true };
    Object.defineProperty(Navigator.prototype, "permissions", {
      configurable: true,
      get: () => ({
        query: async () => ({ state: globalThis.__distanceFixture.state }),
      }),
    });
    Object.defineProperty(Navigator.prototype, "language", {
      configurable: true,
      get: () => "en-US",
    });
    Object.defineProperty(Navigator.prototype, "geolocation", {
      configurable: true,
      get: () => ({
        getCurrentPosition(success, failure) {
          globalThis.__distanceFixture.calls += 1;
          setTimeout(() => {
            if (globalThis.__distanceFixture.fail) failure({ code: 2 });
            else {
              globalThis.__distanceFixture.state = "granted";
              success({
                coords: { latitude: 45.1977, longitude: -93.3872 },
                timestamp: Date.now(),
              });
            }
          }, 250);
        },
      }),
    });
  });
  await stubMobileApp(page);
  await page.route("**/api/festivals", (route) =>
    route.fulfill({
      json: [
        festivalsPayload[0],
        { ...festivalsPayload[1], attendance: 12000, established: 1995 },
        {
          ...festivalsPayload[0],
          id: 3,
          slug: "zz-unlocated",
          name: "A Unlocated",
          latitude: null,
          longitude: null,
          address: null,
          city: null,
        },
      ],
    }),
  );
  await page.goto("/");
  const ids = () =>
    page
      .locator("#list [data-id]")
      .evaluateAll((rows) => rows.map((row) => row.dataset.id));
  await expect.poll(ids).toEqual(["3", "1", "2"]);
  expect(await page.evaluate(() => globalThis.__distanceFixture.calls)).toBe(0);
  await page.locator("[data-renfo-control=optionsBtn]").click();
  await page.locator("[data-renfo-control=sortMenuRow]").click();
  await page
    .locator('[data-renfo-menu=sortChoices]:not([inert]) [data-value="distance"]')
    .click();
  const notice = page.locator(".catalogDistanceNotice");
  await expect(notice).toContainText("Location unavailable");
  await expect.poll(ids).toEqual(["3", "1", "2"]);
  const bounds = await notice.boundingBox();
  await page.evaluate(() => {
    globalThis.__distanceFixture.fail = false;
  });
  await page.getByRole("button", { name: "Refresh location" }).click();
  await expect(notice).toContainText("Nearest first");
  await expect.poll(ids).toEqual(["2", "1", "3"]);
  expect((await notice.boundingBox()).height).toBe(bounds.height);
  await page.locator('#list [data-id="2"]').click();
  await expect(page.locator("#detailMetaDistanceValue")).toHaveText("<0.1 mi");
  await expect(page.locator("#detailMetaDistanceValue")).toHaveAttribute(
    "aria-label",
    "Straight-line distance: <0.1 mi",
  );
  const meta = page.locator("#detailMetaRow");
  await expect(meta.locator(".detailMetaItem:not([hidden])")).toHaveCount(4);
  const metaHeight = (await meta.boundingBox()).height;
  await page.evaluate(() => {
    globalThis.__distanceFixture.state = "denied";
    globalThis.dispatchEvent(new Event("pageshow"));
  });
  await expect(page.locator("#detailMetaDistanceValue")).toHaveText("—");
  await expect(page.locator("#detailMetaDistanceValue")).toHaveAttribute(
    "aria-label",
    "Distance unavailable",
  );
  expect((await meta.boundingBox()).height).toBe(metaHeight);
  await page.reload();
  await expect(page.locator("#sortSelect")).toHaveValue("distance");
  // The persisted sort must not ask permission again on page load.
  expect(await page.evaluate(() => globalThis.__distanceFixture.calls)).toBe(0);
});

test.describe("desktop detail action glyphs", () => {
  test.use({ viewport: { width: 1280, height: 900 }, isMobile: false, hasTouch: false });
  test("four detail actions use regular 23px glyphs in desktop light and dark", async ({
    page,
  }, info) => {
    await stubMobileApp(page);
    await page.route("**/api/festivals", (route) =>
      route.fulfill({
        json: [
          {
            ...festivalsPayload[0],
            phone: "+15550100123",
            email: "fixture@example.test",
          },
          festivalsPayload[1],
        ],
      }),
    );
    await page.goto("/f/wi-mock-festival-one");
    await expect(page.locator("#detailTitle")).toHaveText("Mock Festival One");
    await expect
      .poll(() => page.evaluate(() => globalThis.matchMedia("(pointer: fine)").matches))
      .toBe(true);
    const actions = page.locator("#detailActions .detailAction:visible");
    await expect(actions).toHaveCount(4);
    for (const theme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: theme });
      await expect(page.locator("html")).toHaveAttribute("data-effective-theme", theme);
      for (const action of await actions.all()) {
        await expect(action).toHaveCSS("width", "44px");
        await expect(action).toHaveCSS("height", "44px");
        const glyph = action.locator("svg");
        await expect(glyph).toHaveAttribute("data-phosphor-weight", "regular");
        await expect(glyph).toHaveCSS("width", "23px");
        await expect(glyph).toBeVisible();
      }
      await page.locator("#detailActions").screenshot({
        path: info.outputPath("desktop-action-circles-" + theme + ".png"),
        animations: "disabled",
      });
    }
  });
});

test("festival date header and ordinary opening dates use CalendarDots, preserve themed artwork and hours", async ({
  page,
}, info) => {
  await page.clock.setFixedTime(new Date("2027-03-01T12:00:00Z"));
  await page.route("**/api/v1/festivals/1/seasons?*", (r) =>
    r.fulfill({
      json: {
        items: [
          {
            id: "fixture-dates",
            label: "2027",
            start_date: "2027-03-06",
            end_date: "2027-03-20",
            event_status: "scheduled",
            schedule_completeness: "complete",
            timezone: "America/Chicago",
          },
        ],
        nextOffset: null,
      },
    }),
  );
  const opening = (date, icon, theme = null) => ({
    start_date: date,
    end_date: date,
    opening_time: "10:00:00",
    closing_time: "18:00:00",
    event_type: "general_admission",
    event_status: "scheduled",
    admission_type: "unknown",
    theme,
    icon,
  });
  await page.route("**/api/v1/seasons/fixture-dates/dates?*", (r) =>
    r.fulfill({
      json: {
        items: [
          opening("2027-03-06", "calendar-days"),
          opening("2027-03-07", "calendar-days"),
          opening("2027-03-13", null),
          opening("2027-03-14", null),
          opening("2027-03-20", "beer", "Fixture Harvest"),
        ],
        nextOffset: null,
      },
    }),
  );
  await gotoMobileApp(page);
  await page.locator('[data-id="1"]').dispatchEvent("click");
  const header = page.locator("#detailDateRow");
  await expect(header).toHaveAttribute("aria-expanded", "false");
  await expect(header.locator(".detailInfoKey svg")).toHaveAttribute(
    "data-phosphor-icon",
    "calendar-dots",
  );
  await expect(header.locator(".detailInfoKey svg")).toHaveAttribute(
    "data-phosphor-weight",
    "regular",
  );
  const before = await page.locator("#detailTimeValue").textContent();
  await header.click();
  await expect(header).toHaveAttribute("aria-expanded", "true");
  const rows = page.locator(".publicScheduleGroup");
  await expect(rows).toHaveCount(3);
  for (const index of [0, 1]) {
    await expect(rows.nth(index).locator("svg")).toHaveAttribute(
      "data-phosphor-icon",
      "calendar-dots",
    );
    await expect(rows.nth(index).locator("svg")).toHaveAttribute(
      "data-phosphor-weight",
      "regular",
    );
    await expect(rows.nth(index)).toContainText("Opens 10:00 AM · Closes 6:00 PM");
  }
  await expect(rows.nth(0)).toContainText("Mar 6–7, 2027");
  await expect(rows.nth(1)).toContainText("Mar 13–14, 2027");
  await expect(rows.nth(2).locator("svg")).toHaveAttribute("data-renfo-icon", "beer");
  await expect(rows.nth(2).locator("svg")).toHaveAttribute(
    "data-phosphor-icon",
    "beer-stein",
  );
  await expect(rows.nth(2)).toContainText("Fixture Harvest");
  await expect(page.locator("#detailTimeValue")).toHaveText(before);
  for (const theme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: theme });
    await expect(page.locator("html")).toHaveAttribute("data-effective-theme", theme);
    await page.locator("#detailInfoCard").screenshot({
      path: info.outputPath("detail-schedule-calendar-" + theme + ".png"),
      animations: "disabled",
    });
  }
  await header.click();
  await expect(page.locator("#detailScheduleCard")).toBeHidden();
});
