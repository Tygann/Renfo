import { jsonResponse } from "../lib/http.js";
import { handleFestivalsRequest, handleWeatherRequest } from "./public.js";
import { handleScheduleRequest } from "./schedules.js";
import { handleBulkApproval } from "./bulk-review.js";
import { handleMeetupsRequest } from "./meetups.js";
import { handleFriendsRequest } from "./friends.js";
import { handleAttendanceRequest } from "./attendance.js";
import { handleGuildContentRequest } from "./guild-content.js";
import { handleGuildAnnouncementRequest } from "./guild-announcements.js";
import { handleGuildPhotoRequest } from "./guild-photo.js";
import { handleGuildsRequest } from "./guilds.js";
import { handleGuildReportRequest } from "./guild-moderation.js";
import { handlePeopleRequest } from "./people.js";
import { handleMessagesRequest } from "./messages.js";
import { handleNotificationDeviceRequest } from "./notification-devices.js";
import { handleProfileRequest } from "./profiles.js";
import { handleSocialProfileRequest } from "./social-profile.js";
import { handleAvatarRequest } from "./avatars.js";
import { readAvatar } from "../domain/avatars.js";
import { handleMonitorAuditHistory, handleMonitorJournal } from "./monitor-journal.js";
import { handleMonitorProgress, handleMonitorRun, handleMonitorSchedule } from "./monitor-progress.js";
import { routeWithMonitorBot } from "./monitor-bot.js";

export function createMonitorCaller(origin, env, corsHeaders, route) {
  return (endpoint, write) => {
    const targetUrl = new URL(endpoint, origin);
    const headers = new Headers();
    if (write) {
      headers.set("Idempotency-Key", write.key);
      if (!write.form) headers.set("Content-Type", "application/json");
    }
    const target = new Request(targetUrl, write ? { method: "POST",
      body: write.form ?? JSON.stringify(write.proposal), headers } : {});
    return endpoint === "/api/festivals" ? route(target, targetUrl) : routeWithMonitorBot(target, targetUrl, env, corsHeaders, route);
  };
}

