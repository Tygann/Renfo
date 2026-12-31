import { afterEach, beforeEach, expect, it, vi } from "vitest";
const owner = {
  access_token: "owner-token",
  refresh_token: "owner-refresh",
  user: { id: "owner" },
};
let current, normal, oauth, assign, actions, storage;
beforeEach(async () => {
  vi.resetModules();
  current = null;
  storage = new Map();
  assign = vi.fn();
  normal = {
    getSession: vi.fn(async () => ({ data: { session: current } })),
    setSession: vi.fn(async () => ({ data: { session: (current = owner) } })),
    signOut: vi.fn(),
  };
  oauth = {
    signInWithOAuth: vi.fn(async () => {
      storage.set("renfo.apple.pkce-code-verifier", "verifier");
      return {
        data: {
          url: "https://auth.example/auth/v1/authorize?provider=apple&redirect_to=https%3A%2F%2Fdev.renfo.app%2Fauth%2Fcallback&code_challenge_method=s256&code_challenge=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        },
      };
    }),
    exchangeCodeForSession: vi.fn(async () => ({ data: { session: owner } })),
  };
  vi.stubGlobal("window", {
    location: { origin: "https://dev.renfo.app", hostname: "dev.renfo.app", assign },
    RENFO_CONFIG: {
      SUPABASE_URL: "https://auth.example",
      SUPABASE_PUBLISHABLE_KEY: "public",
    },
    sessionStorage: {
      setItem: (key, value) => storage.set(key, value),
      getItem: (key) => storage.get(key) ?? null,
      removeItem: (key) => storage.delete(key),
    },
    supabase: {
      createClient: vi.fn((_url, _key, options) => ({
        auth: options.auth.flowType === "pkce" ? oauth : normal,
      })),
    },
  });
  actions = await import("../../src/lib/account-actions.js");
});
afterEach(() => vi.unstubAllGlobals());

it("uses a tab-bound PKCE verifier and a single persistent legacy client", async () => {
  await actions.beginAppleSignIn({ route: "submissions", path: "/f/test-fair" });
  expect(assign).toHaveBeenCalledTimes(1);
  expect(oauth.signInWithOAuth).toHaveBeenCalledWith({
    provider: "apple",
    options: {
      redirectTo: "https://dev.renfo.app/auth/callback",
      skipBrowserRedirect: true,
    },
  });
  const params = globalThis.window.supabase.createClient.mock.calls[1][2].auth;
  expect(params).toMatchObject({
    flowType: "pkce",
    autoRefreshToken: false,
    detectSessionInUrl: false,
    persistSession: true,
  });
  params.storage.setItem("renfo.apple.pkce", "session-should-not-persist");
  expect(storage.has("renfo.apple.pkce")).toBe(false);
  oauth.exchangeCodeForSession.mockImplementationOnce(async () => {
    const transient =
      globalThis.window.supabase.createClient.mock.calls.at(-1)[2].auth.storage;
    transient.setItem("renfo.apple.pkce", JSON.stringify(owner));
    return { data: { session: owner } };
  });
  const result = await actions.finishAppleSignIn({ code: "one-time-code" });
  expect(result).toMatchObject({
    outcome: "success",
    intent: { route: "submissions", path: "/f/test-fair" },
  });
  expect(oauth.exchangeCodeForSession).toHaveBeenCalledWith("one-time-code");
  expect(normal.setSession).toHaveBeenCalledWith({
    access_token: "owner-token",
    refresh_token: "owner-refresh",
  });
  expect(storage.size).toBe(0);
  const exchangedStorage =
    globalThis.window.supabase.createClient.mock.calls.at(-1)[2].auth.storage;
  expect(exchangedStorage.getItem("renfo.apple.pkce")).toBeNull();
  expect(await actions.finishAppleSignIn({ code: "one-time-code" })).toMatchObject({
    outcome: "error",
  });
  expect(oauth.exchangeCodeForSession).toHaveBeenCalledTimes(1);
});

it("rejects foreign redirects, stale or unsolicited callbacks and changed account", async () => {
  expect(await actions.finishAppleSignIn({ code: "unbound" })).toMatchObject({
    outcome: "error",
  });
  await actions.beginAppleSignIn({
    route: "https://evil.example",
    path: "//evil.example",
  });
  let intent = JSON.parse(storage.get("renfo.apple.intent"));
  expect(intent).toMatchObject({ route: "account", path: "/" });
  intent.created -= 60 * 60 * 1000;
  storage.set("renfo.apple.intent", JSON.stringify(intent));
  expect(await actions.finishAppleSignIn({ code: "expired" })).toMatchObject({
    outcome: "error",
  });
  await actions.beginAppleSignIn({});
  current = owner;
  expect(await actions.finishAppleSignIn({ code: "changed-account" })).toMatchObject({
    outcome: "error",
  });
  expect(oauth.exchangeCodeForSession).not.toHaveBeenCalled();
  current = null;
  oauth.signInWithOAuth.mockResolvedValueOnce({ data: { url: "https://evil.example" } });
  await expect(actions.beginAppleSignIn({})).rejects.toThrow("could not start");
  expect(assign).toHaveBeenCalledTimes(2);
});

it("cleans up cancelled Apple intent without exposing provider errors or tokens", async () => {
  await actions.beginAppleSignIn({ guild: "11111111-1111-1111-1111-111111111111" });
  expect(
    await actions.finishAppleSignIn({ cancelled: true, code: "do-not-exchange" }),
  ).toMatchObject({
    outcome: "cancelled",
    intent: { guild: "11111111-1111-1111-1111-111111111111" },
  });
  expect(oauth.exchangeCodeForSession).not.toHaveBeenCalled();
  expect(storage.size).toBe(0);
});

it("sends a confirmed exact actor-derived delete request, validates receipt and retries ambiguity", async () => {
  current = owner;
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response("unavailable", { status: 503 }))
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({ ok: true, cleanupPending: true, appleRevocationRequired: true }),
      ),
    );
  vi.stubGlobal("fetch", fetch);
  expect(await actions.deleteAccount("other", () => true)).toEqual({
    outcome: "unauthorized",
  });
  expect(await actions.deleteAccount("owner", () => false)).toEqual({
    outcome: "unauthorized",
  });
  expect(fetch).not.toHaveBeenCalled();
  expect(await actions.deleteAccount("owner", () => true)).toEqual({
    outcome: "uncertain",
  });
  expect(await actions.deleteAccount("owner", () => true)).toEqual({
    outcome: "confirmed",
    cleanupPending: true,
    appleRevocationRequired: true,
  });
  for (const [url, options] of fetch.mock.calls) {
    expect(url).toBe("/api/account/delete");
    expect(options).toMatchObject({
      method: "POST",
      cache: "no-store",
      headers: {
        Authorization: "Bearer owner-token",
        "Content-Type": "application/json",
      },
      body: '{"confirm":true}',
    });
  }
});

it("treats malformed confirmation as uncertain and expired access as unauthorized", async () => {
  current = owner;
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(new Response('{"ok":true}'))
      .mockResolvedValueOnce(new Response(null, { status: 401 })),
  );
  expect(await actions.deleteAccount("owner", () => true)).toEqual({
    outcome: "uncertain",
  });
  expect(await actions.deleteAccount("owner", () => true)).toEqual({
    outcome: "unauthorized",
  });
});

it("allows only the actual Renfo app domains for Apple", () => {
  globalThis.window.location = {
    origin: "https://web.renfo.app",
    hostname: "web.renfo.app",
  };
  expect(actions.appleWebSignInEnabled()).toBe(true);
  globalThis.window.location = {
    origin: "https://www.renfo.app",
    hostname: "www.renfo.app",
  };
  expect(actions.appleWebSignInEnabled()).toBe(false);
  globalThis.window.location = {
    origin: "https://dev.renfo.app.evil.example",
    hostname: "dev.renfo.app.evil.example",
  };
  expect(actions.appleWebSignInEnabled()).toBe(false);
});
