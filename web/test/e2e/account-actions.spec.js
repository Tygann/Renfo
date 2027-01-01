import { expect, test } from "@playwright/test";
import { stubMobileApp } from "./fixtures/app-fixture.js";

const sdk = `
const owner = { user: { id: "owner", email: "owner@example.com" }, access_token: "owner-token", refresh_token: "owner-refresh" };
const other = { user: { id: "other", email: "other@example.com" }, access_token: "other-token", refresh_token: "other-refresh" };
window.supabase = { createClient(url,key,{auth:options}) {
  if (options.flowType === "pkce") return { auth: {
    async signInWithOAuth({provider,options:flow}) {
      if (provider !== "apple" || !flow.skipBrowserRedirect || flow.redirectTo !== location.origin+"/auth/callback") throw Error("invalid config");
      await options.storage.setItem(options.storageKey+"-code-verifier","fixture-verifier");
      return { data: { url: url+"/auth/v1/authorize?provider=apple&redirect_to="+encodeURIComponent(flow.redirectTo)+"&code_challenge_method=s256&code_challenge="+"a".repeat(43) }};
    },
    async exchangeCodeForSession(code) {
      if (code !== "fixture-code" || await options.storage.getItem(options.storageKey+"-code-verifier") !== "fixture-verifier") return { error: { message:"untrusted-code" } };
      sessionStorage.setItem("fixture-exchanged", "yes");
      return { data: { session:owner } };
    }
  }};
  const read = () => JSON.parse(localStorage.getItem("renfo.auth") || "null");
  let callback;
  const set = (session) => {
    if(session) localStorage.setItem("renfo.auth",JSON.stringify(session)); else localStorage.removeItem("renfo.auth");
    callback?.(session?"SIGNED_IN":"SIGNED_OUT",session);
    return {data:{session,user:session?.user}};
  };
  window.fixtureAuth = { owner, other, set };
  return {auth:{
    getSession:async()=>({data:{session:read()}}),
    onAuthStateChange(fn){callback=fn; return {data:{subscription:{unsubscribe(){}}}};},
    setSession: async (tokens) => {
      if(tokens.access_token!==owner.access_token || tokens.refresh_token!==owner.refresh_token) return {error:{message:"bad"}};
      return set(owner);
    },
    signInWithPassword: async ({email,password}) => email==="owner@example.com" && password==="fixture-password"?set(owner):{error:{message:"Invalid login credentials"}},
    signOut: async () => { throw Error("offline signout"); }
  }};
}};
`;
async function fixture(
  page,
  { signedIn = false, enabled = true, candidateCapabilities = false } = {},
) {
  await stubMobileApp(page);
  await page.route("**/config.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body:
        "window.RENFO_CONFIG=" +
        JSON.stringify({
          SUPABASE_URL: "https://auth.example",
          SUPABASE_PUBLISHABLE_KEY: "public",
          MAPKIT_TOKEN: "fixture",
          FESTIVALS_API_URL: "/api/festivals",
          WEATHER_API_URL: "/api/weather",
          ASSETS_BASE_URL: "",
        }),
    }),
  );
  // The activation proof loads the real checked-in, versioned capability
  // module. Other cases mock only readiness to exercise both states safely.
  if (!candidateCapabilities) {
    await page.route("**/src/lib/account-capabilities.js", (route) =>
      route.fulfill({
        contentType: "application/javascript",
        body:
          "export const accountCapabilities=" +
          JSON.stringify({
            appleWebSignInEnabled: enabled,
            accountDeletionEnabled: enabled,
          }) +
          ";",
      }),
    );
  }
  await page.route(
    "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.2",
    (route) => route.fulfill({ contentType: "application/javascript", body: sdk }),
  );
  await page.route("**/api/profile", (route) => {
    const other = route.request().headers().authorization === "Bearer other-token";
    return route.fulfill({
      json: {
        id: other ? "other" : "owner",
        username: other ? "Other fixture" : "Owner fixture",
        role: "user",
      },
    });
  });
  await page.route("**/api/**", async (route) => {
    if (
      /\/api\/(profile|festivals|weather|account\/delete)(?:\?|$)/.test(
        route.request().url(),
      )
    )
      return route.fallback();
    return route.fulfill({ json: [] });
  });
  if (signedIn)
    await page.addInitScript(() => {
      if (!sessionStorage.getItem("fixture-initialized")) {
        localStorage.setItem(
          "renfo.auth",
          JSON.stringify({
            user: { id: "owner", email: "owner@example.com" },
            access_token: "owner-token",
            refresh_token: "owner-refresh",
          }),
        );
        localStorage.setItem("renfo.favoriteFestivals", "[1]");
        sessionStorage.setItem("fixture-initialized", "yes");
      }
    });
}
// A mock provider document makes the same cross-origin browser navigation as
// a provider redirect, without Playwright WebKit's unsupported fulfill(302).
// It is still driven by the real PKCE authorize URL and callback route.
async function returnFromFixtureApple(route, query) {
  const authorize = new URL(route.request().url());
  expect(authorize.searchParams.get("provider")).toBe("apple");
  expect(authorize.searchParams.get("code_challenge_method")).toBe("s256");
  expect(authorize.searchParams.get("code_challenge")).toMatch(/^[A-Za-z0-9_-]{43}$/);
  const callback = new URL(authorize.searchParams.get("redirect_to"));
  expect(callback.pathname).toBe("/auth/callback");
  expect(callback.origin).toBe(new URL(route.request().frame().page().url()).origin);
  callback.search = query;
  return route.fulfill({
    contentType: "text/html",
    body: `<script>location.replace(${JSON.stringify(callback.href).replaceAll("<", "\\u003c")})</script>`,
  });
}

