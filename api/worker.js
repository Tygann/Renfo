import { buildCorsHeaders, jsonResponse } from "./lib/http.js";
import { authService } from "./domain/auth.js";
import { badgeService } from "./domain/badges.js";
import { festivalFeedCacheService } from "./domain/festival-feed-cache.js";
import { submissionAssetService } from "./domain/submission-assets.js";
import { submissionService } from "./domain/submissions.js";
import { runScheduledSourceChecks } from "./domain/monitor-source-runner.js";
import { createAdminRouteHandlers } from "./routes/admin.js";
import { createBadgeRouteHandlers } from "./routes/badges.js";
import { routeApiRequest } from "./routes/router.js";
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

export default {
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(runScheduledSourceChecks(env));
  },
  async fetch(request, env, ctx) {
    const corsHeaders = buildCorsHeaders(request, env);
    if (corsHeaders === null) {
      return jsonResponse(403, { error: "forbidden_origin" });
    }

    const url = new URL(request.url);
    const route = (target, targetUrl) => routeApiRequest({
      request: target,
      url: targetUrl,
      env,
      ctx,
      corsHeaders,
      handlers: {
        ...badgeRouteHandlers,
        ...submissionRouteHandlers,
        ...adminRouteHandlers,
      },
    });
    if (url.pathname.startsWith("/api/monitor-bot/"))
      return forwardMonitorRequest(request, env, corsHeaders, route);
    return route(request, url);
  },
};
