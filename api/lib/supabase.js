const DEFAULT_FESTIVALS_VIEW = "public_festivals_feed";

function getEnvString(env, key) {
  return String(env?.[key] ?? "").trim();
}

function getSupabasePublicApiKey(env) {
  return getEnvString(env, "SUPABASE_API_KEY") || getEnvString(env, "SUPABASE_ANON_KEY");
}

function getSupabaseAdminApiKey(env) {
  return (
    getEnvString(env, "SUPABASE_SERVICE_ROLE_KEY") ||
    getEnvString(env, "SUPABASE_SECRET_KEY")
  );
}

function getSupabaseApiKey(env) {
  return (
    getEnvString(env, "SUPABASE_API_KEY") ||
    getEnvString(env, "SUPABASE_ANON_KEY") ||
    getEnvString(env, "SUPABASE_SECRET_KEY")
  );
}

function getSupabaseRestBaseUrl(env) {
  const rawUrl = getEnvString(env, "SUPABASE_URL");
  if (!rawUrl) {
    throw new Error("Missing SUPABASE_URL.");
  }

  const url = new URL(rawUrl);
  const path = url.pathname.replace(/\/+$/, "");
  url.pathname = `${path}/rest/v1/`;
  return url;
}

function getSupabaseAuthBaseUrl(env) {
  const rawUrl = getEnvString(env, "SUPABASE_URL");
  if (!rawUrl) {
    throw new Error("Missing SUPABASE_URL.");
  }

  const url = new URL(rawUrl);
  const path = url.pathname.replace(/\/+$/, "");
  url.pathname = `${path}/auth/v1/`;
  return url;
}

function getSupabaseFestivalsView(env, fallbackView = DEFAULT_FESTIVALS_VIEW) {
  const viewName = getEnvString(env, "SUPABASE_FESTIVALS_VIEW");
  const normalized = viewName || fallbackView;
  if (!/^[a-zA-Z0-9_]+$/.test(normalized)) {
    throw new Error(
      "SUPABASE_FESTIVALS_VIEW must contain only letters, numbers, and underscores.",
    );
  }
  return normalized;
}

function buildSupabaseUserAuthHeaders(apiKey, accessToken) {
  if (!apiKey) {
    throw new Error(
      "Missing SUPABASE_API_KEY (preferred) or SUPABASE_ANON_KEY for authenticated requests.",
    );
  }
  if (!accessToken) {
    throw new Error("Missing Supabase access token.");
  }

  return new Headers({
    apikey: apiKey,
    Accept: "application/json",
    Authorization: `Bearer ${accessToken}`,
  });
}

function buildSupabaseRequestHeaders(apiKey) {
  if (!apiKey) {
    throw new Error(
      "Missing SUPABASE_API_KEY (preferred) or SUPABASE_ANON_KEY for festival reads.",
    );
  }

  const headers = new Headers({
    apikey: apiKey,
    Accept: "application/json",
  });
  const usesLegacyJwtKey = !/^sb_(publishable|secret)_/.test(apiKey);
  if (usesLegacyJwtKey) {
    headers.set("Authorization", `Bearer ${apiKey}`);
  }
  return headers;
}

function buildSupabaseAdminHeaders(env) {
  const adminApiKey = getSupabaseAdminApiKey(env);
  if (!adminApiKey) {
    throw new Error(
      "Missing SUPABASE_SERVICE_ROLE_KEY or SUPABASE_SECRET_KEY for admin review operations.",
    );
  }
  return buildSupabaseRequestHeaders(adminApiKey);
}

function buildSupabaseTableUrl(env, tableName) {
  if (!/^[a-zA-Z0-9_]+$/.test(String(tableName ?? ""))) {
    throw new Error(
      "Supabase table names must contain only letters, numbers, and underscores.",
    );
  }

  const url = getSupabaseRestBaseUrl(env);
  url.pathname = `${url.pathname.replace(/\/+$/, "")}/${tableName}`;
  return url;
}

