import {
  buildSupabaseTableUrl,
  buildSupabaseProfileByIdUrl,
  buildSupabaseUserAuthHeaders,
  getSupabasePublicApiKey,
} from "../lib/supabase.js";

function usernameConflict(body) {
  return body?.code === "23505" && /username/i.test(`${body.message} ${body.details}`);
}

async function profileRequest(env, accessToken, url, method = "GET", payload, prefer) {
  if (method === "PATCH") {
    url = new URL(url);
    url.searchParams.delete("limit");
  }
  const headers = buildSupabaseUserAuthHeaders(getSupabasePublicApiKey(env), accessToken);
  if (payload !== undefined) headers.set("Content-Type", "application/json");
  if (prefer) headers.set("Prefer", prefer);
  const response = await fetch(url, {
    method,
    headers,
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const text = await response.text();
  const body = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const error = new Error(
      usernameConflict(body)
        ? "That username is already taken."
        : "Could not update your profile.",
    );
    error.status = usernameConflict(body) ? 409 : 502;
    throw error;
  }
  return Array.isArray(body) ? (body[0] ?? null) : body;
}

export function readProfile(env, accessToken, user) {
  return profileRequest(env, accessToken, buildSupabaseProfileByIdUrl(env, user.id));
}

export async function initializeProfile(env, accessToken, user) {
  const url = buildSupabaseTableUrl(env, "profiles");
  url.searchParams.set("on_conflict", "id");
  const email = String(user.email ?? "")
    .trim()
    .toLowerCase();
  await profileRequest(
    env,
    accessToken,
    url,
    "POST",
    { id: user.id, ...(email ? { email } : {}) },
    "resolution=merge-duplicates,return=minimal",
  );
  const profile = await readProfile(env, accessToken, user);
  if (String(profile?.username ?? "").trim()) return profile;
  const metadata = user.user_metadata ?? {};
  const username = [
    metadata.username,
    metadata.display_name,
    metadata.name,
    email.includes("@") ? email.split("@")[0] : "",
  ]
    .map((value) => String(value ?? "").trim())
    .find(Boolean);
  if (!username) return profile;
  try {
    // A concurrent explicit edit takes precedence over this automatic default.
    const updateUrl = buildSupabaseProfileByIdUrl(env, user.id);
    const target = new URL(updateUrl);
    target.searchParams.set("or", "(username.is.null,username.eq.)");
    await profileRequest(
      env,
      accessToken,
      target,
      "PATCH",
      { username },
      "return=minimal",
    );
  } catch (error) {
    if (error.status !== 409) throw error;
  }
  return readProfile(env, accessToken, user);
}

export async function updateProfile(env, accessToken, user, updates) {
  const username = typeof updates?.username === "string" ? updates.username.trim() : "";
  if (!username) {
    const error = new Error("Username cannot be empty.");
    error.status = 400;
    throw error;
  }
  // Only username is writable. Identity, email, and role come from trusted sources.
  return profileRequest(
    env,
    accessToken,
    buildSupabaseProfileByIdUrl(env, user.id),
    "PATCH",
    { username },
    "return=representation",
  );
}
