import { requestAuthenticatedJson } from "./authenticated-request.js";
// @ts-check

/** @typedef {import("@supabase/supabase-js").Session | null} Session */

let authClient = null;
const deletedOwners = new Set();
const PROFILE_SYNC_EVENTS = new Set(["SIGNED_IN", "USER_UPDATED"]);

function normalizeEmail(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

function getAuthConfig() {
  return {
    url: String(window.RENFO_CONFIG?.SUPABASE_URL ?? "").trim(),
    publishableKey: String(window.RENFO_CONFIG?.SUPABASE_PUBLISHABLE_KEY ?? "").trim(),
  };
}

function isAuthConfigured() {
  const { url, publishableKey } = getAuthConfig();
  return Boolean(url && publishableKey);
}

function getAuthClient() {
  if (authClient) return authClient;
  if (!isAuthConfigured()) return null;
  if (typeof window.supabase?.createClient !== "function") return null;

  const { url, publishableKey } = getAuthConfig();
  authClient = window.supabase.createClient(url, publishableKey, {
    auth: {
      autoRefreshToken: true,
      detectSessionInUrl: true,
      persistSession: true,
      storageKey: "renfo.auth",
    },
  });
  return authClient;
}

const profileInitializations = new Map();
async function profileRequest(method = "GET", body, session) {
  const currentSession = session ?? (await getCurrentSession());
  return requestAuthenticatedJson({
    getAccessToken: async () => currentSession?.access_token,
    missingTokenMessage: "Sign in again before updating your account.",
    url: "/api/profile",
    method,
    body,
    errorMessage: "Profile request failed with status",
  });
}
async function ensureProfile(user, session) {
  if (!user?.id) return;
  const currentSession = session ?? (await getCurrentSession());
  if (!currentSession?.access_token || currentSession.user?.id !== user.id) return;
  const key = currentSession.access_token;
  if (!profileInitializations.has(key)) {
    const pending = profileRequest("POST", undefined, currentSession).finally(() =>
      profileInitializations.delete(key),
    );
    profileInitializations.set(key, pending);
  }
  return profileInitializations.get(key);
}

async function getCurrentSession() {
  const client = getAuthClient();
  if (!client) return null;

  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  return deletedOwners.has(data.session?.user?.id) ? null : (data.session ?? null);
}

async function getCurrentProfile(expectedOwner) {
  const session = await getCurrentSession();
  if (!session?.user || (expectedOwner && session.user.id !== expectedOwner)) return null;
  const pending = profileInitializations.get(session.access_token);
  if (pending) return pending;
  const profile = await profileRequest("GET", undefined, session);
  return profile ?? ensureProfile(session.user, session);
}

function onAuthStateChange(callback) {
  const client = getAuthClient();
  if (!client) {
    return {
      unsubscribe() {},
    };
  }

  const { data } = client.auth.onAuthStateChange((event, session) => {
    const normalizedEvent = String(event ?? "")
      .trim()
      .toUpperCase();
    if (deletedOwners.has(session?.user?.id)) return;
    if (session?.user && PROFILE_SYNC_EVENTS.has(normalizedEvent)) {
      ensureProfile(session.user, session).catch((error) => {
        console.error("Failed to ensure auth profile.", error);
      });
    }
    callback(session);
  });

  const storageChange = (event) => {
    if (event.key !== "renfo.auth" || event.newValue !== null || !event.oldValue) return;
    try {
      const formerOwner = JSON.parse(event.oldValue)?.user?.id;
      const current = JSON.parse(window.localStorage.getItem("renfo.auth") || "null");
      if (formerOwner && !current) callback(null);
    } catch {
      /* inaccessible storage */
    }
  };
  window.addEventListener?.("storage", storageChange);
  return {
    unsubscribe() {
      window.removeEventListener?.("storage", storageChange);
      data.subscription.unsubscribe();
    },
  };
}

function getAuthRedirectUrl() {
  return `${window.location.origin}${window.location.pathname}${window.location.search}`;
}

async function signUpWithPassword({ email, password, displayName = "" }) {
  const client = getAuthClient();
  if (!client) {
    throw new Error("Supabase Auth is not configured in config.js.");
  }

  const normalizedEmail = normalizeEmail(email);
  const trimmedDisplayName = String(displayName ?? "").trim();
  const { data, error } = await client.auth.signUp({
    email: normalizedEmail,
    password,
    options: {
      emailRedirectTo: getAuthRedirectUrl(),
      ...(trimmedDisplayName
        ? {
            data: {
              display_name: trimmedDisplayName,
              username: trimmedDisplayName,
            },
          }
        : {}),
    },
  });
  if (error) throw error;

  if (data.user && data.session) {
    await ensureProfile(data.user, data.session);
  }

  return data;
}

async function signInWithPassword({ email, password }) {
  const client = getAuthClient();
  if (!client) {
    throw new Error("Supabase Auth is not configured in config.js.");
  }

  const { data, error } = await client.auth.signInWithPassword({
    email: normalizeEmail(email),
    password,
  });
  if (error) throw error;

  if (data.user) {
    await ensureProfile(data.user);
  }

  return data;
}

async function signOut() {
  const client = getAuthClient();
  if (!client) return;

  const { error } = await client.auth.signOut();
  if (error) throw error;
}

// Delete only the revoked owner's persisted auth state. A network sign-out
// failure must not resurrect a confirmed deleted account or touch a new owner.
export function discardDeletedAccount(expectedOwner, clearUnscoped = true) {
  if (!expectedOwner) return;
  deletedOwners.add(expectedOwner);
  // The server already deleted/revoked this owner. Remove local session directly:
  // a second SDK logout can race a new account in another tab or fail offline.
  try {
    const key = "renfo.auth";
    const stored = JSON.parse(window.localStorage.getItem(key) || "null");
    if (stored?.user?.id === expectedOwner) {
      window.localStorage.removeItem(key);
      window.localStorage.removeItem(key + "-code-verifier");
      window.localStorage.removeItem(key + "-user");
    }
  } catch {
    /* unavailable storage cannot be cleared */
  }
  try {
    const storage = window.sessionStorage;
    for (const key of Object.keys(storage)) {
      if (
        key.startsWith(`renfo.editReceipt.${expectedOwner}.`) ||
        key.startsWith(`renfo.inlineSchedule.${expectedOwner}.`) ||
        (clearUnscoped && key.startsWith("renfo.schedule.retry."))
      )
        storage.removeItem(key);
    }
  } catch {
    /* no session storage */
  }
}

async function updateCurrentProfile(updates) {
  return profileRequest("PATCH", { username: updates?.username });
}

export async function updateCurrentAvatar(file) {
  const session = await getCurrentSession();
  const body = file ? new FormData() : undefined;
  if (body) body.set("avatar", file, "avatar.png");
  return requestAuthenticatedJson({
    getAccessToken: async () => session?.access_token,
    missingTokenMessage: "Sign in again before updating your avatar.",
    url: "/api/profile/avatar",
    method: file ? "POST" : "DELETE",
    body,
    errorMessage: "Could not update your avatar",
  });
}

async function updateCurrentAuthAttributes(attributes, expectedUserId) {
  const client = getAuthClient();
  const session = await getCurrentSession();
  if (!client || !session?.user || session.user.id !== expectedUserId) {
    throw new Error("Sign in again before updating your account.");
  }
  const { data, error } = await client.auth.updateUser(attributes);
  if (error) throw error;
  return data?.user;
}

async function updateCurrentPassword(password, expectedUserId) {
  return updateCurrentAuthAttributes({ password }, expectedUserId);
}

async function updateCurrentEmail(email, expectedUserId) {
  return updateCurrentAuthAttributes({ email: normalizeEmail(email) }, expectedUserId);
}

export {
  ensureProfile,
  getAuthClient,
  getCurrentProfile,
  getCurrentSession,
  isAuthConfigured,
  onAuthStateChange,
  signInWithPassword,
  signOut,
  signUpWithPassword,
  updateCurrentProfile,
  updateCurrentPassword,
  updateCurrentEmail,
};