function buildSupabaseRpcUrl(env, functionName) {
  if (!/^[a-zA-Z0-9_]+$/.test(String(functionName ?? ""))) {
    throw new Error(
      "Supabase function names must contain only letters, numbers, and underscores.",
    );
  }

  const url = getSupabaseRestBaseUrl(env);
  url.pathname = `${url.pathname.replace(/\/+$/, "")}/rpc/${functionName}`;
  return url.toString();
}

function buildSupabaseFestivalsUrl(env, fallbackView = DEFAULT_FESTIVALS_VIEW) {
  const url = getSupabaseRestBaseUrl(env);
  url.pathname = `${url.pathname.replace(/\/+$/, "")}/${getSupabaseFestivalsView(env, fallbackView)}`;
  url.searchParams.set("select", "*");
  return url.toString();
}

function buildSupabaseFestivalEditSubmissionUrl(env) {
  const url = buildSupabaseTableUrl(env, "festival_edit_submissions");
  url.searchParams.set(
    "select",
    "id,festival_id,submitted_by,status,proposed_changes,schedule_proposal,asset_uploads,submission_notes,created_at,updated_at",
  );
  return url.toString();
}

function buildSupabaseFestivalCreateSubmissionUrl(env) {
  const url = buildSupabaseTableUrl(env, "festival_create_submissions");
  url.searchParams.set(
    "select",
    "id,submitted_by,status,proposed_festival,schedule_proposal,asset_uploads,submission_notes,created_festival_id,created_at,updated_at",
  );
  return url.toString();
}

function buildSupabaseFestivalEditSubmissionsListUrl(env, status, limit = 50, offset = 0) {
  const url = buildSupabaseTableUrl(env, "festival_edit_submissions");
  url.searchParams.set(
    "select",
    "id,festival_id,submitted_by,status,proposed_changes,schedule_proposal,asset_uploads,submission_notes,review_notes,reviewed_by,reviewed_at,created_at,updated_at",
  );
  if (status) {
    url.searchParams.set("status", `eq.${status}`);
  }
  url.searchParams.set("order", "created_at.desc,id.desc");
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("offset", String(offset));
  return url.toString();
}

function buildSupabaseFestivalCreateSubmissionsListUrl(env, status, limit = 50, offset = 0) {
  const url = buildSupabaseTableUrl(env, "festival_create_submissions");
  url.searchParams.set(
    "select",
    "id,submitted_by,status,proposed_festival,schedule_proposal,asset_uploads,submission_notes,review_notes,reviewed_by,reviewed_at,created_festival_id,created_at,updated_at",
  );
  if (status) {
    url.searchParams.set("status", `eq.${status}`);
  }
  url.searchParams.set("order", "created_at.desc,id.desc");
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("offset", String(offset));
  return url.toString();
}

function buildSupabaseFestivalEditSubmissionsByUserUrl(env, userId, status, limit = 50, festivalId = null, offset = 0) {
  const url = buildSupabaseTableUrl(env, "festival_edit_submissions");
  url.searchParams.set(
    "select",
    "id,festival_id,submitted_by,status,proposed_changes,schedule_proposal,asset_uploads,submission_notes,review_notes,reviewed_by,reviewed_at,created_at,updated_at",
  );
  url.searchParams.set("submitted_by", `eq.${userId}`);
  if (status) {
    url.searchParams.set("status", `eq.${status}`);
  }
  if (festivalId != null) url.searchParams.set("festival_id", `eq.${festivalId}`);
  url.searchParams.set("order", "created_at.desc");
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("offset", String(offset));
  return url.toString();
}

function buildSupabaseFestivalCreateSubmissionsByUserUrl(
  env,
  userId,
  status,
  limit = 50,
  offset = 0,
) {
  const url = buildSupabaseTableUrl(env, "festival_create_submissions");
  url.searchParams.set(
    "select",
    "id,submitted_by,status,proposed_festival,schedule_proposal,asset_uploads,submission_notes,review_notes,reviewed_by,reviewed_at,created_festival_id,created_at,updated_at",
  );
  url.searchParams.set("submitted_by", `eq.${userId}`);
  if (status) {
    url.searchParams.set("status", `eq.${status}`);
  }
  url.searchParams.set("order", "created_at.desc,id.desc");
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("offset", String(offset));
  return url.toString();
}

