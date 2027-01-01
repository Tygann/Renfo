import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";

const uid = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const ownGuild = {
  id: uid(100),
  name: "My Fixture Guild",
  description: "Private member details",
  tag: "OWN1",
  crest: "oak",
  emblemColor: "forest",
  emblemShape: "shield",
};
const cards = Array.from({ length: 21 }, (_, i) => ({
  id: uid(200 + i),
  name: i === 0 ? "Oak Guild" : i === 1 ? "Rose Guild" : "Fixture Guild " + i,
  tag: i === 0 ? "OAK1" : i === 1 ? "ROSE" : "F" + String(i).padStart(2, "0"),
  crest: i === 1 ? "rose" : "oak",
  emblemColor: "ocean",
  emblemShape: "hexagon",
  memberCount: i + 2,
}));
const createdAt = "2027-01-01T00:00:00Z";
async function fixture(
  page,
  { role = "owner", unavailable = false, viewport = { width: 390, height: 844 } } = {},
) {
  await page.setViewportSize(viewport);
  await stubMobileApp(page, { standaloneApp: true });
  await page.route("**/src/lib/auth.js", (r) =>
    r.fulfill({
      contentType: "text/javascript",
      body: `
 const session={user:{id:"${uid(1)}",email:"fixture@example.invalid",user_metadata:{display_name:"Fixture"}},access_token:"fixture-token"};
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
  await page.route("**/api/guild-feed", (r) => r.fulfill({ json: { items: [] } }));
  await page.route("**/api/guild-events", (r) => r.fulfill({ json: { items: [] } }));
  await page.route("**/api/guilds", (r) => {
    const b = r.request().postDataJSON();
    if (b.op === "list")
      return r.fulfill({ json: { guilds: [{ ...ownGuild, role }], invites: [] } });
    if (b.op === "detail")
      return r.fulfill({
        json: { guild: { ...ownGuild, role }, members: [], pendingInvites: [] },
      });
    if (b.op === "own_badge") return r.fulfill({ json: { badge: null } });
    if (b.op === "preview_link")
      return r.fulfill({
        json: { invite: { ...cards[0], description: "Invite only preview" } },
      });
    throw Error("Unexpected guild operation " + b.op);
  });
  let discoverable = false,
    queue = [],
    pending = new Map(),
    hidden = new Set(),
    interrupted = false,
    authLost = false,
    failSearch = false,
    delayedSearch = null,
    failDetailAfterWrite = false,
    failDetail = false;
  const commands = [],
    writes = [],
    reads = [],
    receipts = new Map();
  const scoped = (b) => cards.find((c) => c.id === b.guildId);
  await page.route("**/api/guild-directory", async (r) => {
    const b = r.request().postDataJSON();
    commands.push(b);
    expect(r.request().headers().authorization).toBe("Bearer fixture-token");
    if (unavailable)
      return r.fulfill({ status: 404, json: { message: "Directory unavailable." } });
    if (authLost)
      return r.fulfill({ status: 401, json: { message: "Sign in to use Guilds." } });
    const pageOf = (items, key) => {
      const index = b.after ? items.findIndex((x) => key(x) === b.after) + 1 : 0;
      return {
        items: items.slice(index, index + 20),
        hasMore: items.length > index + 20,
      };
    };
    if (b.op === "search") {
      reads.push(b);
      if (failSearch) {
        failSearch = false;
        return r.fulfill({
          status: 503,
          json: { message: "Fixture search interrupted." },
        });
      }
      const q = b.query ?? "";
      const wait = delayedSearch?.query === q ? delayedSearch : null;
      if (wait) {
        delayedSearch = null;
        await wait.promise;
      }
      try {
        return await r.fulfill({
          json: pageOf(
            cards.filter(
              (c) =>
                !hidden.has(c.id) &&
                (c.name.toLowerCase().startsWith(q) || c.tag.toLowerCase().startsWith(q)),
            ),
            (x) => x.id,
          ),
        });
      } catch (err) {
        if (!wait) throw err;
      } finally {
        wait?.finish();
      }
    }
    if (b.op === "detail") {
      if (failDetail) {
        failDetail = false;
        return r.fulfill({
          status: 503,
          json: { message: "Fixture confirmed request refresh interrupted." },
        });
      }
      const card = scoped(b);
      if (!card || hidden.has(card.id))
        return r.fulfill({
          status: 404,
          json: { message: "That guild or request is unavailable." },
        });
      return r.fulfill({
        json: {
          guild: { ...card, description: "Public directory description only" },
          joinRequestId: pending.get(card.id) ?? null,
        },
      });
    }
    if (b.op === "my_requests")
      return r.fulfill({
        json: pageOf(
          [...pending].map(([guildId, joinRequestId]) => ({
            joinRequestId,
            createdAt,
            guild: cards.find((c) => c.id === guildId),
          })),
          (x) => x.joinRequestId,
        ),
      });
    if (b.op === "hidden")
      return r.fulfill({
        json: pageOf(
          cards.filter((c) => hidden.has(c.id)),
          (x) => x.id,
        ),
      });
    if (b.op === "visibility") {
      expect(role).toBe("owner");
      return r.fulfill({ json: { discoverable } });
    }
    if (b.op === "pending") {
      if (!discoverable || role === "member")
        return r.fulfill({
          status: 404,
          json: { message: "That guild or request is unavailable." },
        });
      return r.fulfill({ json: pageOf(queue, (x) => x.joinRequestId) });
    }
    expect(b.requestId).toBeTruthy();
    if (receipts.has(b.requestId)) {
      expect(b).toEqual(receipts.get(b.requestId));
      return r.fulfill({ json: { ok: true, guildId: b.guildId } });
    }
    writes.push(b);
    receipts.set(b.requestId, b);
    if (b.op === "request") {
      pending.set(b.guildId, b.requestId);
      if (failDetailAfterWrite) {
        failDetailAfterWrite = false;
        failDetail = true;
      }
    } else if (b.op === "withdraw") {
      expect(pending.get(b.guildId)).toBe(b.joinRequestId);
      pending.delete(b.guildId);
    } else if (b.op === "hide") {
      hidden.add(b.guildId);
      pending.delete(b.guildId);
    } else if (b.op === "unhide") hidden.delete(b.guildId);
    else if (b.op === "report") expect(b.reason).toBe("spam");
    else if (b.op === "set_discoverable") {
      expect(role).toBe("owner");
      discoverable = b.discoverable;
      queue = discoverable
        ? [
            {
              joinRequestId: uid(501),
              applicantId: uid(502),
              username: "Fixture Applicant",
              createdAt,
            },
            {
              joinRequestId: uid(503),
              applicantId: uid(504),
              username: "Fixture Second",
              createdAt,
            },
          ]
        : [];
    } else if (b.op === "approve" || b.op === "decline")
      queue = queue.filter((q) => q.joinRequestId !== b.joinRequestId);
    else throw Error("Unexpected directory command " + b.op);
    if (interrupted) {
      interrupted = false;
      return r.fulfill({
        status: 503,
        json: { message: "Fixture response interrupted." },
      });
    }
    return r.fulfill({ json: { ok: true, guildId: b.guildId } });
  });
  return {
    commands,
    writes,
    reads,
    interrupt: () => {
      interrupted = true;
    },
    failSearch: () => {
      failSearch = true;
    },
    delaySearch: (query) => {
      let release, finish;
      const promise = new Promise((resolve) => (release = resolve));
      const done = new Promise((resolve) => (finish = resolve));
      delayedSearch = { query, promise, finish };
      return { release, done };
    },
    failConfirmedRefresh: () => {
      failDetailAfterWrite = true;
    },
    revoke: () => {
      authLost = true;
    },
    setDiscoverable: () => {
      discoverable = true;
      queue = [
        {
          joinRequestId: uid(501),
          applicantId: uid(502),
          username: "Fixture Applicant",
          createdAt,
        },
      ];
    },
  };
}
async function openGuilds(page) {
  await page.goto("/");
  await page.locator("#accountOpenBtn").click();
  await page.getByRole("button", { name: "Open account", exact: true }).click();
  await page.getByRole("button", { name: "Guilds", exact: true }).click();
  return page.locator("#authDialog");
}
async function openDirectory(page) {
  const dialog = await openGuilds(page);
  await dialog.getByRole("button", { name: "Join Guild", exact: true }).click();
  return dialog;
}
test("directory search, pending request retry/withdraw, report/hide/unhide through actual Guilds", async ({
  page,
}, info) => {
  const f = await fixture(page),
    dialog = await openDirectory(page);
  await expect(dialog).toHaveAttribute("aria-label", "Join Guild");
  await expect(
    dialog.getByRole("button", { name: "Oak Guild", exact: false }),
  ).toBeVisible();
  const disclosure = dialog
    .getByRole("button", { name: "Oak Guild", exact: false })
    .locator("[data-renfo-glyph=rowDisclosure] svg");
  await expect(disclosure).toHaveCSS("width", "18px");
  await expect(disclosure).toHaveCSS("height", "18px");
  await expect(disclosure).toHaveAttribute("data-phosphor-weight", "regular");
  await dialog.getByRole("button", { name: "Load More Guilds", exact: true }).click();
  await expect(
    dialog.getByRole("button", { name: "Fixture Guild 20", exact: false }),
  ).toBeVisible();
  expect(f.reads[1].after).toBe(cards[19].id);
  const search = dialog.getByRole("searchbox", { name: "Search guilds" });
  await search.fill("r");
  await search.fill("rose");
  await expect(
    dialog.getByRole("button", { name: "Rose Guild", exact: false }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Oak Guild", exact: false }),
  ).toHaveCount(0);
  expect(f.reads.filter((b) => b.query === "r")).toHaveLength(0);
  await page.screenshot({
    path: info.outputPath("directory-search.png"),
    animations: "disabled",
  });
  await dialog.getByRole("button", { name: "Rose Guild", exact: false }).click();
  await expect(dialog.getByText("Public directory description only")).toBeVisible();
  await expect(dialog.getByText("Private member details")).toHaveCount(0);
  f.interrupt();
  await dialog.getByRole("button", { name: "Request to Join", exact: true }).click();
  await expect(
    dialog.getByRole("button", { name: "Retry Update", exact: true }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Retry Update", exact: true }).click();
  await expect(
    dialog.getByRole("button", { name: "Withdraw Request", exact: true }),
  ).toBeVisible();
  expect(f.writes.filter((b) => b.op === "request")).toHaveLength(1);
  const requestCommands = f.commands.filter((b) => b.op === "request");
  expect(requestCommands[0]).toEqual(requestCommands[1]);
  await page.screenshot({
    path: info.outputPath("directory-pending.png"),
    animations: "disabled",
  });
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await dialog.getByRole("button", { name: "My Join Requests", exact: true }).click();
  await expect(
    dialog.getByRole("button", { name: "Rose Guild", exact: false }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Withdraw Request", exact: true }).click();
  await expect(dialog.getByText("No pending requests.")).toBeVisible();
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await dialog.getByRole("button", { name: "Rose Guild", exact: false }).click();
  const guildMore = dialog.getByRole("button", { name: "Open guild actions" });
  await expect(guildMore).toHaveCSS("height", "44px");
  await expect(guildMore.locator("svg[data-phosphor-icon=dots-three]")).toHaveCSS(
    "width",
    "28px",
  );
  await expect(guildMore.locator("svg[data-phosphor-icon=dots-three]")).toHaveAttribute(
    "data-phosphor-weight",
    "bold",
  );
  await dialog.getByRole("button", { name: "Open guild actions" }).click();
  await page.getByRole("menuitem", { name: "Report Guild" }).click();
  await dialog.getByLabel("Reason").selectOption("spam");
  await dialog.getByRole("button", { name: "Submit Report", exact: true }).click();
  await expect(dialog.getByText("Report submitted for review.")).toBeVisible();
  await dialog.getByRole("button", { name: "Open guild actions" }).click();
  await page.getByRole("menuitem", { name: "Hide Guild" }).click();
  await dialog.getByRole("button", { name: "Confirm Hide", exact: true }).click();
  await expect(dialog.getByText("No matching guilds.")).toBeVisible();
  await dialog.getByRole("button", { name: "Hidden Guilds", exact: true }).click();
  await expect(dialog.getByText("Rose Guild", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Unhide Guild", exact: true }).click();
  await expect(dialog.getByText("No hidden guilds.")).toBeVisible();
  expect(f.writes.map((b) => b.op)).toEqual([
    "request",
    "withdraw",
    "report",
    "hide",
    "unhide",
  ]);
});
test("owner directory consent and manager request queue are private and explicitly confirmed", async ({
  page,
}, info) => {
  const f = await fixture(page),
    dialog = await openGuilds(page);
  await dialog.getByRole("button", { name: "My Fixture Guild", exact: true }).click();
  await dialog.getByRole("tab", { name: "Members" }).click();
  const toggle = dialog.getByRole("switch", { name: "Discoverable guild" });
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(toggle).toBeChecked();
  await dialog.getByRole("button", { name: "Join Requests", exact: true }).click();
  await expect(dialog.getByText("Fixture Applicant")).toBeVisible();
  await page.screenshot({
    path: info.outputPath("manager-queue.png"),
    animations: "disabled",
  });
  await dialog.getByRole("button", { name: "Approve Fixture Applicant" }).click();
  await dialog.getByRole("button", { name: "Confirm Approve" }).click();
  await expect(dialog.getByText("Fixture Applicant")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Decline Fixture Second" }).click();
  await dialog.getByRole("button", { name: "Confirm Decline" }).click();
  await expect(dialog.getByText("No pending requests.")).toBeVisible();
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await toggle.click();
  await expect(
    dialog.getByText(/pending join requests will be withdrawn/i),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Confirm Turn Off" }).click();
  await expect(toggle).not.toBeChecked();
  expect(f.writes.map((b) => b.op)).toEqual([
    "set_discoverable",
    "approve",
    "decline",
    "set_discoverable",
  ]);
});
test("directory unavailable retains explicit invite fallback, no fake empty state", async ({
  page,
}) => {
  const f = await fixture(page, { unavailable: true }),
    dialog = await openDirectory(page);
  await expect(dialog.getByText("Directory unavailable.")).toBeVisible();
  await expect(dialog.getByText("No matching guilds.")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Use Invitation Code", exact: true }).click();
  await dialog.getByLabel("Invitation code").fill("00000000-0000-4000-8000-000000000125");
  await dialog.getByRole("button", { name: "Preview Invitation" }).click();
  await expect(dialog.getByText("Invite only preview")).toBeVisible();
  expect(f.writes).toEqual([]);
});
test("offline or revoked auth clears directory cards; admin queue no owner switch", async ({
  page,
}) => {
  const f = await fixture(page, { role: "admin" }),
    dialog = await openGuilds(page);
  f.setDiscoverable();
  await dialog.getByRole("button", { name: "My Fixture Guild", exact: true }).click();
  await dialog.getByRole("tab", { name: "Members" }).click();
  await expect(dialog.getByRole("switch", { name: "Discoverable guild" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Join Requests", exact: true }).click();
  await expect(dialog.getByText("Fixture Applicant")).toBeVisible();
  await page.context().setOffline(true);
  await expect(dialog.getByText("Fixture Applicant")).toHaveCount(0);
  // Disconnect closes the privileged subview. Restore only freshly authorized
  // membership, then actually enter the queue again to exercise its 401 path.
  f.revoke();
  const readsBeforeReconnect = f.commands.filter((b) => b.op === "pending").length;
  await page.context().setOffline(false);
  await expect(
    dialog.getByRole("button", { name: "Join Requests", exact: true }),
  ).toBeVisible();
  await expect(dialog.getByText("Fixture Applicant")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Join Requests", exact: true }).click();
  await expect
    .poll(() => f.commands.filter((b) => b.op === "pending").length)
    .toBeGreaterThan(readsBeforeReconnect);
  await expect(dialog.getByText("Sign in to use Guilds.")).toBeVisible();
  await expect(dialog.getByText("Fixture Applicant")).toHaveCount(0);
  expect(f.writes).toHaveLength(0);
});

test("directory discards stale in-flight search, handles errors and restores only fresh data", async ({
  page,
}) => {
  const f = await fixture(page),
    dialog = await openDirectory(page);
  await expect(
    dialog.getByRole("button", { name: "Oak Guild", exact: false }),
  ).toBeVisible();
  const search = dialog.getByRole("searchbox", { name: "Search guilds" });
  const delayed = f.delaySearch("oak");
  await search.fill("oak");
  await expect.poll(() => f.reads.some((b) => b.query === "oak")).toBe(true);
  await search.fill("rose");
  await expect(
    dialog.getByRole("button", { name: "Rose Guild", exact: false }),
  ).toBeVisible();
  delayed.release();
  await delayed.done;
  await expect(
    dialog.getByRole("button", { name: "Oak Guild", exact: false }),
  ).toHaveCount(0);
  f.failSearch();
  await search.fill("fixture");
  await expect(dialog.getByText("Fixture search interrupted.")).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Rose Guild", exact: false }),
  ).toHaveCount(0);
  await dialog.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(
    dialog.getByRole("button", { name: "Fixture Guild 2", exact: false }).first(),
  ).toBeVisible();
  await page.context().setOffline(true);
  await expect(
    dialog.getByRole("button", { name: "Fixture Guild 2", exact: false }).first(),
  ).toHaveCount(0);
  await page.context().setOffline(false);
  await expect(
    dialog.getByRole("button", { name: "Fixture Guild 2", exact: false }).first(),
  ).toBeVisible();
});
for (const [viewport, theme] of [
  [{ width: 320, height: 720 }, "dark"],
  [{ width: 1280, height: 900 }, "light"],
]) {
  test(
    "directory fits " +
      viewport.width +
      " " +
      theme +
      " and preserves keyboard detail navigation",
    async ({ page }, info) => {
      const f = await fixture(page, { viewport });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      const dialog = await openDirectory(page);
      await expect(
        dialog.getByRole("button", { name: "Oak Guild", exact: false }),
      ).toBeVisible();
      await expect(
        dialog.getByRole("searchbox", { name: "Search guilds" }),
      ).toBeVisible();
      const dimensions = await dialog.locator(".guildDirectory").evaluate((node) => {
        const bounds = node.getBoundingClientRect(),
          dialog = node.closest("#authDialog"),
          dialogBounds = dialog.getBoundingClientRect();
        const outside = [...node.querySelectorAll("*")]
          .filter((el) => el.getClientRects().length)
          .map((el) => ({ el, rect: el.getBoundingClientRect() }))
          .filter(
            ({ rect }) => rect.left < bounds.left - 1 || rect.right > bounds.right + 1,
          )
          .map(({ el, rect }) => ({
            tag: el.tagName,
            cls: el.getAttribute("class"),
            aria: el.getAttribute("aria-hidden"),
            left: Math.round(rect.left - bounds.left),
            right: Math.round(rect.right - bounds.left),
            stockField: !!el.closest("[data-lg-field]"),
            insideDialog:
              rect.left >= dialogBounds.left - 1 && rect.right <= dialogBounds.right + 1,
          }));
        const rawDialogScroll = dialog.scrollWidth;
        const hiddenCanvases = [
          ...dialog.querySelectorAll("canvas[data-lg-canvas][aria-hidden=true]"),
        ].filter((el) => globalThis.getComputedStyle(el).visibility === "hidden");
        const oldDisplay = hiddenCanvases.map((el) => el.style.display);
        hiddenCanvases.forEach((el) => (el.style.display = "none"));
        const dialogWithoutHidden = dialog.scrollWidth;
        hiddenCanvases.forEach((el, i) => (el.style.display = oldDisplay[i]));
        const visibleSpill = [
          ...dialog.querySelectorAll("button,input,textarea,select,h2,h3,h4,p"),
        ]
          .filter(
            (el) =>
              el.getClientRects().length && !el.closest("[aria-hidden=true],[inert]"),
          )
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.left < dialogBounds.left - 1 || r.right > dialogBounds.right + 1;
          })
          .map((el) => el.tagName);
        return {
          width: node.clientWidth,
          scroll: node.scrollWidth,
          dialogWidth: dialog.clientWidth,
          dialogScroll: rawDialogScroll,
          dialogWithoutHidden,
          visibleSpill,
          viewport: globalThis.document.documentElement.clientWidth,
          documentScroll: globalThis.document.documentElement.scrollWidth,
          outside,
        };
      });
      console.log("DIRECTORY_LAYOUT", JSON.stringify({ viewport, theme, ...dimensions }));
      // The native SearchField may paint its aria-hidden optical canvas into
      // the shell's existing padding; all real text/control boxes and the
      // document/modal scroll extents must still fit without horizontal scroll.
      expect(dimensions.documentScroll).toBeLessThanOrEqual(dimensions.viewport + 1);
      // The native worker canvas is still mounted, but Live Glass hides it.
      // Removing only these proven invisible aria-hidden optical boxes must
      // restore the exact shell extent; actual visible controls remain in bounds.
      expect(dimensions.dialogWithoutHidden).toBeLessThanOrEqual(
        dimensions.dialogWidth + 1,
      );
      expect(dimensions.visibleSpill).toEqual([]);
      const optical = dimensions.outside.filter(
        (el) =>
          el.tag === "CANVAS" && el.aria === "true" && el.stockField && el.insideDialog,
      );
      expect(dimensions.outside).toEqual(optical);
      if (!optical.length)
        expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.width + 1);
      await page.screenshot({
        path: info.outputPath("directory-" + viewport.width + "-" + theme + ".png"),
        animations: "disabled",
      });
      const oak = dialog.getByRole("button", { name: "Oak Guild", exact: false });
      await oak.focus();
      await page.keyboard.press("Enter");
      await expect(dialog).toHaveJSProperty("scrollLeft", 0);
      await expect(dialog.getByText("Public directory description only")).toBeVisible();
      await expect(
        dialog.getByRole("button", { name: "Request to Join", exact: true }),
      ).toBeEnabled();
      await page.screenshot({
        path: info.outputPath(
          "directory-detail-" + viewport.width + "-" + theme + ".png",
        ),
        animations: "disabled",
      });
      await dialog.getByRole("button", { name: "Back", exact: true }).click();
      await expect(
        dialog.getByRole("button", { name: "Oak Guild", exact: false }),
      ).toBeVisible();
      expect(f.writes).toHaveLength(0);
    },
  );
}

test("confirmed request with interrupted refresh never offers a duplicate mutation", async ({
  page,
}) => {
  const f = await fixture(page),
    dialog = await openDirectory(page);
  await dialog.getByRole("button", { name: "Oak Guild", exact: false }).click();
  f.failConfirmedRefresh();
  await dialog.getByRole("button", { name: "Request to Join", exact: true }).click();
  await expect(
    dialog.getByText("Fixture confirmed request refresh interrupted."),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Request to Join", exact: true }),
  ).toHaveCount(0);
  await expect(
    dialog.getByRole("button", { name: "Retry Update", exact: true }),
  ).toHaveCount(0);
  await dialog.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(
    dialog.getByRole("button", { name: "Withdraw Request", exact: true }),
  ).toBeVisible();
  expect(f.writes.filter((b) => b.op === "request")).toHaveLength(1);
});
