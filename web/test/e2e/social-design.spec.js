import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";
import { assertRenderedStockText } from "./fixtures/stock-visible-text.js";
for (const [width, height, theme] of [
  [390, 844, "light"],
  [501, 864, "dark"],
  [1280, 900, "dark"],
  [320, 720, "light"],
]) {
  test(`integrated social routes fit ${width}px ${theme}`, async ({
    page,
    browserName,
  }, info) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width, height });
    const touch = width <= 501 && browserName === "chromium";
    const touchSession = touch ? await page.context().newCDPSession(page) : null;
    if (touchSession) {
      await touchSession.send("Emulation.setTouchEmulationEnabled", {
        enabled: true,
        maxTouchPoints: 1,
      });
      await expect
        .poll(() =>
          page.evaluate(() => globalThis.matchMedia("(pointer: coarse)").matches),
        )
        .toBe(true);
    }
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await stubMobileApp(page, { standaloneApp: true });
    await page.route("**/src/lib/auth.js", (r) =>
      r.fulfill({
        contentType: "text/javascript",
        body: `
    const session={user:{id:"owner",email:"fixture@example.invalid",user_metadata:{display_name:"Fixture Tyler"}},access_token:"fixture-token"};
    export const isAuthConfigured=()=>true;export const getCurrentSession=async()=>session;
    export const getCurrentProfile=async()=>({username:"FaireTyler",role:"user"});export const onAuthStateChange=()=>{};
    export const signInWithPassword=async()=>{};export const signOut=async()=>{};export const signUpWithPassword=async()=>{};
    export const updateCurrentAvatar=async()=>{};export const updateCurrentProfile=async()=>{};export const updateCurrentPassword=async()=>{};export const updateCurrentEmail=async()=>{};
    `,
      }),
    );
    await page.route("**/api/festival-badges", (r) => r.fulfill({ json: [] }));
    await page.route("**/api/meetups", (r) =>
      r.fulfill({
        json: { groups: [], invitations: [], serverNow: new Date().toISOString() },
      }),
    );
    await page.route("**/api/friends", (r) => {
      const b = r.request().postDataJSON();
      return r.fulfill({
        json:
          b.op === "availability"
            ? { enabled: true }
            : b.op === "discoverability"
              ? { discoverable: false }
              : { people: [], blocked: [], candidates: [] },
      });
    });
    const mutations = [];
    await page.route("**/api/guild-directory", (r) =>
      r.fulfill({
        json:
          r.request().postDataJSON().op === "visibility"
            ? { discoverable: false }
            : { items: [], hasMore: false },
      }),
    );
    await page.route("**/api/guilds", (r) => {
      const body = r.request().postDataJSON();
      if (body.op === "tag_availability") return r.fulfill({ json: { available: true } });
      if (body.op === "create_with_emblem" || body.op === "create") {
        mutations.push(body);
        return r.fulfill({
          status: 400,
          json: { message: "Unsupported operation on legacy server" },
        });
      }
      return r.fulfill({
        json: { guilds: [], invites: [], hasMoreGuilds: false, badge: null },
      });
    });
    const iconNetworkRequests = [];
    page.on("request", (request) => {
      if (/https:\/\/(?:unpkg\.com|phosphoricons\.com)\//i.test(request.url()))
        iconNetworkRequests.push(request.url());
    });
    const account = page.locator("#settingsAccountView");
    async function check(label) {
      await expect(page.getByRole("dialog", { name: label, exact: true })).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(1);
      const layout = await page
        .locator("#authDialog .settingsPage:not([hidden])")
        .evaluate((el) => {
          const b = el.getBoundingClientRect();
          const body = el.querySelector(".settingsPageBody");
          const dialog = el.closest("#authDialog");
          const actual = [
            ...el.querySelectorAll(
              "button,input,textarea,select,label,p,h2,h3,h4,.settingsRowLabel",
            ),
          ].filter(
            (node) =>
              node.getClientRects().length &&
              !node.closest("[aria-hidden='true']") &&
              !node.closest("[inert]"),
          );
          const outside = actual
            .filter((node) => {
              const r = node.getBoundingClientRect();
              return r.left < b.left - 1 || r.right > b.right + 1;
            })
            .map((node) => ({
              tag: node.tagName,
              label:
                node.getAttribute("aria-label") || node.textContent?.trim().slice(0, 40),
            }));
          const spill = [...el.querySelectorAll("*")]
            .filter((node) => node.getClientRects().length)
            .map((node) => ({ node, r: node.getBoundingClientRect() }))
            .filter(({ r }) => r.left < b.left - 1 || r.right > b.right + 1)
            .map(({ node, r }) => ({
              tag: node.tagName,
              cls: node.getAttribute("class"),
              aria: node.getAttribute("aria-hidden"),
              left: Math.round(r.left),
              right: Math.round(r.right),
            }));
          return {
            inside: b.left >= -1 && b.right <= globalThis.innerWidth + 1,
            bodyOverflow: body.scrollWidth > body.clientWidth + 1,
            outerWidth: el.clientWidth,
            outerScroll: el.scrollWidth,
            dialogWidth: dialog.clientWidth,
            dialogScroll: dialog.scrollWidth,
            outside,
            spill: spill.slice(0, 20),
          };
        });
      for (const glyph of await page
        .locator("#authDialog [data-renfo-glyph=toolbar]:visible svg")
        .all()) {
        await expect(glyph).toHaveCSS("width", "23px");
        await expect(glyph).toHaveCSS("height", "23px");
        const icon = await glyph.getAttribute("data-renfo-icon");
        if (["x", "chevron-left", "check"].includes(icon))
          await expect(glyph).toHaveAttribute("data-phosphor-weight", "bold");
        if (icon === "refresh-cw")
          await expect(glyph).toHaveAttribute("data-phosphor-weight", "regular");
      }
      for (const glyph of await page
        .locator("#authDialog [data-renfo-glyph=rowDisclosure]:visible svg")
        .all()) {
        await expect(glyph).toHaveCSS("width", "18px");
        await expect(glyph).toHaveCSS("height", "18px");
        await expect(glyph).toHaveAttribute("data-phosphor-weight", "regular");
      }
      console.log("Social layout", width, theme, label, JSON.stringify(layout));
      expect(layout.inside).toBe(true);
      expect(layout.bodyOverflow).toBe(false);
      expect(layout.outside).toEqual([]);
      await expect
        .poll(
          async () =>
            page
              .locator("#authDialog [data-lg-toolbar]:visible")
              .evaluateAll((nodes) =>
                nodes.every(
                  (node) =>
                    node.hasAttribute("data-lg-entered") ||
                    node.hasAttribute("data-lg-fallback"),
                ),
              ),
          { timeout: 15000 },
        )
        .toBe(true);
      await page.screenshot({
        path: info.outputPath(`${label.replaceAll(" ", "-")}-${width}-${theme}.png`),
        animations: "disabled",
      });
    }
    await page.goto("/");
    await page.locator("#accountOpenBtn").click();
    await page.getByRole("button", { name: "Open account", exact: true }).click();
    await expect(account.getByText("FaireTyler", { exact: true })).toBeVisible();
    await expect(
      account.getByRole("button", { name: "Guild Reports", exact: true }),
    ).toHaveCount(0);
    await check("Settings");
    await expect(
      account
        .getByRole("button", { name: "Friends", exact: true })
        .locator("svg[data-phosphor-icon=users]"),
    ).toHaveAttribute("data-phosphor-weight", "fill");

    await account.getByRole("button", { name: "Friends", exact: true }).click();
    await expect(page.getByText("No friends yet.")).toBeVisible();
    await check("Friends");
    await expect(page.getByRole("searchbox", { name: "Username" })).toHaveCount(0);
    await page.getByRole("button", { name: "Add Friend", exact: true }).click();
    await expect(page.getByRole("searchbox", { name: "Username" })).toBeVisible();
    await expect(
      page.getByRole("dialog", { name: "Add Friend", exact: true }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("searchbox", { name: "Username" })).toHaveCount(0);
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(account).toBeVisible();
    const guildNavigation = account.getByRole("button", { name: "Guilds", exact: true });
    const guildGlyph = guildNavigation.locator(".settingsRowIcon svg");
    await expect(guildGlyph).toHaveAttribute("data-phosphor-icon", "shield-checkered");
    await expect(guildGlyph).toHaveAttribute("data-phosphor-weight", "fill");
    await expect(guildGlyph).toHaveCSS("width", "18px");
    await expect(guildNavigation.locator(".settingsRowIcon")).toHaveAttribute(
      "data-tint",
      "purple",
    );
    await guildNavigation.locator(".settingsRowIcon").screenshot({
      path: info.outputPath("Guilds-row-icon-" + width + "-" + theme + ".png"),
      animations: "disabled",
    });
    await guildNavigation.click();
    await expect(page.getByText("No guilds yet.")).toBeVisible();
    await check("Guilds");
    await expect(page.getByLabel("Guild name")).toHaveCount(0);
    await expect(page.getByLabel("Invitation code")).toHaveCount(0);
    await page.getByRole("button", { name: "Create Guild", exact: true }).click();
    await expect(page.getByLabel("Guild name", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("dialog", { name: "Create Guild", exact: true }),
    ).toBeVisible();
    const editor = page.locator("#createGuildForm");
    await expect(editor.getByText("Identity", { exact: true })).toHaveCount(0);
    await expect(editor.getByText("About", { exact: true })).toHaveCount(0);
    await expect(editor.locator(".guildIdentityCard .detailEditRowLabel")).toHaveText([
      "Name",
      "Tag",
    ]);
    await expect(editor.getByText("Description", { exact: true })).toHaveCount(1);
    await expect(
      editor.getByRole("textbox", { name: "Description", exact: true }),
    ).toHaveAttribute("placeholder", "Optional");
    await expect(editor.locator(".guildDescriptionCard")).not.toContainText(
      "Description",
    );
    await expect(editor.getByText("Emblem", { exact: true })).toBeVisible();
    if (touchSession) {
      const label = await editor.getByText("Description", { exact: true }).boundingBox();
      const x = label.x + Math.min(label.width / 2, 50),
        y = label.y + label.height / 2;
      await touchSession.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y }],
      });
      await touchSession.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      await expect(
        editor.getByRole("textbox", { name: "Description", exact: true }),
      ).toBeFocused();
    } else {
      await editor.getByText("Description", { exact: true }).click();
      await expect(
        editor.getByRole("textbox", { name: "Description", exact: true }),
      ).toBeFocused();
    }
    await editor
      .getByRole("textbox", { name: "Description", exact: true })
      .fill("A fictional guild.");
    await expect(
      editor.getByRole("textbox", { name: "Description", exact: true }),
    ).toHaveValue("A fictional guild.");
    await editor.getByRole("textbox", { name: "Description", exact: true }).fill("");
    await expect(page.getByRole("button", { name: "Refresh Guilds" })).toHaveCount(0);
    await page.getByLabel("Guild tag", { exact: true }).fill("TEST");
    await expect(page.getByRole("button", { name: "Check Tag" })).toHaveCount(0);
    await expect(page.locator("#guild-tag-status")).toHaveText("Tag is available.");
    await expect(page.locator("#guild-tag-status")).toHaveAttribute("role", "status");
    await expect(page.locator("#guild-tag-status")).toHaveCSS("position", "absolute");
    await expect(page.locator(".guildTagStatusLine")).toHaveCSS("height", "0px");
    await expect(page.locator(".guildTagIndicator[data-state=available]")).toBeVisible();
    const fieldLayout = await page.locator(".guildIdentityCard").evaluate((card) => {
      const rows = [...card.querySelectorAll(".detailEditRow")].map((row) => {
        const label = row.querySelector(".detailEditRowLabel").getBoundingClientRect(),
          input = row.querySelector("input").getBoundingClientRect();
        return {
          sideBySide: label.right <= input.left + 1,
          verticallyAligned:
            Math.abs((label.top + label.bottom - input.top - input.bottom) / 2) <= 2,
          border: globalThis.getComputedStyle(row.querySelector("input")).borderTopWidth,
        };
      });
      return rows;
    });
    expect(fieldLayout).toEqual([
      { sideBySide: true, verticallyAligned: true, border: "0px" },
      { sideBySide: true, verticallyAligned: true, border: "0px" },
    ]);
    if (width === 390) {
      const emblem = editor.locator(".guildEmblemPreview .guildEmblem");
      let current = "Oak";
      const representations = [
        ["Crown", "crown", "crown"],
        ["Stag", "stag", "horse"],
        ["Rose", "rose", "flower"],
        ["Moon", "moon", "moon"],
        ["Sun", "sun", "sun"],
        ["Oak", "oak", "tree"],
      ];
      for (const [label, storedId, provider] of representations) {
        await editor
          .getByRole("button", { name: "Symbol: " + current, exact: true })
          .click();
        await page.getByRole("menuitemradio", { name: label, exact: true }).click();
        await expect(emblem).toHaveAttribute("data-emblem-symbol", storedId);
        await expect(
          emblem.locator("svg[data-renfo-icon='crest-" + storedId + "']"),
        ).toHaveAttribute("data-phosphor-icon", provider);
        await expect(
          emblem.locator("svg[data-renfo-icon='crest-" + storedId + "']"),
        ).toHaveAttribute("data-phosphor-weight", "fill");
        await emblem.screenshot({
          path: info.outputPath("crest-" + storedId + ".png"),
          animations: "disabled",
        });
        current = label;
      }
      expect(mutations).toHaveLength(0);
    }
    await page
      .locator(".guildEmblemPicker")
      .filter({ hasText: "Symbol" })
      .getByText("Symbol", { exact: true })
      .click();
    await page.getByRole("menuitemradio", { name: "Crown" }).click();
    await page.getByRole("button", { name: "Color: Forest" }).click();
    await page.getByRole("menuitemradio", { name: "Ocean" }).click();
    await page.getByRole("button", { name: "Shape: Shield" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitemradio", { name: "Shield" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("dialog", { name: "Create Guild", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("menu", { name: "Shape" })).toHaveCount(0);
    await page.getByRole("button", { name: "Shape: Shield" }).click();
    await page.getByRole("menuitemradio", { name: "Hexagon" }).click();
    await expect(page.locator(".guildEmblemPreview")).toHaveAttribute(
      "aria-label",
      "Emblem preview: Crown symbol, Ocean color, Hexagon shape",
    );
    const preview = page.locator(".guildEmblemPreview");
    await expect(preview).toHaveText("");
    const geometry = await preview.evaluate((el) => {
      const r = el.getBoundingClientRect(),
        svg = el.querySelector("svg").getBoundingClientRect(),
        picker = el.nextElementSibling.getBoundingClientRect();
      return {
        width: svg.width,
        height: svg.height,
        center: Math.abs((r.left + r.right - svg.left - svg.right) / 2),
        above: r.bottom <= picker.top + 1,
      };
    });
    expect(geometry).toMatchObject({ width: 64, height: 74, above: true });
    expect(geometry.center).toBeLessThanOrEqual(1);
    if (width === 320 && browserName === "chromium") {
      await page.emulateMedia({ forcedColors: "active" });
      await expect(preview.locator(".guildEmblem > path")).toHaveCSS(
        "fill",
        "rgb(21, 91, 112)",
      );
      await expect(preview.locator("svg[data-renfo-icon=crest-crown]")).toHaveCSS(
        "fill",
        "rgb(255, 255, 255)",
      );
      await expect(preview).toHaveAttribute(
        "aria-label",
        "Emblem preview: Crown symbol, Ocean color, Hexagon shape",
      );
      await page.emulateMedia({ forcedColors: "none" });
    }
    const pickerGroup = await page.locator(".guildEmblemPickers").evaluate((el) => {
      const r = el.getBoundingClientRect(),
        rows = [...el.querySelectorAll(".guildEmblemPicker")].map((x) =>
          x.getBoundingClientRect(),
        );
      return {
        top: rows[0].top - r.top,
        bottom: r.bottom - rows.at(-1).bottom,
        minRow: Math.min(...rows.map((x) => x.height)),
        paddingTop: globalThis.getComputedStyle(el).paddingTop,
        paddingBottom: globalThis.getComputedStyle(el).paddingBottom,
      };
    });
    expect(pickerGroup).toMatchObject({ paddingTop: "0px", paddingBottom: "0px" });
    expect(Math.abs(pickerGroup.top)).toBeLessThanOrEqual(1);
    expect(Math.abs(pickerGroup.bottom)).toBeLessThanOrEqual(1);
    expect(pickerGroup.minRow).toBeGreaterThanOrEqual(44);
    await check("Create Guild");
    // Real viewport changes exercise the sheet's accessibility synchronization while
    // the foreground modal owns its background interactivity.
    await page.setViewportSize({ width: width + 1, height });
    await page.setViewportSize({ width, height });
    await expect(page.locator("#mobileMapControls")).toHaveAttribute("inert", "");
    const modalProof = await page.locator("#authDialog").evaluate((dialog) => {
      const title = dialog.querySelector("#friendsTitle");
      const body = dialog.querySelector("#friendsModal .settingsPageBody");
      const controls = [
        ...globalThis.document.querySelectorAll(
          "#mapFriendsBtn, #accountOpenBtn, #search",
        ),
      ];
      const bgInert =
        controls.length >= 2 && controls.every((el) => Boolean(el.closest("[inert]")));
      const box = title.getBoundingClientRect();
      return {
        titleHeight: box.height,
        lineHeight: parseFloat(globalThis.getComputedStyle(title).lineHeight),
        bgInert,
        scrollable: body.scrollHeight > body.clientHeight,
      };
    });
    expect(modalProof.titleHeight).toBeLessThanOrEqual(modalProof.lineHeight + 1);
    expect(modalProof.bgInert).toBe(true);
    const picker = page.getByRole("button", { name: "Shape: Hexagon" });
    const primaryColor = await page
      .locator("#authDialog")
      .evaluate((el) => globalThis.getComputedStyle(el).color);
    await expect(picker).toHaveCSS("color", primaryColor);
    if (width === 320) expect(modalProof.scrollable).toBe(true);
    await page.getByLabel("Guild name").fill("Fixture Guild");
    await expect(
      page.getByRole("button", { name: "Create Guild", exact: true }),
    ).toBeEnabled();
    await page
      .getByRole("button", { name: "Create Guild", exact: true })
      .scrollIntoViewIfNeeded();
    await expect(
      page.getByRole("button", { name: "Create Guild", exact: true }),
    ).toBeInViewport();
    const submitHit = await page
      .getByRole("button", { name: "Create Guild", exact: true })
      .evaluate((el) => {
        const r = el.getBoundingClientRect();
        return el.contains(
          globalThis.document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
        );
      });
    expect(submitHit).toBe(true);
    const primary = page.getByRole("button", {
      name: "Create Guild",
      exact: true,
    });
    await expect(primary).toHaveAttribute("data-lg-button", "");
    await expect(primary).toHaveAttribute("data-renfo-live-native-preserve", "");
    await expect
      .poll(() =>
        primary.evaluate(
          (node) =>
            node.hasAttribute("data-lg-entered") || node.hasAttribute("data-lg-fallback"),
        ),
      )
      .toBe(true);
    const primaryCanvas = primary.locator(":scope > [data-lg-canvas]");
    if ((await primary.getAttribute("data-lg-entered")) !== null) {
      await expect(primary).not.toHaveAttribute("data-lg-fallback");
      await expect(primaryCanvas).toHaveCount(1);
      await expect(primaryCanvas).toHaveCSS("visibility", "visible");
    } else {
      // Stock's genuine no-worker fallback has no decorative canvas.
      // Preserve a real painted fallback and the actual 4.5:1 sample below.
      await expect(primary).toHaveAttribute("data-lg-fallback", "");
      await expect(primaryCanvas).toHaveCount(0);
      const fallback = await primary.evaluate((node) => {
        const style = globalThis.getComputedStyle(node);
        const canvas = globalThis.document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = style.backgroundColor;
        ctx.fillRect(0, 0, 1, 1);
        return {
          alpha: ctx.getImageData(0, 0, 1, 1).data[3],
          shadow: style.boxShadow,
          filter: style.backdropFilter || style.webkitBackdropFilter,
        };
      });
      expect(fallback.alpha).toBeGreaterThan(0);
      expect(fallback.shadow).toContain("inset");
      expect(fallback.filter).toContain("blur(8px)");
    }
    await assertRenderedStockText(
      page,
      "[data-social-primary]",
      info,
      "preserved-blue-primary-" + theme,
    );
    await expect(primary).toHaveAttribute("form", "createGuildForm");
    await expect(page.locator("#createGuildForm button[type=submit]")).toHaveCount(0);
    const primaryGeometry = await primary.evaluate((el) => ({
      height: el.getBoundingClientRect().height,
      header: !!el.closest("#socialHeaderAction"),
      form: el.form?.id,
    }));
    expect(primaryGeometry.header).toBe(true);
    expect(primaryGeometry.form).toBe("createGuildForm");
    expect(primaryGeometry.height).toBeGreaterThanOrEqual(width <= 640 ? 44 : 36);
    await page.screenshot({
      path: info.outputPath(`Create-Guild-${width}-${theme}.png`),
      animations: "disabled",
    });
    await page.locator("#friendsModal .settingsPageBody").evaluate((el) => {
      el.scrollTop = 0;
    });
    await page.screenshot({
      path: info.outputPath(`Create-Guild-Top-${width}-${theme}.png`),
      animations: "disabled",
    });
    if (width === 320) {
      await page.getByLabel("Guild name").fill("Fixture Guild");
      await page.getByLabel("Guild tag", { exact: true }).press("Enter");
      await expect(page.getByRole("alert")).toHaveText(
        "Unsupported operation on legacy server",
      );
      expect(mutations).toHaveLength(1);
      expect(mutations[0]).toMatchObject({
        op: "create_with_emblem",
        tag: "TEST",
        crest: "crown",
        emblemColor: "ocean",
        emblemShape: "hexagon",
      });
      await expect(page.getByText("Guild updated.")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Retry Update" })).toHaveCount(0);
    }
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Guilds" })).toBeVisible();
    await page.getByRole("button", { name: "Join Guild", exact: true }).click();
    await expect(
      page.getByRole("dialog", { name: "Join Guild", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Use Invitation Code", exact: true }).click();
    await expect(page.getByLabel("Invitation code")).toBeVisible();
    await expect(
      page.getByRole("dialog", { name: "Join by Invitation", exact: true }),
    ).toBeVisible();
    await page.screenshot({
      path: info.outputPath(`Join-Guild-${width}-${theme}.png`),
      animations: "disabled",
    });
    if (width === 501) {
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Back", exact: true }).click();
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await expect(page.locator("#authModal")).toBeHidden();
      await expect(page.locator("#mobileMapControls")).not.toHaveAttribute("inert", "");
      await page.locator("#list [data-id='1']").click();
      await expect(page.locator("#detailPanel")).toBeVisible();
      await page.locator("#detailCloseBtn").click();
      await page.locator("#mapFriendsBtn").click();
      await expect(page.getByText("No active meetups.")).toBeVisible();
      await check("Meetups");
    }
    expect(iconNetworkRequests).toEqual([]);
  });
}