export function routeApiRequest({ request, url, env, ctx, corsHeaders, handlers }) {
  if (url.pathname === "/api/v1/monitoring/journal") return handleMonitorJournal(request, env, corsHeaders);
  if (url.pathname === "/api/admin/monitoring/progress") return handleMonitorProgress(request, env, corsHeaders);
  if (url.pathname === "/api/admin/monitoring/audits") return handleMonitorAuditHistory(request, env, corsHeaders);
  if (url.pathname === "/api/admin/monitoring/schedule") return handleMonitorSchedule(request, env, corsHeaders);
  if (url.pathname === "/api/admin/monitoring/run") {
    const route = (target, targetUrl) => routeApiRequest({ request: target, url: targetUrl, env, ctx, corsHeaders, handlers });
    return handleMonitorRun(request, env, corsHeaders, createMonitorCaller(url.origin, env, corsHeaders, route), ctx);
  }
  if (url.pathname === "/api/notification-device") return handleNotificationDeviceRequest(request, env, corsHeaders);
  if (url.pathname === "/api/messages") return handleMessagesRequest(request, env, corsHeaders);
  if (url.pathname === "/api/people") return handlePeopleRequest(request, env, corsHeaders);
  if (url.pathname === "/api/meetups") return handleMeetupsRequest(request, env, corsHeaders);
  if (url.pathname === "/api/guild-announcements") return handleGuildAnnouncementRequest(request, env, corsHeaders);
  if (url.pathname === "/api/guild-photo" || url.pathname.startsWith("/api/guild-photo/")) return handleGuildPhotoRequest(request, env, corsHeaders, url);
  if (url.pathname === "/api/guild-feed") return handleGuildContentRequest(request, env, corsHeaders);
  if (url.pathname === "/api/guild-events") return handleGuildContentRequest(request, env, corsHeaders, true);
  if (url.pathname === "/api/guild-report") return handleGuildReportRequest(request, env, corsHeaders);
  if (url.pathname === "/api/guilds") return handleGuildsRequest(request, env, corsHeaders);
  if (url.pathname === "/api/attendance") return handleAttendanceRequest(request, env, corsHeaders);
  if (url.pathname === "/api/friends") return handleFriendsRequest(request, env, corsHeaders);
  if (url.pathname === "/api/social-profile") return handleSocialProfileRequest(request, env, corsHeaders);
  if (url.pathname === "/api/profile/avatar") return handleAvatarRequest(request, env, corsHeaders);
  const avatarMatch = url.pathname.match(/^\/api\/avatars\/([0-9a-f-]{36})$/i);
  if (avatarMatch && request.method === "GET") return readAvatar(env, avatarMatch[1].toLowerCase(), corsHeaders);
  if (url.pathname === "/api/profile") {
    return handleProfileRequest(request, env, corsHeaders);
  }
  if (url.pathname === "/api/admin/submissions/approve-batch") {
    return handleBulkApproval(request, env, corsHeaders, ctx, handlers);
  }
  if (url.pathname.startsWith("/api/v1/")) {
    return handleScheduleRequest(request, env, corsHeaders, ctx);
  }
  if (url.pathname === "/api/weather") {
    return handleWeatherRequest(request, env, corsHeaders);
  }

  if (url.pathname === "/api/festivals" || url.pathname === "/api/festivals/") {
    return handleFestivalsRequest(request, env, corsHeaders, ctx);
  }

  if (
    url.pathname === "/api/festival-badges" ||
    url.pathname === "/api/festival-badges/"
  ) {
    return handlers.handleFestivalBadgesListRequest(request, env, corsHeaders);
  }

  if (
    url.pathname === "/api/festival-check-ins" ||
    url.pathname === "/api/festival-check-ins/"
  ) {
    return handlers.handleFestivalCheckInRequest(request, env, corsHeaders);
  }

  if (url.pathname === "/api/festival-edits" || url.pathname === "/api/festival-edits/") {
    if (request.method === "GET") {
      return handlers.handleUserFestivalEditsListRequest(request, env, corsHeaders);
    }
    return handlers.handleFestivalEditSubmissionRequest(request, env, corsHeaders);
  }

  if (
    url.pathname === "/api/festival-creates" ||
    url.pathname === "/api/festival-creates/"
  ) {
    if (request.method === "GET") {
      return handlers.handleUserFestivalCreatesListRequest(request, env, corsHeaders);
    }
    return handlers.handleFestivalCreateSubmissionRequest(request, env, corsHeaders);
  }

  const submissionEditAssetMatch = url.pathname.match(
    /^\/api\/festival-edits\/([^/]+)\/assets\/?$/i,
  );
  if (submissionEditAssetMatch) {
    return handlers.handleSubmissionAssetUploadRequest(
      request,
      env,
      corsHeaders,
      "edit",
      submissionEditAssetMatch[1],
    );
  }

  const submissionCreateAssetMatch = url.pathname.match(
    /^\/api\/festival-creates\/([^/]+)\/assets\/?$/i,
  );
  if (submissionCreateAssetMatch) {
    return handlers.handleSubmissionAssetUploadRequest(
      request,
      env,
      corsHeaders,
      "create",
      submissionCreateAssetMatch[1],
    );
  }

  const submissionAssetMatch = url.pathname.match(
    /^\/api\/submission-assets\/(create|edit)\/([^/]+)\/([^/]+)\/?$/i,
  );
  if (submissionAssetMatch) {
    return handlers.handleSubmissionAssetContentRequest(
      request,
      env,
      corsHeaders,
      String(submissionAssetMatch[1]).toLowerCase(),
      submissionAssetMatch[2],
      submissionAssetMatch[3],
    );
  }

  if (
    url.pathname === "/api/admin/festival-edits" ||
    url.pathname === "/api/admin/festival-edits/"
  ) {
    return handlers.handleAdminFestivalEditsListRequest(request, env, corsHeaders);
  }

  if (
    url.pathname === "/api/admin/festival-creates" ||
    url.pathname === "/api/admin/festival-creates/"
  ) {
    return handlers.handleAdminFestivalCreatesListRequest(request, env, corsHeaders);
  }

  const adminReviewMatch = url.pathname.match(
    /^\/api\/admin\/festival-edits\/([^/]+)\/(approve|reject)\/?$/i,
  );
  if (adminReviewMatch) {
    return handlers.handleAdminFestivalEditReviewRequest(
      request,
      env,
      corsHeaders,
      ctx,
      adminReviewMatch[1],
      adminReviewMatch[2].toLowerCase(),
    );
  }

  const adminCreateReviewMatch = url.pathname.match(
    /^\/api\/admin\/festival-creates\/([^/]+)\/(approve|reject)\/?$/i,
  );
  if (adminCreateReviewMatch) {
    return handlers.handleAdminFestivalCreateReviewRequest(
      request,
      env,
      corsHeaders,
      ctx,
      adminCreateReviewMatch[1],
      adminCreateReviewMatch[2].toLowerCase(),
    );
  }

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  return jsonResponse(404, { error: "not_found" }, corsHeaders);
}
