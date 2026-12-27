import { stubMobileApp } from "./fixtures/app-fixture.js";
import { expect, test } from "@playwright/test";
import trf from "./fixtures/trf-2026-schedule.json";
import { festivalsPayload } from "./fixtures/app-fixture-data.mjs";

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
  // An unavailable optical asset must leave a usable solid control. Once all
  // local variants decode, retry atomically and retain the real control state.
  await page.route("**/assets/materials/*.webp", (route) => route.abort());
  await gotoMobileApp(page);
  await expect(page.locator("html")).toHaveAttribute(
    "data-panel-material-state",
    "unavailable",
  );
  const fallback = await getButtonStyle(page, "#mapCheckInBtn");
  expect(fallback.backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
  expect(fallback.material).toBe("none");
  await page.unroute("**/assets/materials/*.webp");
  await page.evaluate(() => globalThis.dispatchEvent(new Event("online")));
  await expect(page.locator("html")).toHaveAttribute(
    "data-panel-material-state",
    "ready",
  );
  await page.locator("#accountOpenBtn").click();
  await page.locator("#settingsSubmissionsOpenBtn").click();
  await expect(page.locator("#submissionsFilterAllBtn")).toHaveAccessibleName("All (3)");
  // The actual modal toolbar and selected status tab use the same baked optics.
  for (const selector of ["#settingsSubmissionsBackBtn", "#submissionsMenuBtn"]) {
    const style = await getButtonStyle(page, selector);
    expect(style.material).toMatch(/circle-44-.*\.webp|data:image\/webp/);
    expect(style.backgroundImage).toBe("none");
    expect(style.backdropFilter).toContain("blur(8px)");
    expect(style.faceOpacity).toBeCloseTo(0.74, 2);
  }
  const tabs = page.locator("#submissionsFilterTabs");
  await expect(tabs).toHaveCSS("box-shadow", "none");
  await expect(tabs).toHaveCSS("backdrop-filter", "none");
  const selectedMaterial = async (id) => {
    const selected = await getButtonStyle(page, id);
    expect(selected.material).toMatch(/pill-94x36-.*\.webp|data:image\/webp/);
    expect(selected.backgroundImage).toBe("none");
    expect(selected.backdropFilter).toContain("blur(8px)");
    expect(selected.faceOpacity).toBeCloseTo(0.74, 2);
    expect(
      await page
        .locator(id)
        .evaluate((node) => globalThis.getComputedStyle(node).boxShadow),
    ).toBe("none");
  };
  await selectedMaterial("#submissionsFilterAllBtn");
  for (const scheme of ["dark", "light"]) {
    await page.emulateMedia({ colorScheme: scheme });
    await expect
      .poll(async () => (await getButtonStyle(page, "#submissionsFilterAllBtn")).material)
      .toMatch(new RegExp("pill-94x36-" + scheme));
    await assertSharedNeutralTransmission(
      page,
      ["#submissionsFilterAllBtn"],
      "#submissionsFilterTabs",
      info,
      scheme,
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
  await page.locator("#submissionsMenuBtn").click();
  const myMenuSurface = await page.locator("#submissionsOptionsMenu").evaluate((menu) => {
    const style = menu.ownerDocument.defaultView.getComputedStyle(menu);
    return { background: style.backgroundColor, radius: style.borderRadius };
  });
  expect(myMenuSurface.radius).toBe("24px");
  expect(myMenuSurface.background).not.toBe("rgba(0, 0, 0, 0)");
  await page.keyboard.press("Escape");
  await expect(page.locator("#settingsSubmissionsView")).toBeVisible();
  await expect(page.locator("#submissionsMenuBtn")).toBeFocused();
  await page.locator("#submissionsMenuBtn").click();
  await page.locator("#submissionsSearchToggle").click();
  await page.locator("#submissionsFestivalSearch").fill("Florida");
  await expect(page.locator("#submissionsEmptyState")).toContainText(
    "No festivals match",
  );
  await page.locator("#submissionsFestivalSearch").press("Escape");
  await expect(page.locator("#submissionsSearchTools")).toBeHidden();
  await expect(page.locator("#submissionsMenuBtn")).toBeFocused();
  let releaseRefresh;
  await page.route("**/api/festival-edits?*", async (route) => {
    await new Promise((resolve) => {
      releaseRefresh = resolve;
    });
    await route.fulfill({ json: rows });
  });
  await page.locator("#submissionsMenuBtn").click();
  await page.locator("#submissionsRefreshBtn").click();
  await expect(page.locator("#submissionsRefreshBtn")).toHaveAttribute(
    "aria-busy",
    "true",
  );
  await expect(page.locator("#submissionsFilterAllBtn")).toHaveAccessibleName("All (3)");
  await expect.poll(() => typeof releaseRefresh).toBe("function");
  releaseRefresh();
  await expect(page.locator("#submissionsRefreshBtn")).toHaveAttribute(
    "aria-busy",
    "false",
  );
  await page.locator("#settingsSubmissionsBackBtn").click();
  await page.locator("#settingsReviewOpenBtn").click();
  await expect(page.locator("#reviewFilterPendingBtn")).toHaveAccessibleName(
    "Pending (1)",
  );
  await expect(page.locator("#reviewFilterTabs")).toHaveCSS("box-shadow", "none");
  await expect(page.locator("#reviewFilterTabs")).toHaveCSS("backdrop-filter", "none");
  await selectedMaterial("#reviewFilterPendingBtn");
  await page.locator("#reviewFilterAllBtn").click();
  await selectedMaterial("#reviewFilterAllBtn");
  for (const scheme of ["dark", "light"]) {
    await page.emulateMedia({ colorScheme: scheme });
    await expect
      .poll(async () => (await getButtonStyle(page, "#reviewFilterAllBtn")).material)
      .toMatch(new RegExp("pill-94x36-" + scheme));
    await page.locator("#reviewFilterTabs").screenshot({
      path: info.outputPath("review-filter-" + scheme + ".png"),
      animations: "disabled",
    });
  }
  await page.locator("#reviewMenuBtn").click();
  await page.locator("#reviewSortMenuRow").click();
  await expect(page.locator('[data-sort="oldest"]')).toHaveText("Oldest Submitted");
  const reviewMenuSurface = await page.locator("#reviewOptionsMenu").evaluate((menu) => {
    const style = menu.ownerDocument.defaultView.getComputedStyle(menu);
    return { background: style.backgroundColor, radius: style.borderRadius };
  });
  expect(reviewMenuSurface).toEqual(myMenuSurface);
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
  await page.locator("#reviewMenuBtn").click();
  await expect(page.locator("#reviewSortSummary")).toHaveText("Oldest Submitted");
  await page.locator("#reviewSearchToggle").click();
  await page.locator("#reviewFestivalSearch").press("Escape");
  await expect(page.locator("#reviewSearchTools")).toBeHidden();
  await expect(page.locator("#reviewMenuBtn")).toBeFocused();
});

test("schedule editing belongs to the edit form rather than the detail menu", async ({
  page,
}) => {
  await gotoMobileApp(page);
  await page.locator('[data-id="1"]').dispatchEvent("click");
  await expect(page.locator("#detailOptionsMenu #detailScheduleBtn")).toHaveCount(0);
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
          const checkIn = await getElementBounds(page, "#mapCheckInBtn");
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
    const group = await getButtonStyle(page, ".mobileMapControlGroup");
    const checkIn = await getButtonStyle(page, "#mapCheckInBtn");
    const header = await getButtonStyle(page, "#optionsBtn");
    console.log("MAP_MATERIAL", JSON.stringify({ width, theme, group, checkIn, header }));
    expect(group.material).toMatch(/pill-44x88-.*\.webp|data:image\/webp/);
    expect(group.materialTheme).toBe(header.materialTheme);
    expect(checkIn.material).toBe(header.material);
    for (const selector of [".mobileMapControlGroup", "#mapCheckInBtn"]) {
      const host = page.locator(selector);
      await expect(host).toHaveCSS("box-shadow", "none");
      await expect(host).toHaveCSS("backdrop-filter", /blur\(8px\)/);
      expect(
        await host.evaluate((e) =>
          Number(globalThis.getComputedStyle(e, "::before").opacity),
        ),
      ).toBeCloseTo(0.74, 2);
      await expect(host).toHaveCSS("background-image", "none");
      expect(
        await host.evaluate((e) => globalThis.getComputedStyle(e, "::after").boxShadow),
      ).toBe("none");
    }
    expect((await getElementBounds(page, ".mobileMapControlGroup")).width).toBe(44);
    expect((await getElementBounds(page, ".mobileMapControlGroup")).height).toBe(88);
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
  // Every actual viewport verifies the same reduced optical fallback.
  await page.emulateMedia({ contrast: "more" });
  for (const selector of [".mobileMapControlGroup", "#mapCheckInBtn"]) {
    expect(
      await page
        .locator(selector)
        .evaluate((e) => globalThis.getComputedStyle(e, "::before").content),
    ).toBe("none");
    await expect(page.locator(selector)).toHaveCSS("backdrop-filter", "none");
    expect((await getButtonStyle(page, selector)).backgroundColor).not.toBe(
      "rgba(0, 0, 0, 0)",
    );
  }
  await page.emulateMedia({ contrast: "no-preference" });
}

test("floating map controls share the same baked optical faces across a live viewport cycle", async ({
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
async function readNeutralControlPaint(page, selectors, backdropSelector, colors) {
  // Detail/social rows can begin below the visible scroll window. Require
  // real painted coordinates, not a screenshot sample outside the viewport.
  for (const selector of selectors) await page.locator(selector).scrollIntoViewIfNeeded();
  const boxes = await Promise.all(
    selectors.map((selector) => page.locator(selector).boundingBox()),
  );
  expect(boxes.every(Boolean)).toBe(true);
  const viewport = await page.evaluate(() => ({
    width: globalThis.innerWidth,
    height: globalThis.innerHeight,
  }));
  for (const b of boxes) {
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.y).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(b.y + b.height).toBeLessThanOrEqual(viewport.height + 1);
  }
  const backdrop = page.locator(backdropSelector);
  const old = await backdrop.getAttribute("style");
  const samples = [];
  try {
    for (const color of colors) {
      await backdrop.evaluate(
        (node, value) => node.style.setProperty("background", value, "important"),
        color,
      );
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            globalThis.requestAnimationFrame(() =>
              globalThis.requestAnimationFrame(resolve),
            ),
          ),
      );
      const visible = await page.screenshot({ animations: "disabled" });
      // Hiding foreground only keeps host, backing, optical face, layout and
      // actual map content unchanged for pixel-to-pixel contrast measurements.
      const hidden = await page.addStyleTag({
        content: selectors
          .map(
            (selector) =>
              selector +
              " { color: transparent !important; } " +
              selector +
              " :is(svg,i,img) { visibility:hidden!important; }",
          )
          .join("\n"),
      });
      let clear;
      try {
        clear = await page.screenshot({ animations: "disabled" });
      } finally {
        await hidden.evaluate((node) => node.remove());
      }
      const results = await page.evaluate(
        async ({ visibleData, clearData, bounds }) => {
          const decode = async (data) => {
            const image = new globalThis.Image();
            image.src = "data:image/png;base64," + data;
            await image.decode();
            const canvas = globalThis.document.createElement("canvas");
            canvas.width = image.naturalWidth;
            canvas.height = image.naturalHeight;
            const g = canvas.getContext("2d");
            g.drawImage(image, 0, 0);
            return {
              width: canvas.width,
              height: canvas.height,
              pixels: g.getImageData(0, 0, canvas.width, canvas.height).data,
            };
          };
          const [glyph, body] = await Promise.all([
            decode(visibleData),
            decode(clearData),
          ]);
          const scale = body.width / globalThis.innerWidth;
          const pixel = (image, x, y) =>
            Array.from(
              image.pixels.slice(
                (y * image.width + x) * 4,
                (y * image.width + x) * 4 + 3,
              ),
            );
          const lum = (rgb) =>
            rgb
              .map((v) => v / 255)
              .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
              .reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
          return bounds.map((b) => {
            const cx = Math.round((b.x + b.width / 2) * scale);
            const cy = Math.round((b.y + b.height / 2) * scale);
            const core = Math.round(5 * scale);
            const center = [0, 0, 0];
            let count = 0;
            for (let y = cy - core; y <= cy + core; y++)
              for (let x = cx - core; x <= cx + core; x++) {
                const bg = pixel(body, x, y);
                bg.forEach((v, i) => {
                  center[i] += v;
                });
                count++;
              }
            const contrasts = [];
            const rx = Math.floor(Math.min(b.width / 2 - 4, 30) * scale);
            const ry = Math.floor(Math.min(b.height / 2 - 4, 15) * scale);
            for (let y = cy - ry; y <= cy + ry; y++)
              for (let x = cx - rx; x <= cx + rx; x++) {
                const bg = pixel(body, x, y),
                  fg = pixel(glyph, x, y);
                if (Math.max(...bg.map((v, i) => Math.abs(v - fg[i]))) < 12) continue;
                const a = lum(bg),
                  f = lum(fg);
                contrasts.push((Math.max(a, f) + 0.05) / (Math.min(a, f) + 0.05));
              }
            contrasts.sort((a, b) => b - a);
            return {
              center: center.map((v) => v / count),
              contrast: contrasts[Math.min(3, contrasts.length - 1)] || 0,
              glyphPixels: contrasts.length,
            };
          });
        },
        {
          visibleData: visible.toString("base64"),
          clearData: clear.toString("base64"),
          bounds: boxes,
        },
      );
      samples.push(results);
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
  const samples = await readNeutralControlPaint(page, selectors, backdropSelector, [
    "#00c6ec",
    "#ed297b",
    "#ffffff",
    "#000000",
  ]);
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
    expect(range, control + " bounded neutral tint").toBeLessThanOrEqual(65);
    expect(
      contrast,
      control + " actual rendered foreground contrast",
    ).toBeGreaterThanOrEqual(4.5);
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
    test("floating map controls share the same baked optical faces without legacy effects", async ({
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
      // The existing local Lucide stub intentionally leaves its two external
      // placeholders blank. Render synthetic currentColor 2.1px test glyphs
      // in those SDK-owned hosts; Location retains its real inline path.
      await page.evaluate(() => {
        for (const id of ["mobileMapStyleBtn", "mapCheckInBtn"]) {
          const host = globalThis.document.getElementById(id);
          const placeholder = host.querySelector("i[data-lucide]");
          if (!placeholder) continue;
          const ns = "http://www.w3.org/2000/svg";
          const svg = globalThis.document.createElementNS(ns, "svg");
          svg.setAttribute("viewBox", "0 0 24 24");
          svg.setAttribute("aria-hidden", "true");
          const path = globalThis.document.createElementNS(ns, "path");
          path.setAttribute(
            "d",
            id === "mapCheckInBtn" ? "M4 12l5 5L20 6" : "M4 6h16M4 12h16M4 18h16",
          );
          path.setAttribute("fill", "none");
          path.setAttribute("stroke", "currentColor");
          path.setAttribute("stroke-width", "2.1");
          path.setAttribute("stroke-linecap", "round");
          svg.append(path);
          placeholder.replaceWith(svg);
        }
      });
      const selectors = [
        "#mobileMapStyleBtn",
        "#mobileUserLocationBtn",
        "#mapCheckInBtn",
      ];
      for (const id of selectors) await expect(page.locator(id)).toBeVisible();
      for (const theme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        await expect(page.locator("html")).toHaveAttribute("data-effective-theme", theme);
        await expect(page.locator("html")).toHaveAttribute(
          "data-panel-material-state",
          "ready",
        );
        await expect
          .poll(async () => {
            const group = await getElementBounds(page, ".mobileMapControlGroup");
            const checkIn = await getElementBounds(page, "#mapCheckInBtn");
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

test("standalone mobile map controls follow the sheet above the safe rail", async ({
  page,
}, info) => {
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
  const assertAboveSheet = async () => {
    await expect(controls).toBeVisible();
    await expect
      .poll(async () => {
        const sheet = await getElementBounds(page, "#mobileSheetShell");
        const group = await getElementBounds(page, ".mobileMapControlGroup");
        const checkIn = await getElementBounds(page, "#mapCheckInBtn");
        return Math.max(
          Math.abs(sheet.top - group.bottom - 14),
          Math.abs(group.bottom - checkIn.bottom),
        );
      })
      .toBeLessThanOrEqual(1);
    const sheet = await getElementBounds(page, "#mobileSheetShell");
    const group = await getElementBounds(page, ".mobileMapControlGroup");
    const checkIn = await getElementBounds(page, "#mapCheckInBtn");
    expect(sheet.right).toBeGreaterThanOrEqual(452);
    expect(Math.abs((group.left + group.width / 2) / 461 - 0.896)).toBeLessThan(0.02);
    expect(Math.abs((checkIn.left + checkIn.width / 2) / 461 - 0.103)).toBeLessThan(0.02);
    expect(group.width).toBe(44);
    expect(group.height).toBe(88);
    expect(checkIn.width).toBe(44);
    expect(checkIn.height).toBe(44);
    expect(group.top).toBeGreaterThanOrEqual(10);
    if ((await shell.getAttribute("data-mode")) === "detail") {
      await expect
        .poll(async () => (await getElementBounds(page, "#detailPanel")).right)
        .toBeLessThanOrEqual(377.25);
    } else {
      await expect(page.locator("#brandHomeLink")).toBeHidden();
      const search = await getElementBounds(page, "#searchWrap");
      const profile = await getElementBounds(page, "#accountOpenBtn");
      const menu = await getElementBounds(page, "#optionsBtn");
      expect(search.right).toBeLessThanOrEqual(377.25);
      expect(search.right).toBeGreaterThanOrEqual(370);
      expect(search.top - sheet.top).toBeLessThanOrEqual(25);
      expect(profile.width).toBe(44);
      expect(menu.width).toBe(44);
      expect(
        Math.abs(profile.left + profile.width / 2 - (group.left + group.width / 2)),
      ).toBeLessThanOrEqual(1);
      expect(Math.abs(profile.top - sheet.top - 18)).toBeLessThanOrEqual(1);
      expect(Math.abs(menu.top - profile.top - 60)).toBeLessThanOrEqual(1);
      expect(menu.bottom).toBeLessThanOrEqual(sheet.bottom);
      expect(
        await page.locator("#headerActions > button").first().getAttribute("id"),
      ).toBe("accountOpenBtn");
      expect(
        await page
          .locator("#list")
          .evaluate(
            (e) =>
              e.clientWidth - parseFloat(globalThis.getComputedStyle(e).paddingRight),
          ),
      ).toBeLessThanOrEqual(377);
    }
  };
  await expect(shell).toHaveAttribute("data-snap", "peek");
  await assertAboveSheet();
  // The visible rail is actually interactive, while the full-width map
  // controls container does not intercept the map between its buttons.
  for (const selector of [
    "#mobileMapStyleBtn",
    "#mobileUserLocationBtn",
    "#mapCheckInBtn",
    "#accountOpenBtn",
    "#optionsBtn",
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
  await page.locator("#optionsBtn").click();
  await expect(page.locator("#optionsMenu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#optionsMenu")).toBeHidden();
  await page.locator("#accountOpenBtn").click();
  await expect(page.locator("#settingsRootView")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#authModal")).toBeHidden();
  await page.locator("#accountOpenBtn").blur();
  await assertAboveSheet();
  // The grabber is the explicit drag affordance (the compact header center
  // is now search, not the former blank brand row).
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
      const bounds = await getElementBounds(page, "#mapCheckInBtn");
      return Math.abs((bounds.top + bounds.height / 2) / 678 - 0.465);
    })
    .toBeLessThanOrEqual(0.005);
  await assertAboveSheet();
  if (info.project.name === "chromium") {
    await page.screenshot({
      path: info.outputPath("duo-folded-native-list-settled.png"),
      animations: "disabled",
    });
  }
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
  await page.mouse.move(gx, gy - 100, { steps: 12 });
  await expect(shell).toHaveAttribute("data-snap", "mid");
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

  // Chromium's mobile emulation supports live viewport changes. WebKit's
  // mobile emulation retains its initial CSS viewport after setViewportSize;
  // the independent fresh-context wide test below runs on both engines.
  if (info.project.name === "chromium") {
    await page.setViewportSize({ width: 951, height: 669 });
    await assertUnfoldedRailGeometry(page, "mid");
    await page.setViewportSize({ width: 461, height: 678 });
    await expect.poll(() => page.evaluate(() => globalThis.innerWidth)).toBe(461);
    await assertAboveSheet();
  }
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

  const optionsMenu = page.locator("#optionsMenu");

  await page.locator("#optionsBtn").click();
  await expect(optionsMenu).toBeVisible();

  const [shellBounds, menuBounds] = await Promise.all([
    getVerticalBounds(page, "#mobileSheetShell"),
    getVerticalBounds(page, "#optionsMenu"),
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
  await dragSheet(page, -420);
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
        { ...festivalsPayload[0], phone: "+15550100123", email: "fixture@example.test" },
        festivalsPayload[1],
      ],
    }),
  );
  await page.goto("/");
  await expect(page.locator('[data-id="1"]')).toBeVisible();
  await page.locator('[data-id="1"]').click();

  await expect(page.locator(".detailSocialBtn")).toHaveCount(2);

  const [closeStyle, actionStyle, socialStyle] = await Promise.all([
    getButtonStyle(page, "#detailCloseBtn"),
    getButtonStyle(page, "#detailActionDirections"),
    getButtonStyle(page, "#detailSocials .detailSocialBtn:first-child"),
  ]);

  const { material: closeMaterial, ...closeSurface } = closeStyle;
  const { material: actionMaterial, ...actionSurface } = actionStyle;
  const { material: socialMaterial, ...socialSurface } = socialStyle;
  expect(actionSurface).toEqual(closeSurface);
  expect(socialSurface).toEqual(closeSurface);
  // Distinct native geometries share the exact same generated material/theme.
  expect(closeMaterial).toMatch(/circle-44-.*\.webp|data:image\/webp/);
  expect(actionMaterial).toBe(closeMaterial);
  expect(socialMaterial).toMatch(/circle-42-.*\.webp|data:image\/webp/);
  expect(closeSurface.backgroundImage).toBe("none");
  expect(closeSurface.backdropFilter).toContain("blur(8px)");
  expect(closeSurface.faceOpacity).toBeCloseTo(0.74, 2);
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
  // All four inline glyphs remain visible with the stubbed/offline Lucide SDK.
  await expect(actions.locator("svg")).toHaveCount(4);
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
    await expect
      .poll(async () => (await getButtonStyle(page, "#detailActionDirections")).material)
      .toMatch(new RegExp("circle-44-" + scheme));
    await assertSharedNeutralTransmission(
      page,
      ["#detailActionDirections"],
      "#detailActions",
      info,
      scheme,
    );
    await assertSharedNeutralTransmission(
      page,
      ["#detailSocials .detailSocialBtn:first-child"],
      "#detailSocials",
      info,
      scheme,
    );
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

test("drags the detail sheet between full and mid, then dismisses it downward", async ({
  page,
}) => {
  await gotoMobileApp(page);

  const shell = page.locator("#mobileSheetShell");
  await dragSheet(page, -420);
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
  await dragSheet(page, -420);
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
    await page.locator("#search").focus();
    expect(
      await page
        .locator("#search")
        .evaluate((e) => globalThis.getComputedStyle(e).outlineStyle),
    ).toBe("solid");
  });
  test("account modes use arrow keys and descriptions have explicit names", async ({
    page,
  }, info) => {
    await gotoApp(page);
    await page.locator("#accountOpenBtn").click();
    await page.locator("#settingsProfileBtn").click();
    // Authentication form mode is deliberately a regular segmented form
    // control, not a counted status filter or a floating optical action.
    await expect(page.locator("html")).toHaveAttribute(
      "data-panel-material-state",
      "ready",
    );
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
    await page.locator("#detailMoreBtn").press("ArrowDown");
    await expect(page.locator("#detailMoreBtn")).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(page.locator("#detailOptionsMenu")).toBeHidden();
    await expect(page.locator("#detailMoreBtn")).toBeFocused();
    await expect(page.locator("#detailPanel")).toBeVisible();
  });
});

// Exercise the actual React dropdown actions, not only menu visibility.
test("catalog group and sort options activate through React event delegation", async ({
  page,
}) => {
  await gotoMobileApp(page);
  await page.locator("#optionsBtn").click();
  await page.locator("#groupMenuRow").click();
  await expect(page.locator("#groupChoices")).toBeVisible();
  await page.locator('#groupChoices [data-value="state"]').click();
  await expect(page.locator("#optionsMenu")).toBeHidden();
  await expect(page.locator("#groupSelect")).toHaveValue("state");
  await page.locator("#optionsBtn").click();
  await page.locator("#sortMenuRow").click();
  await expect(page.locator("#sortChoices")).toBeVisible();
  await page.locator('#sortChoices [data-value="startDate"]').click();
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
  await page.locator("#optionsBtn").click();
  await page.locator("#sortMenuRow").click();
  await page.locator('#sortChoices [data-value="distance"]').click();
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
