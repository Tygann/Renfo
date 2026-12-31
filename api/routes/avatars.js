import { requireAuthenticatedUser } from "../domain/auth.js";
import { avatarProfile, avatarOwnerExists, MAX_AVATAR_BYTES, saveAvatar, removeAvatar } from "../domain/avatars.js";
import { readProfile } from "../domain/profiles.js";
import { jsonResponse } from "../lib/http.js";

export async function handleAvatarRequest(request, env, corsHeaders) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (!["POST", "DELETE"].includes(request.method)) return jsonResponse(405, { error: "method_not_allowed" }, corsHeaders, "no-store", { Allow: "POST, DELETE, OPTIONS" });
  try {
    const auth = await requireAuthenticatedUser(request, env, corsHeaders);
    if (auth.errorResponse) return auth.errorResponse;
    if (request.method === "DELETE") await removeAvatar(env, auth.user.id);
    else {
      // Bound the entire body, including multipart overhead, even without Content-Length.
      const reader = request.body?.getReader();
      const chunks = [];
      let size = 0;
      if (!reader) return jsonResponse(400, { message: "Choose an image." }, corsHeaders);
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_AVATAR_BYTES + 65536) {
          await reader.cancel();
          return jsonResponse(413, { message: "Choose an image up to 5 MB." }, corsHeaders);
        }
        chunks.push(value);
      }
      let form;
      try {
        form = await new Response(new Blob(chunks), { headers: { "Content-Type": request.headers.get("Content-Type") ?? "" } }).formData();
      } catch {
        return jsonResponse(400, { message: "Invalid image upload." }, corsHeaders);
      }
      await saveAvatar(env, auth.user.id, form.get("avatar"), () => avatarOwnerExists(env, auth.user.id));
    }
    return jsonResponse(200, await avatarProfile(env, await readProfile(env, auth.accessToken, auth.user)), corsHeaders);
  } catch (error) {
    return jsonResponse(error.status ?? 502, { message: error.status ? error.message : "Could not update your avatar. Please try again." }, corsHeaders);
  }
}
