import { accountCapabilities } from "./account-capabilities.js";
import * as accountAuth from "./auth.js";

const INTENT_KEY = "renfo.apple.intent";
const OAUTH_KEY = "renfo.apple.pkce";
const TTL = 10 * 60 * 1000;
const CALLBACK = "/auth/callback";
const ORIGINS = new Set(["https://web.renfo.app", "https://dev.renfo.app"]);

export function appleWebSignInEnabled() {
  return accountCapabilities.appleWebSignInEnabled === true && Boolean(callbackUrl());
}

export function accountDeletionEnabled() {
  return accountCapabilities.accountDeletionEnabled === true;
}

function callbackUrl() {
  const { origin, hostname } = window.location;
  if (
    !ORIGINS.has(origin) &&
    !(import.meta.env.DEV && ["localhost", "127.0.0.1"].includes(hostname))
  )
    return null;
  return origin + CALLBACK;
}

function cleanIntent(raw) {
  const route = ["new-festival", "submissions"].includes(raw?.route)
    ? raw.route
    : "account";
  const guild = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(raw?.guild || "")
    ? raw.guild
    : "";
  const meetup = /^[0-9a-f]{32}$/i.test(raw?.meetup || "") ? raw.meetup : "";
  const path = /^\/f\/[a-z0-9-]+\/?$/i.test(raw?.path || "") ? raw.path : "/";
  return { route, guild, meetup, path };
}

export function cancelAppleSignIn() {
  for (const key of [
    INTENT_KEY,
    OAUTH_KEY,
    OAUTH_KEY + "-code-verifier",
    OAUTH_KEY + "-user",
  ]) {
    try {
      window.sessionStorage.removeItem(key);
    } catch {
      /* storage denied */
    }
  }
}

function appleClient() {
  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = window.RENFO_CONFIG;
  // Only the verifier survives navigation in this tab. OAuth session tokens are
  // transferred to the one normal persistent client and never kept separately.
  const transient = new Map();
  const storage = {
    getItem(key) {
      return key === OAUTH_KEY + "-code-verifier"
        ? window.sessionStorage.getItem(key)
        : (transient.get(key) ?? null);
    },
    setItem(key, value) {
      if (key === OAUTH_KEY + "-code-verifier") window.sessionStorage.setItem(key, value);
      else transient.set(key, value);
    },
    removeItem(key) {
      if (key === OAUTH_KEY + "-code-verifier") window.sessionStorage.removeItem(key);
      else transient.delete(key);
    },
  };
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      flowType: "pkce",
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: true,
      storageKey: OAUTH_KEY,
      storage,
    },
  });
  // Do not sign out this temporary SDK client: after exchange it represents
  // the same token pair that is handed to the normal persistent client.
  return {
    client,
    dispose() {
      transient.clear();
      void Promise.resolve(client.auth.stopAutoRefresh?.()).catch(() => {});
    },
  };
}

export async function beginAppleSignIn(intent) {
  if (window.navigator?.onLine === false)
    throw new Error("Apple sign-in requires an internet connection.");
  const redirectTo = callbackUrl();
  if (
    !appleWebSignInEnabled() ||
    !redirectTo ||
    (await accountAuth.getCurrentSession())?.user
  )
    throw new Error("Apple sign-in is unavailable.");
  cancelAppleSignIn();
  let oauth;
  try {
    window.sessionStorage.setItem(
      INTENT_KEY,
      JSON.stringify({
        ...cleanIntent(intent),
        created: Date.now(),
        origin: window.location.origin,
      }),
    );
    oauth = appleClient();
    const { data, error } = await oauth.client.auth.signInWithOAuth({
      provider: "apple",
      options: { redirectTo, skipBrowserRedirect: true },
    });
    if (error || !data?.url) throw new Error("Apple sign-in could not start.");
    const target = new URL(data.url);
    const authOrigin = new URL(window.RENFO_CONFIG.SUPABASE_URL).origin;
    if (
      target.origin !== authOrigin ||
      target.pathname !== "/auth/v1/authorize" ||
      target.searchParams.get("provider") !== "apple" ||
      target.searchParams.get("redirect_to") !== redirectTo ||
      target.searchParams.get("code_challenge_method") !== "s256" ||
      !/^[A-Za-z0-9_-]{43}$/.test(target.searchParams.get("code_challenge") || "") ||
      target.username ||
      target.password ||
      target.hash
    )
      throw new Error("Apple sign-in could not start.");
    // An unavailable verifier would silently downgrade or break PKCE. Refuse.
    if (!window.sessionStorage.getItem(OAUTH_KEY + "-code-verifier"))
      throw new Error("Apple sign-in could not start.");
    window.location.assign(target.href);
  } catch {
    cancelAppleSignIn();
    throw new Error("Apple sign-in could not start. Try again or use email.");
  } finally {
    oauth?.dispose();
  }
}