function buildSupabaseFestivalEditSubmissionByIdUrl(env, submissionId) {
  const url = buildSupabaseTableUrl(env, "festival_edit_submissions");
  url.searchParams.set(
    "select",
    "id,festival_id,submitted_by,status,proposed_changes,schedule_proposal,asset_uploads,submission_notes,review_notes,reviewed_by,reviewed_at,created_at,updated_at",
  );
  url.searchParams.set("id", `eq.${submissionId}`);
  url.searchParams.set("limit", "1");
  return url.toString();
}

function buildSupabaseFestivalCreateSubmissionByIdUrl(env, submissionId) {
  const url = buildSupabaseTableUrl(env, "festival_create_submissions");
  url.searchParams.set(
    "select",
    "id,submitted_by,status,proposed_festival,schedule_proposal,asset_uploads,submission_notes,review_notes,reviewed_by,reviewed_at,created_festival_id,created_at,updated_at",
  );
  url.searchParams.set("id", `eq.${submissionId}`);
  url.searchParams.set("limit", "1");
  return url.toString();
}

function buildSupabaseFestivalCheckinsUrl(env) {
  const url = buildSupabaseTableUrl(env, "festival_checkins");
  url.searchParams.set(
    "select",
    "id,user_id,festival_id,attendance_year,checked_in_at,distance_miles,validation_method,created_at",
  );
  return url.toString();
}

function buildSupabaseFestivalCheckinsByUserUrl(env, userId, limit = 500) {
  const url = buildSupabaseTableUrl(env, "festival_checkins");
  url.searchParams.set(
    "select",
    "id,user_id,festival_id,attendance_year,checked_in_at,distance_miles,validation_method,created_at,festival:festivals(festival_seasons!festival_seasons_festival_id_fkey(year,timezone))",
  );
  url.searchParams.set("user_id", `eq.${userId}`);
  url.searchParams.set("order", "attendance_year.desc,checked_in_at.desc");
  url.searchParams.set("limit", String(limit));
  return url.toString();
}

function buildSupabaseFestivalCheckinByUserFestivalYearUrl(
  env,
  userId,
  festivalId,
  attendanceYear,
) {
  const url = buildSupabaseTableUrl(env, "festival_checkins");
  url.searchParams.set(
    "select",
    "id,user_id,festival_id,attendance_year,checked_in_at,distance_miles,validation_method,created_at",
  );
  url.searchParams.set("user_id", `eq.${userId}`);
  url.searchParams.set("festival_id", `eq.${festivalId}`);
  url.searchParams.set("attendance_year", `eq.${attendanceYear}`);
  url.searchParams.set("limit", "1");
  return url.toString();
}

function buildSupabaseFestivalByIdUrl(env, festivalId, select = "*") {
  const url = buildSupabaseTableUrl(env, "festivals");
  url.searchParams.set("select", select);
  url.searchParams.set("id", `eq.${festivalId}`);
  url.searchParams.set("limit", "1");
  return url.toString();
}

function buildSupabaseFestivalsByIdsUrl(env, festivalIds) {
  const url = buildSupabaseTableUrl(env, "festivals");
  url.searchParams.set("select", "id,name,city,state");
  url.searchParams.set("id", `in.(${festivalIds.join(",")})`);
  return url.toString();
}

function buildSupabasePublicFestivalsByIdsUrl(
  env,
  festivalIds,
  select = "id,name,city,state",
  fallbackView = DEFAULT_FESTIVALS_VIEW,
) {
  const url = getSupabaseRestBaseUrl(env);
  url.pathname = `${url.pathname.replace(/\/+$/, "")}/${getSupabaseFestivalsView(env, fallbackView)}`;
  url.searchParams.set("select", select);
  url.searchParams.set("id", `in.(${festivalIds.join(",")})`);
  return url.toString();
}