async function account(page) {
  await page.locator("#accountOpenBtn").click();
  await page.getByRole("button", { name: "Open account", exact: true }).click();
}
test("Apple-enabled candidate PKCE callback is same-origin, scrubbed, and uses the existing account session; cancellation and legacy email still work; deletion available", async ({
  page,
}) => {
  await fixture(page, { candidateCapabilities: true });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  let attempts = 0;
  await page.route("https://auth.example/auth/v1/authorize**", async (route) => {
    const result =
      ++attempts === 1
        ? "?error=access_denied&error_description=PRIVATE_PROVIDER_ERROR"
        : "?code=fixture-code";
    return returnFromFixtureApple(route, result);
  });
  await page.goto("/");
  await account(page);
  await expect(
    page.getByRole("button", { name: "Sign in with Apple", exact: true }),
  ).toBeVisible();
  const artwork = page.locator("#authAppleBtn img:visible");
  await expect(artwork).toHaveCount(1);
  expect(await artwork.evaluate((img) => img.complete && img.naturalWidth === 1080)).toBe(
    true,
  );
  await page.locator("#authAppleBtn").click();
  await expect
    .poll(
      async () => {
        try {
          return await page.locator("#authStatus").textContent({ timeout: 1000 });
        } catch {
          return `No status at ${new URL(page.url()).pathname}`;
        }
      },
      { timeout: 10000 },
    )
    .toBe("Apple sign-in cancelled.");
  await expect(page.locator("#authStatus")).toBeVisible();
  expect(page.url()).not.toContain("error");
  await expect(page.getByText("PRIVATE_PROVIDER_ERROR")).toHaveCount(0);
  await page.locator("#authEmail").fill("owner@example.com");
  await page.locator("#authPassword").fill("incorrect-password");
  await page.locator("#authSubmitBtn").click();
  await expect(page.locator("#authStatus")).toHaveText("Invalid email or password.");
  await page.locator("#authAppleBtn").click();
  await expect(page.locator("#authUserEmail")).toHaveText("owner@example.com");
  await expect(page.locator("#authAppleBtn")).toBeHidden();
  await expect(page.locator("#authDeleteBtn")).toBeVisible();
  expect(errors).toEqual([]);
  expect(page.url()).not.toContain("code=");
  const state = await page.evaluate(() => ({
    keys: Object.keys(sessionStorage).filter((key) => key.startsWith("renfo.apple")),
    exchanged: sessionStorage.getItem("fixture-exchanged"),
    owner: JSON.parse(localStorage.getItem("renfo.auth")).user.id,
  }));
  expect(state).toEqual({ keys: [], exchanged: "yes", owner: "owner" });
});

test("feature readiness off retains ordinary sign-in and does not expose deletion", async ({
  page,
}) => {
  await fixture(page, { enabled: false });
  await page.goto("/");
  await account(page);
  await expect(page.locator("#authAppleBtn")).toBeHidden();
  await page.locator("#authEmail").fill("owner@example.com");
  await page.locator("#authPassword").fill("fixture-password");
  await page.locator("#authSubmitBtn").click();
  await expect(page.locator("#authUserEmail")).toHaveText("owner@example.com");
  await expect(page.locator("#authDeleteBtn")).toBeHidden();
});

