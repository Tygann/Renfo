import { requireAuthenticatedUser } from "../domain/auth.js";
import { initializeProfile, readProfile, updateProfile } from "../domain/profiles.js";
import { jsonResponse } from "../lib/http.js";
import { avatarProfile } from "../domain/avatars.js";

export async function handleProfileRequest(request, env, corsHeaders) {
  if (request.method === "OPTIONS")
    return new Response(null, { status: 204, headers: corsHeaders });
  if (!["GET", "POST", "PATCH"].includes(request.method))
    return jsonResponse(405, { error: "method_not_allowed" }, corsHeaders, "no-store", {
      Allow: "GET, POST, PATCH, OPTIONS",
    });
  try {
    const auth = await requireAuthenticatedUser(request, env, corsHeaders);
    if (auth.errorResponse) return auth.errorResponse;
    let profile;
    if (request.method === "PATCH") {
      let updates;
      try {
        updates = await request.json();
      } catch {
        return jsonResponse(400, { error: "invalid_json" }, corsHeaders);
      }
      profile = await updateProfile(env, auth.accessToken, auth.user, updates);
    } else {
      profile = await (request.method === "POST" ? initializeProfile : readProfile)(
        env,
        auth.accessToken,
        auth.user,
      );
    }
    return jsonResponse(200, await avatarProfile(env, profile), corsHeaders);
  } catch (error) {
    return jsonResponse(
      error.status === 400 || error.status === 409 ? error.status : 502,
      {
        message:
          error.status === 400 || error.status === 409
            ? error.message
            : "Could not load your profile. Please try again.",
      },
      corsHeaders,
    );
  }
}
