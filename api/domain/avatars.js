import { buildSupabaseAdminHeaders, buildSupabaseTableUrl } from "../lib/supabase.js";

const keyFor = (userId) => `profile-avatars/${userId}.webp`;
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

export async function avatarProfile(env, profile) {
  if (!profile || !env.FESTIVAL_ASSETS_PUBLIC) return profile;
  const object = await env.FESTIVAL_ASSETS_PUBLIC.head(keyFor(profile.id));
  return { ...profile, avatar_url: object ? `/api/avatars/${profile.id}?v=${object.etag}` : null };
}

export async function saveAvatar(env, userId, file, verifyOwner) {
  if (!env.FESTIVAL_ASSETS_PUBLIC || !env.IMAGES) {
    throw Object.assign(new Error("Avatar uploads are unavailable. Please try again later."), { status: 503 });
  }
  if (!file || typeof file.stream !== "function" || !file.size || file.size > MAX_AVATAR_BYTES ||
      !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw Object.assign(new Error("Choose a JPEG, PNG, or WebP image up to 5 MB."), { status: 400 });
  }
  let image;
  try {
    image = (await env.IMAGES.input(file.stream())
      .transform({ width: 256, height: 256, fit: "cover" })
      .output({ format: "image/webp", quality: 85, anim: false })).response();
  } catch {
    throw Object.assign(new Error("That image could not be read. Choose another image."), { status: 400 });
  }
  // Recheck after potentially long image decoding, then again after the
  // write. An account deleted while a slow upload was in flight must not
  // recreate its avatar after the durable cleanup sweeps have finished.
  if (verifyOwner && !await verifyOwner()) throw Object.assign(new Error("Account unavailable."), { status: 401 });
  await env.FESTIVAL_ASSETS_PUBLIC.put(keyFor(userId), image.body, {
    httpMetadata: { contentType: "image/webp" },
  });
  if (verifyOwner && !await verifyOwner()) {
    await env.FESTIVAL_ASSETS_PUBLIC.delete(keyFor(userId));
    throw Object.assign(new Error("Account unavailable."), { status: 401 });
  }
}

export async function removeAvatar(env, userId) {
  if (!env.FESTIVAL_ASSETS_PUBLIC) throw Object.assign(new Error("Avatar storage is unavailable."), { status: 503 });
  await env.FESTIVAL_ASSETS_PUBLIC.delete(keyFor(userId));
}

export async function avatarOwnerExists(env, userId) {
  const url = buildSupabaseTableUrl(env, "profiles");
  url.searchParams.set("select", "id");
  url.searchParams.set("id", "eq." + userId);
  url.searchParams.set("limit", "1");
  const response = await fetch(url, { headers: buildSupabaseAdminHeaders(env) });
  if (!response.ok) throw new Error("Avatar owner verification unavailable");
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error("Avatar owner verification unavailable");
  return rows.some(row => row?.id === userId);
}

export async function readAvatar(env, userId, corsHeaders) {
  const headers = { ...corsHeaders, "Content-Type": "image/webp", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  // Do not serve a deleted user's orphaned public avatar while the durable
  // R2 queue catches up. Fail closed if the profile check cannot complete.
  try {
    const object = await env.FESTIVAL_ASSETS_PUBLIC?.get(keyFor(userId));
    if (!object) return new Response(null, { status: 404, headers });
    if (!await avatarOwnerExists(env, userId)) return new Response(null, { status: 404, headers });
    return new Response(object.body, { status: 200, headers });
  } catch { return new Response(null, { status: 503, headers }); }
}
