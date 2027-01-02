import { requireAuthenticatedUser } from "../domain/auth.js";
import { meetupRpc } from "../domain/meetups.js";
import { jsonResponse } from "../lib/http.js";
import { readBounded } from "./friends.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id = value => typeof value === "string" && uuid.test(value);
const kind = value => ["friend", "guild"].includes(value);
const reason = value => ["harassment", "objectionable", "spam", "other"].includes(value);
const date = value => typeof value === "string" && value.length <= 40 && /(Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value));
const str = (value, max) => typeof value === "string" && value.length <= max && value.trim().length > 0;
const bool = value => typeof value === "boolean";
const errors = {
  not_signed_in: [401, "Sign in to continue."],
  invalid_request: [400, "Invalid messaging request."],
  content_rejected: [400, "That text does not meet community standards. Revise it and try again."],
  unavailable: [404, "This conversation is unavailable."],
  not_authorized: [403, "Access unavailable."],
  refresh_required: [409, "Refresh before trying again."],
  try_later: [429, "Please wait before trying again."],
};

function validate(body) {
  const op = body?.op, args = {};
  if (op === "reports") return { op, args };
  if (op === "resolve") {
    if (!id(body.reportId) || !["dismiss", "remove"].includes(body.action)) return null;
    return { op, args: { reportId: body.reportId, action: body.action } };
  }
  if (!["list", "inbox", "send", "read", "mute", "report"].includes(op)) return null;
  if (op !== "inbox") {
    if (!kind(body.kind) || !id(body.targetId)) return null;
    Object.assign(args, { kind: body.kind, targetId: body.targetId });
  }
  if (op === "list" || op === "inbox") {
    if (body.beforeId !== undefined || body.beforeAt !== undefined) {
      if (!id(body.beforeId) || !date(body.beforeAt)) return null;
      Object.assign(args, { beforeId: body.beforeId, beforeAt: body.beforeAt });
    }
  } else if (op === "mute") {
    if (!bool(body.muted)) return null;
    args.muted = body.muted;
  } else {
    if (!id(body.messageId)) return null;
    args.messageId = body.messageId;
    if (op === "send") {
      if (!str(body.body, 2000)) return null;
      args.body = body.body.trim();
    } else if (op === "report") {
      if (!reason(body.reason)) return null;
      args.reason = body.reason;
    }
  }
  return { op, args };
}

function message(row) {
  if (!id(row?.id) || !id(row.authorId) || !str(row.username,100) ||
      !str(row.body,2000) || !date(row.sentAt) || !bool(row.mine)) throw Error("Invalid message");
  return { id: row.id, authorId: row.authorId, username: row.username, body: row.body, sentAt: row.sentAt, mine: row.mine };
}

function conversation(row) {
  if (!id(row?.id) || !id(row.targetId) || !kind(row.kind) || !str(row.title,100) ||
      !date(row.latestAt) || !bool(row.muted) || !bool(row.unread)) throw Error("Invalid conversation");
  return { id: row.id, targetId: row.targetId, kind: row.kind, title: row.title, latestAt: row.latestAt, muted: row.muted, unread: row.unread };
}

function report(row) {
  if (!id(row?.id) || !kind(row.kind) || !reason(row.reason) || !date(row.createdAt) ||
      !(row.content === null || str(row.content,2000))) throw Error("Invalid report");
  return { id: row.id, kind: row.kind, reason: row.reason, createdAt: row.createdAt, content: row.content };
}

export async function handleMessagesRequest(request, env, corsHeaders) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse(405, { message: "Method not allowed." }, corsHeaders);
  try {
    const auth = await requireAuthenticatedUser(request, env, corsHeaders);
    if (auth.errorResponse) return auth.errorResponse;
    if (!id(auth.user.id) || auth.user.is_anonymous === true) return jsonResponse(401, { message: "Sign in to continue." }, corsHeaders);
    let body;
    try { body = await readBounded(request, 12000); } catch { return jsonResponse(400, { message: "Invalid messaging request." }, corsHeaders); }
    const validated = validate(body);
    if (!validated) return jsonResponse(400, { message: "Invalid messaging request." }, corsHeaders);
    const { op, args } = validated;
    const result = await meetupRpc(env, "renfo_message_command", { actor: auth.user.id, op, args });
    if (result?.error) {
      const [status, message] = errors[result.error] ?? [503, "Unable to load messages. Try again."];
      return jsonResponse(status, { message }, corsHeaders);
    }
    if (op === "reports") {
      if (!Array.isArray(result?.items) || result.items.length > 20) throw Error("Invalid reports");
      return jsonResponse(200, { items: result.items.map(report) }, corsHeaders);
    }
    if (op === "inbox" || op === "list") {
      if (!Array.isArray(result?.items) || result.items.length > 30 || !bool(result.hasMore)) throw Error("Invalid page");
      if (op === "inbox") return jsonResponse(200, { items: result.items.map(conversation), hasMore: result.hasMore }, corsHeaders);
      if (!bool(result.muted) || !bool(result.unread)) throw Error("Invalid conversation");
      const items = result.items.map(message);
      // Never accept an upstream claim that someone else's message is mine.
      if (items.some(item => item.mine !== (item.authorId.toLowerCase() === auth.user.id.toLowerCase()))) throw Error("Invalid message author");
      return jsonResponse(200, { items, hasMore: result.hasMore, muted: result.muted, unread: result.unread }, corsHeaders);
    }
    if (result?.ok !== true) throw Error("Invalid acknowledgement");
    if (op === "mute") {
      if (result.muted !== args.muted) throw Error("Invalid preference");
      return jsonResponse(200, { ok: true, muted: result.muted }, corsHeaders);
    }
    if (!id(result.id) || (["send","read"].includes(op) && result.id.toLowerCase() !== args.messageId.toLowerCase())) throw Error("Invalid acknowledgement");
    return jsonResponse(200, { ok: true, id: result.id }, corsHeaders);
  } catch {
    return jsonResponse(503, { message: "Unable to load messages. Try again." }, corsHeaders);
  }
}
