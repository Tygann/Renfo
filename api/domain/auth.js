import { getBearerToken, jsonResponse } from "../lib/http.js";
import {
  buildSupabaseAdminHeaders,
  buildSupabaseAuthUserUrl,
  buildSupabaseProfileByIdUrl,
  buildSupabaseUserAuthHeaders,
  fetchSupabaseSingle,
  getSupabasePublicApiKey,
} from "../lib/supabase.js";

const REVIEWER_ROLES = new Set(["editor", "admin"]);

function normalizeAppRole(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

export function isReviewerRole(role) {
  return REVIEWER_ROLES.has(normalizeAppRole(role));
}

export async function getAuthenticatedSupabaseUser(env, accessToken) {
  const response = await fetch(buildSupabaseAuthUserUrl(env), {
    headers: buildSupabaseUserAuthHeaders(getSupabasePublicApiKey(env), accessToken),
  });

  if (response.status === 401 || response.status === 403) {
    return null;
  }

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `Supabase auth user request failed with status ${response.status}: ${errorText.slice(0, 300)}`,
    );
  }

  const payload = await response.json();
  return payload?.id ? payload : null;
}

export async function getReviewerProfile(env, userId) {
  if (!userId) return null;
  return fetchSupabaseSingle(
    buildSupabaseProfileByIdUrl(env, userId),
    { headers: buildSupabaseAdminHeaders(env) },
    "Supabase profile request failed",
  );
}

export async function requireAuthenticatedUser(request, env, corsHeaders) {
  const accessToken = getBearerToken(request);
  if (!accessToken) {
    return {
      errorResponse: jsonResponse(401, { error: "missing_auth_token" }, corsHeaders),
    };
  }

  const user = await getAuthenticatedSupabaseUser(env, accessToken);
  if (!user?.id) {
    return {
      errorResponse: jsonResponse(401, { error: "invalid_auth_token" }, corsHeaders),
    };
  }

  return { user, accessToken, errorResponse: null };
}

export async function requireReviewer(request, env, corsHeaders) {
  const accessToken = getBearerToken(request);
  if (!accessToken) {
    return {
      errorResponse: jsonResponse(401, { error: "missing_auth_token" }, corsHeaders),
    };
  }

  const user = await getAuthenticatedSupabaseUser(env, accessToken);
  if (!user?.id) {
    return {
      errorResponse: jsonResponse(401, { error: "invalid_auth_token" }, corsHeaders),
    };
  }

  const reviewerProfile = await getReviewerProfile(env, user.id);
  if (!isReviewerRole(reviewerProfile?.role)) {
    return {
      errorResponse: jsonResponse(403, { error: "reviewer_role_required" }, corsHeaders),
    };
  }

  return { user, reviewerProfile, accessToken, errorResponse: null };
}

export const authService = {
  getAuthenticatedSupabaseUser,
  getReviewerProfile,
  isReviewerRole,
  requireAuthenticatedUser,
  requireReviewer,
};
