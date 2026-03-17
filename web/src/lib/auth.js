// @ts-check

/** @typedef {import("@supabase/supabase-js").Session | null} Session */

let authClient = null;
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

function getUserMetadataString(user, ...keys) {
  for (const key of keys) {
    const value = String(user?.user_metadata?.[key] ?? "").trim();
    if (value) return value;
  }
  return "";
}

function deriveProfileUsername(user) {
  const explicit = getUserMetadataString(user, "username", "display_name", "name");
  if (explicit) return explicit;

  const email = String(user?.email ?? "").trim();
  if (!email.includes("@")) return "";
  return email.split("@")[0].trim();
}

function isUniqueViolation(error) {
  return String(error?.code ?? "").trim() === "23505";
}

function isUsernameConflictError(error) {
  if (!isUniqueViolation(error)) return false;
  const details = `${error?.message ?? ""} ${error?.details ?? ""}`.toLowerCase();
  return details.includes("username");
}

async function ensureProfile(user) {
  const client = getAuthClient();
  if (!client || !user?.id) return;

  const email = normalizeEmail(user.email);
  const payload = {
    id: user.id,
    ...(email ? { email } : {}),
  };

  const { error: upsertError } = await client.from("profiles").upsert(payload, {
    onConflict: "id",
  });
  if (upsertError) throw upsertError;

  const username = deriveProfileUsername(user);
  if (!username) return;

  const { data: profile, error: profileError } = await client
    .from("profiles")
    .select("username")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) throw profileError;

  const currentUsername = String(profile?.username ?? "").trim();
  if (currentUsername) return;

  const { error: usernameError } = await client
    .from("profiles")
    .update({ username })
    .eq("id", user.id);

  // Do not block sign-in/signup when the auto-derived username is already taken.
  if (usernameError && !isUsernameConflictError(usernameError)) {
    throw usernameError;
  }
}

async function getCurrentSession() {
  const client = getAuthClient();
  if (!client) return null;

  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  return data.session ?? null;
}

async function getCurrentProfile() {
  const client = getAuthClient();
  if (!client) return null;

  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw sessionError;

  const userId = String(sessionData?.session?.user?.id ?? "").trim();
  if (!userId) return null;

  const { data, error } = await client
    .from("profiles")
    .select("id, username, email, role")
    .eq("id", userId)
    .maybeSingle();

  if (error) throw error;
  return data ?? null;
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
    if (session?.user && PROFILE_SYNC_EVENTS.has(normalizedEvent)) {
      ensureProfile(session.user).catch((error) => {
        console.error("Failed to ensure auth profile.", error);
      });
    }
    callback(session);
  });

  return data.subscription;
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
    await ensureProfile(data.user);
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

async function updateCurrentProfile(updates) {
  const client = getAuthClient();
  if (!client) {
    throw new Error("Supabase Auth is not configured in config.js.");
  }

  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw sessionError;

  const userId = String(sessionData?.session?.user?.id ?? "").trim();
  if (!userId) {
    throw new Error("Sign in again before updating your account.");
  }

  const payload = {};
  const username = String(updates?.username ?? "").trim();
  if ("username" in Object(updates ?? {})) {
    if (!username) {
      throw new Error("Username cannot be empty.");
    }
    payload.username = username;
  }

  const { data, error } = await client
    .from("profiles")
    .update(payload)
    .eq("id", userId)
    .select("id, username, email, role")
    .single();

  if (error) {
    if (isUsernameConflictError(error)) {
      throw new Error("That username is already taken.");
    }
    throw error;
  }
  return data;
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
};
