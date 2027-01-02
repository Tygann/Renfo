import { requireAuthenticatedUser } from "../domain/auth.js";
import { runFriendCommand } from "../domain/friends.js";
import { meetupRpc } from "../domain/meetups.js";
import { jsonResponse } from "../lib/http.js";
import { enrichFriendGuildBadges } from "../domain/guild-identity.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ops = new Set(["availability", "list", "lookup", "search", "discoverability", "set_discoverability", "request", "accept", "decline", "cancel", "remove", "block", "unblock", "issue_link", "revoke_link", "preview_link", "request_link"]);
const usernameOps = new Set(["lookup", "search", "request"]);
const noTargetOps = new Set(["list", "lookup", "search", "discoverability", "set_discoverability", "issue_link", "revoke_link", "preview_link"]);
const linkOps = new Set(["issue_link", "revoke_link", "preview_link", "request_link"]);
const statuses = new Set(["none", "outgoing", "incoming", "friend", "blocked"]);
const errors = {
  pilot_unavailable: [403, "Friends are not available for this account."],
  unavailable: [404, "That person or request is unavailable."],
  try_later: [429, "Please wait before trying again."],
  limit_reached: [409, "You've reached the Friends limit."],
  refresh_required: [409, "Refresh Friends before trying again."],
  invalid_request: [400, "Invalid Friends request."],
  not_signed_in: [401, "Sign in to use Friends."],
};
function projectPerson(person) {
  if (!uuid.test(person?.id) || typeof person?.username !== "string" || !statuses.has(person?.status)) throw new Error("Invalid Friends response");
  return { id: person.id, username: person.username, status: person.status, avatar_url: `/api/avatars/${person.id}` };
}
export async function readBounded(request, maxBytes = 2048) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  let size = 0;
  const decoder = new TextDecoder();
  let text = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxBytes) { await reader.cancel(); return null; }
    text += decoder.decode(value, { stream: true });
  }
  try { return JSON.parse(text + decoder.decode()); } catch { return null; }
}
export async function handleFriendsRequest(request, env, corsHeaders) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse(405, { error: "method_not_allowed" }, corsHeaders);
  try {
    const auth = await requireAuthenticatedUser(request, env, corsHeaders);
    if (auth.errorResponse) return auth.errorResponse;
    if (!uuid.test(auth.user.id) || auth.user.is_anonymous === true) return jsonResponse(401, { message: "Sign in to use Friends." }, corsHeaders);
    const body = await readBounded(request);
    if (!ops.has(body?.op)) return jsonResponse(400, { message: "Invalid Friends request." }, corsHeaders);
    const { op } = body;
    if (env.RENFO_FRIENDS_ENABLED === "false") {
      return op === "availability" ? jsonResponse(200, { enabled: false }, corsHeaders) :
        jsonResponse(403, { message: "Friends are not available for this account." }, corsHeaders);
    }
    const args = {};
    if (op === "availability") {
      const availability = await runFriendCommand(env, auth.user.id, op, {});
      const enabled = availability?.enabled === true;
      // Older databases lack the new directed-consent RPC. Keep ordinary Friends
      // available while the optional People capability fails closed.
      const peopleEnabled = enabled && (await meetupRpc(env, "renfo_people_command", { actor: auth.user.id, op: "availability", args: {} }).catch(() => null))?.enabled === true;
      return jsonResponse(200, { enabled, ...(peopleEnabled ? { peopleEnabled: true } : {}) }, corsHeaders);
    }
    if (usernameOps.has(op) || (op === "block" && body.username !== undefined)) {
      if (typeof body.username !== "string" || !body.username.trim() || body.username.length > 100 || [...body.username].some(character => character === "@" || character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) return jsonResponse(400, { message: "Enter an exact username (not an email address)." }, corsHeaders);
      args.username = body.username.trim();
    }
    if (op === "set_discoverability") {
      if (typeof body.discoverable !== "boolean") return jsonResponse(400, { message: "Invalid discovery preference." }, corsHeaders);
      args.discoverable = body.discoverable;
    }
    if (!noTargetOps.has(op)) {
      if (!uuid.test(body.targetId)) return jsonResponse(400, { message: "Invalid Friends request." }, corsHeaders);
      args.targetId = body.targetId;
    }
    if (!noTargetOps.has(op)) {
      if (!uuid.test(body.requestId)) return jsonResponse(400, { message: "Invalid Friends request." }, corsHeaders);
      args.requestId = body.requestId;
    }
    if (linkOps.has(op) && op !== "revoke_link") {
      if (typeof body.linkToken !== "string" || !/^[a-f0-9]{32}$/i.test(body.linkToken)) return jsonResponse(400, { message: "Invalid friend link." }, corsHeaders);
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body.linkToken.toLowerCase()));
      args.digest = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2,"0")).join("");
    }
    const result = await runFriendCommand(env, auth.user.id, op, args, linkOps.has(op));
    if (result?.error) {
      const [status, message] = errors[result.error] ?? [503, "Friends are unavailable. Try again."];
      return jsonResponse(status, { message }, corsHeaders);
    }
    if (op === "revoke_link") {
      if (result?.revoked !== true) throw new Error("Invalid link response");
      return jsonResponse(200, { revoked: true }, corsHeaders);
    }
    if (op === "issue_link" || op === "preview_link") {
      const expiresAt = result?.expiresAt, serverNow = result?.serverNow;
      if (typeof expiresAt !== "string" || typeof serverNow !== "string" ||
          !Number.isFinite(Date.parse(expiresAt)) || !Number.isFinite(Date.parse(serverNow)) ||
          Date.parse(expiresAt) <= Date.parse(serverNow) || Date.parse(expiresAt) - Date.parse(serverNow) > 600000) throw new Error("Invalid link response");
      const candidate = op === "preview_link" ? projectPerson(result.candidate) : null;
      if (candidate && (candidate.id.toLowerCase() === auth.user.id.toLowerCase() || candidate.status === "blocked" || candidate.username.includes("@"))) throw new Error("Invalid link response");
      return jsonResponse(200, { expiresAt, serverNow, ...(candidate ? { candidate } : {}) }, corsHeaders);
    }
    if (op === "discoverability" || op === "set_discoverability") {
      if (typeof result?.discoverable !== "boolean") throw new Error("Invalid discoverability response");
      return jsonResponse(200, { discoverable: result.discoverable }, corsHeaders);
    }
    if (op === "search") {
      if (!Array.isArray(result?.candidates) || result.candidates.length > 10) throw new Error("Invalid search response");
      const candidates = result.candidates.map(projectPerson);
      if (new Set(candidates.map(person => person.id)).size !== candidates.length || candidates.some(person => person.id.toLowerCase() === auth.user.id.toLowerCase() || person.status === "blocked" || person.username.includes("@"))) throw new Error("Invalid search response");
      return jsonResponse(200, { candidates }, corsHeaders);
    }
    const projected = op === "lookup" ? { candidate: projectPerson(result.candidate) } : {
      people: result.people.map(projectPerson), blocked: result.blocked.map(projectPerson),
    };
    await enrichFriendGuildBadges(env, auth.user.id, projected.people ?? [projected.candidate]);
    return jsonResponse(200, projected, corsHeaders);
  } catch {
    return jsonResponse(503, { message: "Friends are unavailable. Try again." }, corsHeaders);
  }
}
