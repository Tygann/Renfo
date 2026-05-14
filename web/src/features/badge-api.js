// @ts-check

import { normalizeFestivalBadges } from "./badges.js";

async function parseJsonResponse(response) {
  const responseText = await response.text();
  let parsed = null;
  try {
    parsed = responseText ? JSON.parse(responseText) : null;
  } catch (_) {}

  return { parsed, responseText };
}

async function requestAuthenticatedJson(options) {
  const {
    getAccessToken,
    missingTokenMessage,
    url,
    method = "GET",
    body = undefined,
    errorMessage,
  } = options;

  const accessToken = await getAccessToken();
  if (!accessToken) {
    throw new Error(missingTokenMessage);
  }

  const headers = {
    Authorization: `Bearer ${accessToken}`,
  };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json; charset=utf-8";
  }

  const response = await fetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (!response.ok) {
    const { parsed } = await parseJsonResponse(response);
    throw new Error(
      String(parsed?.message ?? parsed?.error ?? `${errorMessage} ${response.status}.`),
    );
  }

  const { parsed } = await parseJsonResponse(response);
  return parsed;
}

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
