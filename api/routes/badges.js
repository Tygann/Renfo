import { jsonResponse, readJsonBody } from "../lib/http.js";
import { withBadgeArtwork } from "../lib/badge-artwork.js";

const CHECK_IN_ERROR_STATUS = {
  invalid_user: 401,
  invalid_festival_id: 400,
  invalid_coordinates: 400,
  invalid_client_checked_in_at: 400,
  stale_client_checked_in_at: 400,
  invalid_timezone_offset: 400,
  invalid_accuracy_meters: 400,
  festival_not_found: 404,
  festival_unavailable: 409,
  festival_location_unavailable: 409,
  festival_dates_unavailable: 409,
  festival_not_active: 409,
  festival_too_far: 403,
};

const CHECK_IN_ERROR_MESSAGES = {
  invalid_festival_id: "Choose a festival before checking in.",
  invalid_coordinates: "Location unavailable. Try again when your device has a fix.",
  invalid_client_checked_in_at: "Check-in time was invalid. Refresh and try again.",
  stale_client_checked_in_at: "Check-in took too long. Try again.",
  invalid_timezone_offset: "Device timezone was invalid. Refresh and try again.",
  invalid_accuracy_meters: "Location accuracy was invalid. Try again.",
  festival_not_found: "Festival unavailable.",
  festival_unavailable: "This festival cannot be checked into right now.",
  festival_location_unavailable: "This festival does not have a check-in location yet.",
  festival_dates_unavailable: "This festival does not have check-in dates yet.",
  festival_not_active: "Check-in is only available during this festival.",
  festival_too_far: "You are not close enough to this festival to check in.",
};

function buildCheckInErrorResponse(error, corsHeaders, details = null) {
  const status = CHECK_IN_ERROR_STATUS[error] ?? 500;
  return jsonResponse(
    status,
    {
      error,
      message: CHECK_IN_ERROR_MESSAGES[error] ?? "Festival check-in failed.",
      ...(details && typeof details === "object" ? { details } : {}),
    },
    corsHeaders,
  );
}

export function createBadgeRouteHandlers(deps) {
  const { authService, badgeService } = deps;

  async function handleFestivalBadgesListRequest(request, env, corsHeaders) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method !== "GET") {
      return jsonResponse(405, { error: "method_not_allowed" }, corsHeaders);
    }

    try {
      const { user, errorResponse } = await authService.requireAuthenticatedUser(
        request,
        env,
        corsHeaders,
      );
      if (errorResponse) return errorResponse;

      const badges = await badgeService.fetchUserFestivalBadges(env, user.id);
      return jsonResponse(200, badges.map(withBadgeArtwork), corsHeaders);
    } catch (error) {
      return jsonResponse(
        500,
        {
          error: "festival_badges_error",
          message: String(error?.message ?? "Unknown error."),
        },
        corsHeaders,
      );
    }
  }

  async function handleFestivalCheckInRequest(request, env, corsHeaders) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method !== "POST") {
      return jsonResponse(405, { error: "method_not_allowed" }, corsHeaders);
    }

    const body = await readJsonBody(request);
    if (!body) {
      return jsonResponse(400, { error: "invalid_json_body" }, corsHeaders);
    }

    try {
      const { user, errorResponse } = await authService.requireAuthenticatedUser(
        request,
        env,
        corsHeaders,
      );
      if (errorResponse) return errorResponse;

      const { value, error } = await badgeService.createFestivalCheckIn(
        env,
        user.id,
        body,
      );
      if (error) {
        return buildCheckInErrorResponse(error, corsHeaders, value);
      }

      return jsonResponse(
        value.created ? 201 : 200,
        value.badge ? { ...value, badge: withBadgeArtwork(value.badge) } : value,
        corsHeaders,
      );
    } catch (error) {
      return jsonResponse(
        500,
        {
          error: "festival_check_in_error",
          message: String(error?.message ?? "Unknown error."),
        },
        corsHeaders,
      );
    }
  }

  return {
    handleFestivalBadgesListRequest,
    handleFestivalCheckInRequest,
  };
}
