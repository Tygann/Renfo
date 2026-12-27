// @ts-check

import { normalizeFestivalBadges } from "./badges.js";

import { requestAuthenticatedJson } from "../lib/authenticated-request.js";

async function fetchFestivalBadges(getAccessToken) {
  const parsed = await requestAuthenticatedJson({
    getAccessToken,
    missingTokenMessage: "Sign in again before viewing your festival badges.",
    url: "/api/festival-badges",
    errorMessage: "Festival badges request failed with status",
  });

  if (!Array.isArray(parsed)) {
    throw new Error("The server returned an invalid response. Please try again.");
  }
  return normalizeFestivalBadges(parsed);
}

function buildFestivalCheckInPayload(festival, userLocation, now = new Date()) {
  const coords = userLocation?.coords ?? userLocation ?? {};
  const latitude = Number(coords.latitude);
  const longitude = Number(coords.longitude);
  const accuracyMeters = Number(coords.accuracy);

  return {
    festivalId: Number(festival?.id),
    latitude,
    longitude,
    ...(Number.isFinite(accuracyMeters) ? { accuracyMeters } : {}),
    clientCheckedInAt: now.toISOString(),
    timezoneOffsetMinutes: now.getTimezoneOffset(),
  };
}

async function submitFestivalCheckIn(getAccessToken, payload) {
  const result = await requestAuthenticatedJson({
    getAccessToken,
    missingTokenMessage: "Sign in again before checking in.",
    url: "/api/festival-check-ins",
    method: "POST",
    body: payload,
    errorMessage: "Festival check-in failed with status",
  });
  const [badge] = normalizeFestivalBadges([result?.badge]);
  if (
    typeof result?.created !== "boolean" ||
    String(result?.checkIn?.festivalId) !== String(payload.festivalId) ||
    badge?.festivalId !== String(payload.festivalId) ||
    !badge.attendanceYears.includes(Number(result?.checkIn?.attendanceYear))
  ) {
    throw new Error(
      "Could not confirm your check-in. Reopen your badge history before trying again.",
    );
  }
  return { ...result, badge };
}

export { buildFestivalCheckInPayload, fetchFestivalBadges, submitFestivalCheckIn };
