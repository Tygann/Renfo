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
  return requestAuthenticatedJson({
    getAccessToken,
    missingTokenMessage: "Sign in again before checking in.",
    url: "/api/festival-check-ins",
    method: "POST",
    body: payload,
    errorMessage: "Festival check-in failed with status",
  });
}

export { buildFestivalCheckInPayload, fetchFestivalBadges, submitFestivalCheckIn };
