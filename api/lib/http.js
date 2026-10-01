function getEnvString(env, key) {
  return String(env?.[key] ?? "").trim();
}

function getAllowedOrigins(env) {
  const multi = getEnvString(env, "ALLOWED_ORIGINS");
  if (multi) {
    const list = multi
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    if (list.length > 0) return list;
  }

  const single = getEnvString(env, "ALLOWED_ORIGIN");
  return single ? [single] : [];
}

function escapeRegexLiteral(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isOriginAllowed(origin, allowedOrigins) {
  for (const allowed of allowedOrigins) {
    if (allowed === "*") return true;
    if (!allowed.includes("*")) {
      if (origin === allowed) return true;
      continue;
    }

    const regex = new RegExp(`^${escapeRegexLiteral(allowed).replace(/\\\*/g, ".*")}$`);
    if (regex.test(origin)) return true;
  }
  return false;
}

function buildCorsHeaders(request, env) {
  const allowedOrigins = getAllowedOrigins(env);
  if (allowedOrigins.length === 0) return {};

  const origin = request.headers.get("Origin");
  if (!origin) return {};

  if (!isOriginAllowed(origin, allowedOrigins)) return null;

  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, Idempotency-Key",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function jsonResponse(
  status,
  payload,
  corsHeaders = {},
  cacheControl = "no-store",
  extraHeaders = {},
) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": cacheControl,
      ...corsHeaders,
      ...extraHeaders,
    },
  });
}

function cloneResponseWithHeaders(response, extraHeaders = {}) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(extraHeaders)) {
    headers.set(key, value);
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function parseCoordinate(rawValue, min, max) {
  const value = Number(rawValue);
  if (!Number.isFinite(value)) return null;
  if (value < min || value > max) return null;
  return value;
}

async function readJsonBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function getBearerToken(request) {
  const authHeader = request.headers.get("Authorization");
  if (!authHeader) return "";

  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
}

export {
  buildCorsHeaders,
  cloneResponseWithHeaders,
  getBearerToken,
  jsonResponse,
  parseCoordinate,
  readJsonBody,
};
