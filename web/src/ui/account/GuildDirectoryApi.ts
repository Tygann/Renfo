import {
  crestPresets,
  emblemColors,
  emblemShapes,
  validGuildTag,
  type GuildBadgeValue,
} from "./GuildIdentity";

export type DirectoryCard = GuildBadgeValue & {
  id: string;
  name: string;
  memberCount: number;
};
export type DirectoryDetail = {
  guild: DirectoryCard & { description: string };
  joinRequestId: string | null;
};
export type DirectoryOwnRequest = {
  joinRequestId: string;
  createdAt: string;
  guild: DirectoryCard;
};
export type DirectoryPendingRequest = {
  joinRequestId: string;
  applicantId: string;
  username: string;
  createdAt: string;
};
export type DirectoryPage<T> = { items: T[]; hasMore: boolean };
export type DirectoryReason = "harassment" | "objectionable" | "spam" | "other";
type PageArgs = { after?: string };
type Change = { guildId: string; requestId: string };
type Operations = {
  search: { query: string } & PageArgs;
  detail: { guildId: string };
  visibility: { guildId: string };
  my_requests: PageArgs;
  hidden: PageArgs;
  pending: { guildId: string } & PageArgs;
  set_discoverable: Change & { discoverable: boolean };
  request: Change;
  withdraw: Change & { joinRequestId: string };
  approve: Change & { joinRequestId: string };
  decline: Change & { joinRequestId: string };
  hide: Change;
  unhide: Change;
  report: Change & { reason: DirectoryReason };
};
export type DirectoryOp = keyof Operations;
export type DirectoryCommand<K extends DirectoryOp = DirectoryOp> = {
  [P in K]: { op: P } & Operations[P];
}[K];
type Acknowledgement = { ok: true; guildId: string };
type Results = {
  search: DirectoryPage<DirectoryCard>;
  hidden: DirectoryPage<DirectoryCard>;
  my_requests: DirectoryPage<DirectoryOwnRequest>;
  pending: DirectoryPage<DirectoryPendingRequest>;
  detail: DirectoryDetail;
  visibility: { discoverable: boolean };
  set_discoverable: Acknowledgement;
  request: Acknowledgement;
  withdraw: Acknowledgement;
  approve: Acknowledgement;
  decline: Acknowledgement;
  hide: Acknowledgement;
  unhide: Acknowledgement;
  report: Acknowledgement;
};
export type DirectoryResult<K extends DirectoryOp = DirectoryOp> = Results[K];
export type DirectoryRun = <T extends DirectoryCommand>(
  command: T,
  signal: AbortSignal,
) => Promise<DirectoryResult<T["op"]>>;
export class DirectoryError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
export function isDirectoryMutation(command: DirectoryCommand) {
  return "requestId" in command;
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function id(v: unknown): v is string {
  return typeof v === "string" && uuid.test(v);
}
function text(v: unknown, max: number, min = 0): v is string {
  return (
    typeof v === "string" &&
    v.length <= max &&
    v.trim().length >= min &&
    ![...v].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
  );
}
function obj(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v))
    throw Error("Invalid Guild directory response.");
  return v as Record<string, unknown>;
}
function fail(): never {
  throw Error("Invalid Guild directory response. Refresh and try again.");
}
function card(raw: unknown): DirectoryCard {
  const v = obj(raw);
  if (
    !id(v.id) ||
    !text(v.name, 80, 1) ||
    typeof v.tag !== "string" ||
    !validGuildTag(v.tag) ||
    v.tag !== v.tag.toUpperCase() ||
    typeof v.crest !== "string" ||
    !Object.hasOwn(crestPresets, v.crest) ||
    typeof v.emblemColor !== "string" ||
    !Object.hasOwn(emblemColors, v.emblemColor) ||
    typeof v.emblemShape !== "string" ||
    !Object.hasOwn(emblemShapes, v.emblemShape) ||
    typeof v.memberCount !== "number" ||
    !Number.isSafeInteger(v.memberCount) ||
    v.memberCount < 0
  )
    fail();
  return {
    id: v.id,
    name: v.name,
    tag: v.tag,
    crest: v.crest as DirectoryCard["crest"],
    emblemColor: v.emblemColor as DirectoryCard["emblemColor"],
    emblemShape: v.emblemShape as DirectoryCard["emblemShape"],
    memberCount: v.memberCount,
  };
}
function created(v: unknown): v is string {
  return typeof v === "string" && Number.isFinite(Date.parse(v));
}
function own(raw: unknown): DirectoryOwnRequest {
  const v = obj(raw);
  if (!id(v.joinRequestId) || !created(v.createdAt)) fail();
  return { joinRequestId: v.joinRequestId, createdAt: v.createdAt, guild: card(v.guild) };
}
function pending(raw: unknown): DirectoryPendingRequest {
  const v = obj(raw);
  if (
    !id(v.joinRequestId) ||
    !id(v.applicantId) ||
    !created(v.createdAt) ||
    !text(v.username, 100, 1) ||
    v.username.includes("@")
  )
    fail();
  return {
    joinRequestId: v.joinRequestId,
    applicantId: v.applicantId,
    createdAt: v.createdAt,
    username: v.username,
  };
}
export function directoryCursor(
  v: DirectoryCard | DirectoryOwnRequest | DirectoryPendingRequest,
) {
  return "joinRequestId" in v ? v.joinRequestId : v.id;
}
function page<T extends DirectoryCard | DirectoryOwnRequest | DirectoryPendingRequest>(
  raw: unknown,
  map: (v: unknown) => T,
): DirectoryPage<T> {
  const v = obj(raw);
  if (
    !Array.isArray(v.items) ||
    v.items.length > 20 ||
    typeof v.hasMore !== "boolean" ||
    (v.hasMore && v.items.length !== 20)
  )
    fail();
  const items = v.items.map(map);
  if (new Set(items.map(directoryCursor)).size !== items.length) fail();
  return { items, hasMore: v.hasMore };
}
export function normalizeDirectoryQuery(query: string) {
  return text(query, 80) ? query.trim().toLowerCase() : null;
}
export function parseDirectoryResponse<T extends DirectoryCommand>(
  command: T,
  raw: unknown,
): DirectoryResult<T["op"]> {
  const request: DirectoryCommand = command;
  let parsed: DirectoryResult;
  switch (request.op) {
    case "search":
    case "hidden":
      parsed = page(raw, card);
      break;
    case "my_requests":
      parsed = page(raw, own);
      break;
    case "pending":
      parsed = page(raw, pending);
      break;
    case "detail": {
      const v = obj(raw),
        g = obj(v.guild),
        c = card(g);
      if (
        c.id !== request.guildId ||
        !text(g.description, 500) ||
        (v.joinRequestId !== null && !id(v.joinRequestId))
      )
        fail();
      parsed = {
        guild: { ...c, description: g.description },
        joinRequestId: v.joinRequestId,
      };
      break;
    }
    case "visibility": {
      const v = obj(raw);
      if (typeof v.discoverable !== "boolean") fail();
      parsed = { discoverable: v.discoverable };
      break;
    }
    default: {
      const v = obj(raw);
      if (v.ok !== true || v.guildId !== request.guildId) fail();
      parsed = { ok: true, guildId: request.guildId };
      break;
    }
  }
  return parsed as DirectoryResult<T["op"]>;
}
