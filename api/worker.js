import { buildCorsHeaders, jsonResponse } from "./lib/http.js";
import { runPrivacyCleanup } from "./domain/privacy-cleanup.js";
import { runNotificationDelivery } from "./domain/apns-notifications.js";
import { authService } from "./domain/auth.js";
import { badgeService } from "./domain/badges.js";
import { festivalFeedCacheService } from "./domain/festival-feed-cache.js";
import { submissionAssetService } from "./domain/submission-assets.js";
import { submissionService } from "./domain/submissions.js";
import { runScheduledSourceChecks } from "./domain/monitor-source-runner.js";
import { processDiscoveryJob } from "./domain/monitor-discovery-job.js";
import { runRoutineMonitor } from "./domain/monitor-routine.js";
import { createAdminRouteHandlers } from "./routes/admin.js";
import { createBadgeRouteHandlers } from "./routes/badges.js";
import { createMonitorCaller, routeApiRequest } from "./routes/router.js";
import { createSubmissionRouteHandlers } from "./routes/submissions.js";
import { forwardMonitorRequest } from "./routes/monitor-bot.js";

const badgeRouteHandlers = createBadgeRouteHandlers({
  authService,
  badgeService,
});

const submissionRouteHandlers = createSubmissionRouteHandlers({
  authService,
  submissionAssetService,
  submissionService,
});

const adminRouteHandlers = createAdminRouteHandlers({
  authService,
  festivalFeedCacheService,
  submissionAssetService,
  submissionService,
});

function createRoute(env, ctx, corsHeaders) {
  return (request, url) => routeApiRequest({ request, url, env, ctx, corsHeaders,
    handlers: { ...badgeRouteHandlers, ...submissionRouteHandlers, ...adminRouteHandlers } });
}

export default {
  async scheduled(controller, env, ctx) {
    // This separate cadence is intentionally not provisioned in wrangler
    // until APNs transport and actual device delivery are approved/verified.
    if (controller.cron === "*/2 * * * *") {
      ctx.waitUntil(runNotificationDelivery(env,controller.scheduledTime).catch(()=>{throw Error("Notification delivery unavailable");}));
      return;
    }
    const headers = new Headers();
    const callRenfo = createMonitorCaller("https://renfo.app", env, headers, createRoute(env, ctx, headers));
    ctx.waitUntil(runPrivacyCleanup(env, controller.scheduledTime));
    ctx.waitUntil(runScheduledSourceChecks(env, callRenfo, controller.scheduledTime));
    ctx.waitUntil(processDiscoveryJob(env, callRenfo));
    ctx.waitUntil(runRoutineMonitor(env, callRenfo, ctx));
  },
  async fetch(request, env, ctx) {
    const corsHeaders = buildCorsHeaders(request, env);
    if (corsHeaders === null) {
      return jsonResponse(403, { error: "forbidden_origin" });
    }

    const url = new URL(request.url);
    const route = createRoute(env, ctx, corsHeaders);
    if (url.pathname.startsWith("/api/monitor-bot/"))
      return forwardMonitorRequest(request, env, corsHeaders, route);
    return route(request, url);
  },
};