export async function finishAppleSignIn(callback) {
  let intent = null;
  let outcome = "error";
  let oauth;
  try {
    const stored = JSON.parse(window.sessionStorage.getItem(INTENT_KEY) || "null");
    if (
      !appleWebSignInEnabled() ||
      !stored ||
      stored.origin !== window.location.origin ||
      !Number.isFinite(stored.created) ||
      Date.now() - stored.created < 0 ||
      Date.now() - stored.created > TTL ||
      !window.sessionStorage.getItem(OAUTH_KEY + "-code-verifier")
    )
      return { outcome, intent };
    intent = cleanIntent(stored);
    // Do not overwrite another account that signed in while Apple was open.
    if ((await accountAuth.getCurrentSession())?.user) return { outcome, intent: null };
    if (callback.cancelled) return { outcome: "cancelled", intent };
    if (
      callback.failed ||
      typeof callback.code !== "string" ||
      !callback.code ||
      callback.code.length > 512
    )
      return { outcome, intent };
    oauth = appleClient();
    const { data, error } = await oauth.client.auth.exchangeCodeForSession(callback.code);
    const session = data?.session;
    if (
      error ||
      !session?.access_token ||
      !session?.refresh_token ||
      !session.user?.id ||
      (await accountAuth.getCurrentSession())?.user
    )
      return { outcome, intent: null };
    const normal = await accountAuth.getAuthClient().auth.setSession({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
    });
    if (normal.error || normal.data?.session?.user?.id !== session.user.id)
      return { outcome, intent: null };
    outcome = "success";
    return { outcome, intent };
  } catch {
    return { outcome, intent };
  } finally {
    oauth?.dispose();
    cancelAppleSignIn();
  }
}

// Only the session belonging to the explicitly confirmed owner can authorize this request.
export async function deleteAccount(expectedOwner, stillCurrent) {
  const session = await accountAuth.getCurrentSession().catch(() => null);
  if (
    !expectedOwner ||
    session?.user?.id !== expectedOwner ||
    !session?.access_token ||
    !stillCurrent()
  )
    return { outcome: "unauthorized" };
  try {
    const response = await fetch("/api/account/delete", {
      method: "POST",
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ confirm: true }),
      signal: AbortSignal.timeout(30000),
    });
    if (response.status === 401) return { outcome: "unauthorized" };
    if (response.status === 400 || response.status === 405)
      return { outcome: "rejected" };
    if (!response.ok) return { outcome: "uncertain" };
    const result = await response.json();
    if (
      result?.ok !== true ||
      typeof result.cleanupPending !== "boolean" ||
      typeof result.appleRevocationRequired !== "boolean"
    )
      return { outcome: "uncertain" };
    return {
      outcome: "confirmed",
      cleanupPending: result.cleanupPending,
      appleRevocationRequired: result.appleRevocationRequired,
    };
  } catch {
    return { outcome: "uncertain" };
  }
}