for (const width of [390, 1280])
  test(`delete explicit confirmation, cancel, ambiguous retry and local cleanup at ${width}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    await fixture(page, { signedIn: true, candidateCapabilities: true });
    let count = 0;
    let release;
    await page.route("**/api/account/delete", async (route) => {
      expect(route.request().method()).toBe("POST");
      expect(route.request().headers().authorization).toBe("Bearer owner-token");
      expect(route.request().postDataJSON()).toEqual({ confirm: true });
      if (++count === 1) {
        await new Promise((resolve) => {
          release = resolve;
        });
        return route.fulfill({ status: 503, json: { error: "private-server-error" } });
      }
      return route.fulfill({
        json: { ok: true, cleanupPending: true, appleRevocationRequired: true },
      });
    });
    await page.goto("/");
    await account(page);
    await expect(page.locator("#authUserEmail")).toHaveText("owner@example.com");
    await page.locator("#authDeleteBtn").click();
    await expect(page.getByRole("dialog", { name: "Delete Account?" })).toBeVisible();
    await expect(page.locator("#accountDeleteCancel")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator("#accountDeleteConfirm")).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(page.locator("#accountDeleteCancel")).toBeFocused();
    await page.screenshot({ path: testInfo.outputPath("confirm-delete.png") });
    await page.keyboard.press("Escape");
    await expect(page.locator("#authDeleteBtn")).toBeFocused();
    expect(count).toBe(0);
    await page.locator("#authDeleteBtn").click();
    await page.locator("#accountDeleteConfirm").click();
    await expect(page.locator("#accountDeleteConfirm")).toBeDisabled();
    await expect(page.locator("#accountDeleteCancel")).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Delete Account?" })).toBeVisible();
    await expect.poll(() => count).toBe(1);
    release();
    await expect(page.locator("#accountDeleteStatus")).toContainText(
      "could not be confirmed",
    );
    await expect(page.getByText("private-server-error")).toHaveCount(0);
    await page.locator("#accountDeleteConfirm").click();
    await expect(page.locator("#authStatus")).toContainText("Your account was deleted.");
    await expect(page.locator("#authStatus")).toContainText(
      "cleanup is still processing",
    );
    await expect(page.locator("#authStatus")).toContainText("Sign in with Apple");
    expect(count).toBe(2);
    await expect(page.locator("#authEmail")).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("renfo.auth"))).toBeNull();
    expect(
      await page.evaluate(() => localStorage.getItem("renfo.favoriteFestivals")),
    ).toBe("[1]");
    await page.reload();
    await account(page);
    await expect(page.locator("#authEmail")).toBeVisible();
  });

test("owner changes during deletion do not send a new owner's request or disclose prior account", async ({
  page,
}) => {
  await fixture(page, { signedIn: true, candidateCapabilities: true });
  let release,
    count = 0;
  await page.route("**/api/account/delete", async (route) => {
    count++;
    expect(route.request().headers().authorization).toBe("Bearer owner-token");
    await new Promise((resolve) => {
      release = resolve;
    });
    return route.fulfill({
      json: { ok: true, cleanupPending: false, appleRevocationRequired: false },
    });
  });
  await page.goto("/");
  await account(page);
  await page.locator("#authDeleteBtn").click();
  await page.locator("#accountDeleteConfirm").click();
  await expect.poll(() => count).toBe(1);
  await page.evaluate(() => globalThis.fixtureAuth.set(globalThis.fixtureAuth.other));
  await expect(page.locator("#authUserEmail")).toHaveText("other@example.com");
  await expect(page.locator("#accountDeleteDialog")).toBeHidden();
  release();
  await expect(page.locator("#authDeleteBtn")).toBeEnabled();
  await expect(page.locator("#authUserEmail")).toHaveText("other@example.com");
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem("renfo.auth")).user.id),
  ).toBe("other");
  expect(count).toBe(1);
});

test("unsolicited callback is scrubbed and cannot install a session", async ({
  page,
}) => {
  await fixture(page);
  await page.goto("/auth/callback?code=unbound&error_description=PRIVATE_PROVIDER_ERROR");
  await expect(page.locator("#authStatus")).toContainText("couldn’t be confirmed");
  await expect(page.locator("#authEmail")).toBeVisible();
  expect(page.url()).not.toContain("code=");
  expect(await page.evaluate(() => localStorage.getItem("renfo.auth"))).toBeNull();
  expect(
    await page.evaluate(() => sessionStorage.getItem("fixture-exchanged")),
  ).toBeNull();
});

test("a late prior profile is never shown after the account switches", async ({
  page,
}) => {
  await fixture(page, { signedIn: true, candidateCapabilities: true });
  let release,
    oldStarted = false;
  await page.route("**/api/profile", async (route) => {
    const auth = route.request().headers().authorization;
    if (auth === "Bearer owner-token") {
      oldStarted = true;
      await new Promise((resolve) => {
        release = resolve;
      });
      return route.fulfill({
        json: { id: "owner", username: "Stale private owner", role: "admin" },
      });
    }
    expect(auth).toBe("Bearer other-token");
    return route.fulfill({
      json: { id: "other", username: "Other fixture", role: "user" },
    });
  });
  await page.goto("/");
  await account(page);
  await expect.poll(() => oldStarted).toBe(true);
  await page.evaluate(() => globalThis.fixtureAuth.set(globalThis.fixtureAuth.other));
  await expect(page.locator("#authUserEmail")).toHaveText("other@example.com");
  await expect(page.locator("#authHeroName")).toHaveText("Other fixture");
  release();
  await expect(page.locator("#authUserEmail")).toHaveText("other@example.com");
  await expect(page.getByText("Stale private owner", { exact: true })).toHaveCount(0);
  await expect(page.locator("#settingsReviewSection")).toBeHidden();
});

test("expired deletion authorization is not reported as success and cannot retry without reauthorization", async ({
  page,
}) => {
  await fixture(page, { signedIn: true, candidateCapabilities: true });
  let count = 0;
  await page.route("**/api/account/delete", (route) => {
    count++;
    return route.fulfill({ status: 401, json: { message: "private token detail" } });
  });
  await page.goto("/");
  await account(page);
  await page.locator("#authDeleteBtn").click();
  await page.locator("#accountDeleteConfirm").click();
  await expect(page.locator("#accountDeleteStatus")).toContainText(
    "Deletion was not confirmed.",
  );
  await expect(page.locator("#accountDeleteConfirm")).toBeDisabled();
  expect(count).toBe(1);
  await expect(page.getByText("private token detail")).toHaveCount(0);
  await page.locator("#accountDeleteCancel").click();
  await expect(page.locator("#authUserEmail")).toHaveText("owner@example.com");
  await expect(page.locator("#authDeleteBtn")).toBeDisabled();
  await expect(page.locator("#authStatus")).toContainText("Sign in again");
});

test("Apple sign-in resumes the actual Add New Festival entry without any submission", async ({
  page,
}) => {
  await fixture(page);
  await page.route("https://auth.example/auth/v1/authorize**", (route) =>
    returnFromFixtureApple(route, "?code=fixture-code"),
  );
  await page.goto("/");
  await page.locator("#accountOpenBtn").click();
  await page
    .getByRole("button", { name: "Sign in to add a festival", exact: true })
    .click();
  await expect(page.locator("#authAppleBtn")).toBeVisible();
  await page.locator("#authAppleBtn").click();
  await expect(page.locator("#settingsNewFestivalView")).toBeVisible();
  await expect(page.locator("#settingsNewFestivalTitle")).toHaveText("Add New Festival");
});
test("Apple sign-in retains a Guild invitation without joining automatically", async ({
  page,
}) => {
  await fixture(page);
  const token = "00000000-0000-4000-8000-000000000127";
  const calls = [];
  await page.route("**/api/guilds", (route) => {
    const body = route.request().postDataJSON();
    expect(route.request().headers().authorization).toBe("Bearer owner-token");
    if (body.op === "own_badge") return route.fulfill({ json: { badge: null } });
    calls.push(body.op);
    if (body.op === "list")
      return route.fulfill({ json: { guilds: [], invites: [], hasMoreGuilds: false } });
    if (body.op === "preview_link") {
      expect(body.token).toBe(token);
      return route.fulfill({
        json: {
          invite: {
            id: "00000000-0000-4000-8000-000000000128",
            name: "Fixture Travelers",
            description: "Private",
            expiresAt: "2027-01-01T00:00:00Z",
          },
        },
      });
    }
    throw Error("Unexpected Guild mutation");
  });
  await page.route("**/api/friends", (route) =>
    route.fulfill({ json: { enabled: false } }),
  );
  await page.route("**/api/guild-directory", (route) =>
    route.fulfill({ json: { items: [], hasMore: false, discoverable: false } }),
  );
  await page.route("https://auth.example/auth/v1/authorize**", (route) =>
    returnFromFixtureApple(route, "?code=fixture-code"),
  );
  await page.goto("/#guild=" + token);
  await expect(
    page.locator("#friendsModal").getByRole("heading", { name: "Sign In" }),
  ).toBeVisible();
  await page.locator("#socialBackBtn").click();
  await account(page);
  await page.locator("#authAppleBtn").click();
  const dialog = page.locator("#authDialog");
  await expect(dialog).toHaveAttribute("aria-label", "Join by Invitation");
  await expect(dialog.getByLabel("Invitation code")).toHaveValue(token);
  expect(calls).toEqual(["list"]);
  await dialog.getByRole("button", { name: "Preview Invitation" }).click();
  await expect(dialog.getByRole("heading", { name: "Fixture Travelers" })).toBeVisible();
  expect(calls).toEqual(["list", "preview_link"]);
});

test("official Apple control is self-hosted, visible and accessible in both mobile appearances", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixture(page);
  await page.goto("/");
  await page.locator("#accountOpenBtn").click();
  for (const theme of ["Light", "Dark"]) {
    await page.getByRole("button", { name: /^App theme:/ }).click();
    await page.getByRole("menuitemradio", { name: theme, exact: true }).click();
    await expect(page.getByRole("menu", { name: "App theme" })).toBeHidden();
    await expect(page.locator("html")).toHaveAttribute(
      "data-effective-theme",
      theme.toLowerCase(),
    );
    // Reopen from the persisted appearance so screenshot evidence excludes
    // the native popup's exit-morph rather than changing its rendering.
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute(
      "data-effective-theme",
      theme.toLowerCase(),
    );
    await account(page);
    const button = page.getByRole("button", { name: "Sign in with Apple", exact: true });
    await expect(button).toBeVisible();
    const art = button.locator("img:visible");
    await expect(art).toHaveCount(1);
    await expect(art).toHaveAttribute(
      "src",
      theme === "Light"
        ? "/assets/images/sign-in-with-apple-black.png"
        : "/assets/images/sign-in-with-apple-white.png",
    );
    await expect
      .poll(() => art.evaluate((img) => img.complete && img.naturalWidth === 1080))
      .toBe(true);
    const box = await button.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(48);
    expect(box.width).toBeLessThanOrEqual(390);
    await page.screenshot({
      path: testInfo.outputPath(`apple-${theme.toLowerCase()}.png`),
    });
    await page.locator("#settingsAccountBackBtn").click();
  }
});

test("interrupted deletion is never claimed complete; a clean receipt needs no Apple revocation action", async ({
  page,
}) => {
  await fixture(page, { signedIn: true, candidateCapabilities: true });
  let writes = 0;
  await page.route("**/api/account/delete", (route) => {
    expect(route.request().headers().authorization).toBe("Bearer owner-token");
    expect(route.request().postDataJSON()).toEqual({ confirm: true });
    if (++writes === 1) return route.abort("internetdisconnected");
    return route.fulfill({
      json: { ok: true, cleanupPending: false, appleRevocationRequired: false },
    });
  });
  await page.goto("/");
  await account(page);
  await page.locator("#authDeleteBtn").click();
  await page.locator("#accountDeleteConfirm").click();
  await expect(page.locator("#accountDeleteStatus")).toContainText(
    "could not be confirmed",
  );
  await expect(page.locator("#authUserEmail")).toHaveText("owner@example.com");
  expect(writes).toBe(1);
  await page.getByRole("button", { name: "Retry Delete Account", exact: true }).click();
  await expect(page.locator("#authStatus")).toHaveText("Your account was deleted.");
  await expect(page.locator("#authEmail")).toBeVisible();
  expect(writes).toBe(2);
  expect(await page.evaluate(() => localStorage.getItem("renfo.auth"))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem("renfo.favoriteFestivals"))).toBe(
    "[1]",
  );
});