function buildSupabasePublicFestivalByIdUrl(
  env,
  festivalId,
  select = "*",
  fallbackView = DEFAULT_FESTIVALS_VIEW,
) {
  const url = getSupabaseRestBaseUrl(env);
  url.pathname = `${url.pathname.replace(/\/+$/, "")}/${getSupabaseFestivalsView(env, fallbackView)}`;
  url.searchParams.set("select", select);
  url.searchParams.set("id", `eq.${festivalId}`);
  url.searchParams.set("limit", "1");
  return url.toString();
}

function buildSupabaseProfilesByIdsUrl(env, userIds) {
  const url = buildSupabaseTableUrl(env, "profiles");
  url.searchParams.set("select", "id,username,email,role");
  url.searchParams.set("id", `in.(${userIds.join(",")})`);
  return url.toString();
}

function buildSupabaseProfileByIdUrl(env, userId) {
  const url = buildSupabaseTableUrl(env, "profiles");
  url.searchParams.set("select", "id,username,email,role");
  url.searchParams.set("id", `eq.${userId}`);
  url.searchParams.set("limit", "1");
  return url.toString();
}

function buildSupabaseFestivalRevisionLogUrl(env) {
  const url = buildSupabaseTableUrl(env, "festival_revision_log");
  url.searchParams.set(
    "select",
    "id,festival_id,submission_id,create_submission_id,changed_by,previous_values,applied_values,created_at",
  );
  return url.toString();
}

function buildSupabaseAuthUserUrl(env) {
  const url = getSupabaseAuthBaseUrl(env);
  url.pathname = `${url.pathname.replace(/\/+$/, "")}/user`;
  return url.toString();
}

async function fetchSupabaseJson(
  url,
  options = {},
  fallbackErrorLabel = "Supabase request failed",
) {
  const response = await fetch(url, options);
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `${fallbackErrorLabel} with status ${response.status}: ${errorText.slice(0, 500)}`,
    );
  }

  if (response.status === 204) return null;
  return response.json();
}

async function fetchSupabaseSingle(
  url,
  options = {},
  fallbackErrorLabel = "Supabase request failed",
) {
  const payload = await fetchSupabaseJson(url, options, fallbackErrorLabel);
  if (Array.isArray(payload)) return payload[0] ?? null;
  return payload ?? null;
}

export {
  buildSupabaseAdminHeaders,
  buildSupabaseAuthUserUrl,
  buildSupabaseFestivalCheckinByUserFestivalYearUrl,
  buildSupabaseFestivalCheckinsByUserUrl,
  buildSupabaseFestivalCheckinsUrl,
  buildSupabaseFestivalByIdUrl,
  buildSupabaseFestivalCreateSubmissionByIdUrl,
  buildSupabaseFestivalCreateSubmissionUrl,
  buildSupabaseFestivalCreateSubmissionsByUserUrl,
  buildSupabaseFestivalCreateSubmissionsListUrl,
  buildSupabaseFestivalEditSubmissionByIdUrl,
  buildSupabaseFestivalEditSubmissionUrl,
  buildSupabaseFestivalEditSubmissionsByUserUrl,
  buildSupabaseFestivalEditSubmissionsListUrl,
  buildSupabaseFestivalRevisionLogUrl,
  buildSupabaseFestivalsByIdsUrl,
  buildSupabasePublicFestivalsByIdsUrl,
  buildSupabaseFestivalsUrl,
  buildSupabaseProfileByIdUrl,
  buildSupabasePublicFestivalByIdUrl,
  buildSupabaseRpcUrl,
  buildSupabaseProfilesByIdsUrl,
  buildSupabaseRequestHeaders,
  buildSupabaseTableUrl,
  buildSupabaseUserAuthHeaders,
  fetchSupabaseJson,
  fetchSupabaseSingle,
  getSupabaseApiKey,
  getSupabasePublicApiKey,
};
