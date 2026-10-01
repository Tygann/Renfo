const keyFor = (userId) => `profile-avatars/${userId}.webp`;
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

export async function avatarProfile(env, profile) {
  if (!profile || !env.FESTIVAL_ASSETS_PUBLIC) return profile;
  const object = await env.FESTIVAL_ASSETS_PUBLIC.head(keyFor(profile.id));
  return { ...profile, avatar_url: object ? `/api/avatars/${profile.id}?v=${object.etag}` : null };
}

export async function saveAvatar(env, userId, file) {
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
  await env.FESTIVAL_ASSETS_PUBLIC.put(keyFor(userId), image.body, {
    httpMetadata: { contentType: "image/webp" },
  });
}

export async function removeAvatar(env, userId) {
  if (!env.FESTIVAL_ASSETS_PUBLIC) throw Object.assign(new Error("Avatar storage is unavailable."), { status: 503 });
  await env.FESTIVAL_ASSETS_PUBLIC.delete(keyFor(userId));
}

export async function readAvatar(env, userId, corsHeaders) {
  const object = await env.FESTIVAL_ASSETS_PUBLIC?.get(keyFor(userId));
  return new Response(object?.body ?? null, {
    status: object ? 200 : 404,
    headers: { ...corsHeaders, "Content-Type": "image/webp", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}
