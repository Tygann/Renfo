import "./GuildActivity.css";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { IconToolbarButton } from "../shared/TouchToolbar";
import { StockToolbarGlyph } from "../shared/StockToolbarGlyph";
import { SocialAction, SocialEmpty } from "./SocialPresentation";
import { GuildComposeDialog } from "./GuildComposeDialog";
import { GuildReportButton, type GuildReportRun } from "./GuildReports";
import {
  socialSession,
  guildScope,
  rememberGuildActivity,
  clearGuildActivityRoute,
  isSocialSessionCurrent,
} from "./SocialSession";
export type ContentCommand = {
  op: string;
  guildId: string;
  itemId?: string;
  postId?: string;
  requestId?: string;
  body?: string;
  revision?: number;
  pinned?: boolean;
  beforeId?: string;
  beforeAt?: string;
  beforePinned?: boolean;
  afterId?: string;
  afterAt?: string;
  title?: string;
  festivalId?: number;
  startsAt?: string;
  endsAt?: string;
  timezone?: string;
  meetingSpot?: string;
  response?: string;
  shareResponse?: boolean;
  afterAttendeeId?: string;
  meetingPoint?: { latitude: number; longitude: number };
  clearMeetingPoint?: boolean;
};
export type FeedItem = {
  id: string;
  authorId: string;
  username: string;
  body: string;
  createdAt: string;
  revision: number;
  canEdit: boolean;
  canDelete: boolean;
  kind?: "post" | "event";
  pinned?: boolean;
  canPin?: boolean;
};
export type EventItem = {
  id: string;
  title: string;
  festivalId: number | null;
  festivalName: string | null;
  startsAt: string;
  endsAt: string;
  timezone: string;
  meetingSpot: string;
  cancelled: boolean;
  revision: number;
  canManage?: boolean;
  canReport?: boolean;
  response?: string | null;
  counts?: { going: number; maybe: number; notGoing: number };
  meetingPoint?: { latitude: number; longitude: number } | null;
  shareResponse?: boolean;
  attendees?: {
    id: string;
    username: string;
    response: "going" | "maybe" | "not_going";
  }[];
  moreAttendees?: boolean;
};
export type ContentResponse = {
  items?: FeedItem[] | EventItem[];
  event?: EventItem;
  ok?: boolean;
  id?: string;
};
export type ContentRun = (
  endpoint: "feed" | "events",
  command: ContentCommand,
  signal: AbortSignal,
) => Promise<ContentResponse>;
export class GuildContentError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
type Pending = { command: ContentCommand; endpoint: "feed" | "events" };
export function useGuildContent(
  run: ContentRun,
  owner: string,
  guildId: string,
  endpoint: "feed" | "events",
) {
  const scope = useRef(socialSession(owner)).current;
  const key = `${guildScope(guildId)}${endpoint}:pending`;
  const draftKey = `${guildScope(guildId)}${endpoint}:draft`;
  const verified = useRef(false);
  function restrictedAccess() {
    verified.current = false;
    scope?.clear(`${guildScope(guildId)}${endpoint}:`);
    clearGuildActivityRoute(scope, guildId, endpoint);
    setRestricted(true);
    setRetry(null);
  }
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [retry, setRetry] = useState<Pending | null>(null),
    [restricted, setRestricted] = useState(false);
  const active = useRef<AbortController | null>(null),
    mounted = useRef(false),
    latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      active.current?.abort();
      active.current = null;
    };
  }, []);
  async function work<T>(
    action: (signal: AbortSignal) => Promise<T>,
  ): Promise<T | undefined> {
    if (active.current || !mounted.current || !isSocialSessionCurrent(scope)) return;
    const ctrl = new AbortController();
    active.current = ctrl;
    setBusy(true);
    setError("");
    try {
      const result = await action(
        AbortSignal.any([ctrl.signal, AbortSignal.timeout(15000)]),
      );
      if (!ctrl.signal.aborted && mounted.current && isSocialSessionCurrent(scope))
        return result;
    } catch (err) {
      if (mounted.current && !ctrl.signal.aborted) {
        if (err instanceof GuildContentError && [401, 403, 404].includes(err.status)) {
          restrictedAccess();
        }
        setError(err instanceof Error ? err.message : "Could not connect. Try again.");
      }
    } finally {
      if (mounted.current && active.current === ctrl) {
        active.current = null;
        setBusy(false);
      }
    }
  }
  async function request(endpoint: "feed" | "events", command: ContentCommand) {
    return work((signal) => latest.current(endpoint, command, signal));
  }
  async function mutate(
    endpoint: "feed" | "events",
    command: ContentCommand,
    refresh: (signal: AbortSignal) => Promise<void>,
  ) {
    const saved = scope?.read<Pending>(key);
    if (!verified.current || (saved && saved.command.requestId !== command.requestId))
      return false;
    return (
      (await work(async (signal) => {
        scope?.write(key, { command, endpoint });
        rememberGuildActivity(scope, guildId, endpoint);
        setNotice("");
        try {
          const response = await latest.current(endpoint, command, signal);
          if (response.ok !== true || response.id !== command.itemId)
            throw Error("Update couldn't be confirmed.");
        } catch (err) {
          if (
            mounted.current &&
            !(
              err instanceof GuildContentError &&
              err.status >= 400 &&
              err.status < 500 &&
              ![408, 429].includes(err.status)
            )
          )
            setRetry({ command, endpoint });
          else if (mounted.current) {
            scope?.write(key, null);
            setRetry(null);
            clearGuildActivityRoute(scope, guildId, endpoint);
          }
          throw err;
        }
        if (signal.aborted || !mounted.current || !isSocialSessionCurrent(scope))
          return false;
        scope?.write(key, null);
        // An acknowledged write must never leave a draft that appears to be
        // unsent if the following read is interrupted.
        if (["create", "edit"].includes(command.op)) scope?.write(draftKey, null);
        setRetry(null);
        clearGuildActivityRoute(scope, guildId, endpoint);
        setNotice("Updated.");
        try {
          await refresh(signal);
        } catch (err) {
          if (err instanceof GuildContentError && [401, 403, 404].includes(err.status))
            restrictedAccess();
          setError("Update confirmed, but the activity could not refresh.");
        }
        return true;
      })) === true
    );
  }
  return {
    busy,
    error,
    notice,
    retry,
    restricted,
    allow: () => {
      verified.current = true;
      setRestricted(false);
      setRetry(scope?.read<Pending>(key) ?? null);
    },
    scope,
    draftKey,
    saveDraft: <T,>(value: T | null) => {
      scope?.write(draftKey, value);
      if (value !== null) rememberGuildActivity(scope, guildId, endpoint);
      else clearGuildActivityRoute(scope, guildId, endpoint);
    },
    work,
    request,
    mutate,
  };
}
export function feedPage(
  items: FeedItem[],
  guildId: string,
  commentsFor?: string,
): ContentCommand {
  const last = items.at(-1);
  return {
    op: commentsFor ? "comments" : "list",
    guildId,
    ...(commentsFor ? { postId: commentsFor } : {}),
    ...(last
      ? {
          beforeId: last.id,
          beforeAt: last.createdAt,
          ...(commentsFor ? {} : { beforePinned: last.pinned === true }),
        }
      : {}),
  };
}
export function mergeFeed(previous: FeedItem[], next: FeedItem[]) {
  return [...previous, ...next.filter((x) => !previous.some((p) => p.id === x.id))];
}
export function GuildFeed({
  guildId,
  owner,
  run,
  renderEvent,
  events,
  report,
  onLockChange,
}: {
  onLockChange: (locked: boolean) => void;
  guildId: string;
  owner: string;
  run: ContentRun;
  renderEvent?: (item: FeedItem) => ReactNode;
  events?: ReactNode;
  report: GuildReportRun;
}) {
  const state = useGuildContent(run, owner, guildId, "feed");
  const restored = useRef(false);
  const [compose, setCompose] = useState(false);
  const [posts, setPosts] = useState<FeedItem[] | null>(null),
    [more, setMore] = useState(false),
    [draft, setDraft] = useState(""),
    [editing, setEditing] = useState<FeedItem | null>(null);
  const [selected, setSelected] = useState<string | null>(null),
    [comments, setComments] = useState<FeedItem[] | null>(null),
    [commentMore, setCommentMore] = useState(false),
    [reply, setReply] = useState(""),
    [editReply, setEditReply] = useState<FeedItem | null>(null),
    [confirm, setConfirm] = useState<ContentCommand | null>(null);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const valid = (data: ContentResponse) => {
    if (!Array.isArray(data.items) || data.items.length > 20)
      throw Error("Invalid Guild feed response.");
    return data.items as FeedItem[];
  };
  async function refresh(signal: AbortSignal) {
    const page = valid(await run("feed", feedPage([], guildId), signal));
    if (signal.aborted) return;
    state.allow();
    setPosts(page);
    setMore(page.length === 20);
    if (!restored.current) {
      restored.current = true;
      const saved = state.scope?.read<{
        body: string;
        editId?: string;
        revision?: number;
      }>(state.draftKey);
      const edit = saved?.editId
        ? page.find(
            (p) => p.id === saved.editId && p.canEdit && p.revision === saved.revision,
          )
        : null;
      if (saved && (!saved.editId || edit)) {
        setDraft(saved.body);
        setEditing(edit ?? null);
        setCompose(true);
      } else if (saved) state.saveDraft(null);
    }
    if (selectedRef.current && !page.some((p) => p.id === selectedRef.current)) {
      selectedRef.current = null;
      setSelected(null);
      setComments(null);
    }
    if (selectedRef.current) {
      const id = selectedRef.current;
      const replies = valid(await run("feed", feedPage([], guildId, id), signal));
      if (!signal.aborted && selectedRef.current === id) {
        setComments(replies);
        setCommentMore(replies.length === 20);
      }
    }
  }
  useEffect(() => {
    void state.work(refresh);
  }, [guildId]);
  const blocked = state.busy || !!state.retry;
  useEffect(() => {
    onLockChange(blocked || compose);
    return () => onLockChange(false);
  }, [blocked, compose, onLockChange]);
  async function submit(command: ContentCommand) {
    if (await state.mutate("feed", command, refresh)) {
      state.saveDraft(null);
      setCompose(false);
      setDraft("");
      setEditing(null);
      setReply("");
      setEditReply(null);
      setConfirm(null);
    }
  }
  async function issue(command: ContentCommand) {
    return submit({ ...command, requestId: crypto.randomUUID() });
  }
  async function choose(id: string) {
    setSelected(id);
    selectedRef.current = id;
    setComments(null);
    setReply("");
    setEditReply(null);
    await state.work(async (signal) => {
      const page = valid(await run("feed", feedPage([], guildId, id), signal));
      if (!signal.aborted && selectedRef.current === id) {
        setComments(page);
        setCommentMore(page.length === 20);
      }
    });
  }
  async function nextPage(isComment: boolean) {
    const id = selectedRef.current,
      old = isComment ? (comments ?? []) : (posts ?? []);
    await state.work(async (signal) => {
      const page = valid(
        await run(
          "feed",
          feedPage(old, guildId, isComment ? (id ?? undefined) : undefined),
          signal,
        ),
      );
      if (signal.aborted || (isComment && id !== selectedRef.current)) return;
      if (isComment) {
        setComments(mergeFeed(old, page));
        setCommentMore(page.length === 20);
      } else {
        setPosts(mergeFeed(old, page));
        setMore(page.length === 20);
      }
    });
  }
  const action = (op: string, itemId: string, extra: Partial<ContentCommand> = {}) => ({
    op,
    guildId,
    itemId,
    ...extra,
  });
  if (state.restricted)
    return (
      <section className="guildActivity" aria-label="Guild feed">
        <h4>Guild Feed</h4>
        <p role="alert">{state.error || "Activity unavailable."}</p>
        <button
          className="toolbarButton toolbarButton--text"
          disabled={state.busy}
          onClick={() => void state.work(refresh)}
        >
          Check access again
        </button>
      </section>
    );
  return (
    <section className="guildActivity" aria-label="Guild feed" aria-busy={state.busy}>
      {!compose && state.error && <p role="alert">{state.error}</p>}
      {state.notice && <p role="status">{state.notice}</p>}
      {!compose && state.retry && (
        <button
          className="toolbarButton toolbarButton--text"
          disabled={state.busy}
          onClick={() => void submit(state.retry!.command)}
        >
          Retry same update
        </button>
      )}
      {state.busy && <p role="status">Loading guild activity…</p>}
      {events}
      <div className="guildSectionToolbar">
        <IconToolbarButton
          aria-label="Refresh"
          title="Refresh"
          disabled={blocked}
          onClick={() => void state.work(refresh)}
        >
          <StockToolbarGlyph name="refresh-cw" />
        </IconToolbarButton>
        <SocialAction
          disabled={blocked || posts === null}
          onClick={() => {
            state.saveDraft({ body: "" });
            setCompose(true);
          }}
        >
          New Post
        </SocialAction>
      </div>
      {compose && (
        <GuildComposeDialog
          title={editing ? "Edit Post" : "New Post"}
          blocked={blocked}
          onCancel={() => {
            state.saveDraft(null);
            setCompose(false);
            setEditing(null);
            setDraft("");
          }}
        >
          {state.error && <p role="alert">{state.error}</p>}
          {state.retry && (
            <button
              className="toolbarButton toolbarButton--text"
              disabled={state.busy}
              onClick={() => void submit(state.retry!.command)}
            >
              Retry same update
            </button>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!blocked && draft.trim())
                void issue(
                  action(
                    editing ? "edit" : "create",
                    editing?.id ?? crypto.randomUUID(),
                    {
                      body: draft,
                      revision: editing?.revision,
                    },
                  ),
                );
            }}
          >
            <label>
              {editing ? "Edit post" : "New post"}
              <textarea
                maxLength={4000}
                required
                value={draft}
                disabled={blocked}
                onChange={(e) => {
                  setDraft(e.target.value);
                  state.saveDraft({
                    body: e.target.value,
                    editId: editing?.id,
                    revision: editing?.revision,
                  });
                }}
              />
            </label>
            <button
              className="toolbarButton toolbarButton--text"
              disabled={blocked || posts === null || !draft.trim()}
            >
              {" "}
              {editing ? "Save edits" : "Post"}
            </button>
            <button
              className="toolbarButton toolbarButton--text"
              type="button"
              disabled={blocked}
              onClick={() => {
                state.saveDraft(null);
                setCompose(false);
                setEditing(null);
                setDraft("");
              }}
            >
              Cancel
            </button>
          </form>
        </GuildComposeDialog>
      )}
      {posts?.length === 0 && (
        <SocialEmpty
          icon="users"
          title="No guild activity yet."
          description="Share an update with your guild."
        />
      )}
      {posts?.map((item) => (
        <article
          key={item.id}
          aria-label={`${item.kind === "event" ? "Event" : "Post"} by ${item.username}`}
        >
          <p>
            <strong>{item.username}</strong>
            {item.pinned ? " · Pinned" : ""}
          </p>
          <time dateTime={item.createdAt}>
            {new Date(item.createdAt).toLocaleString()}
          </time>
          <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{item.body}</p>
          {item.kind === "event" && renderEvent?.(item)}
          {!item.canEdit && (
            <GuildReportButton
              guildId={guildId}
              kind={item.kind === "event" ? "event" : "post"}
              targetId={item.id}
              run={report}
            />
          )}
          <button
            className="toolbarButton toolbarButton--text"
            disabled={blocked}
            aria-expanded={selected === item.id}
            onClick={() => {
              if (selected === item.id) {
                setSelected(null);
                selectedRef.current = null;
                setComments(null);
              } else void choose(item.id);
            }}
          >
            Comments
          </button>
          {item.kind === "post" && item.canEdit && (
            <button
              className="toolbarButton toolbarButton--text"
              disabled={blocked}
              onClick={() => {
                setEditing(item);
                setDraft(item.body);
                state.saveDraft({
                  body: item.body,
                  editId: item.id,
                  revision: item.revision,
                });
                setCompose(true);
              }}
            >
              Edit
            </button>
          )}
          {item.kind === "post" && item.canPin && (
            <button
              className="toolbarButton toolbarButton--text"
              disabled={blocked}
              onClick={() => void issue(action("pin", item.id, { pinned: !item.pinned }))}
            >
              {item.pinned ? "Unpin" : "Pin"}
            </button>
          )}
          {item.kind === "post" && item.canDelete && (
            <button
              className="toolbarButton toolbarButton--text"
              disabled={blocked}
              onClick={() => setConfirm(action("delete", item.id))}
            >
              Delete
            </button>
          )}
          {selected === item.id && (
            <section aria-label="Comments">
              {comments?.length === 0 && <p>No comments yet.</p>}
              {comments?.map((c) => (
                <article key={c.id} aria-label={`Comment by ${c.username}`}>
                  <strong>{c.username}</strong>
                  <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                    {c.body}
                  </p>
                  {!c.canEdit && (
                    <GuildReportButton
                      guildId={guildId}
                      kind="comment"
                      targetId={c.id}
                      run={report}
                    />
                  )}
                  {c.canEdit && (
                    <button
                      className="toolbarButton toolbarButton--text"
                      disabled={blocked}
                      onClick={() => {
                        setEditReply(c);
                        setReply(c.body);
                      }}
                    >
                      Edit comment
                    </button>
                  )}
                  {c.canDelete && (
                    <button
                      className="toolbarButton toolbarButton--text"
                      disabled={blocked}
                      onClick={() => setConfirm(action("delete_comment", c.id))}
                    >
                      Delete comment
                    </button>
                  )}
                </article>
              ))}
              {commentMore && (
                <button
                  className="toolbarButton toolbarButton--text"
                  disabled={blocked}
                  onClick={() => void nextPage(true)}
                >
                  Older comments
                </button>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!blocked && reply.trim())
                    void issue(
                      action(
                        editReply ? "edit_comment" : "comment",
                        editReply?.id ?? crypto.randomUUID(),
                        { body: reply, postId: item.id, revision: editReply?.revision },
                      ),
                    );
                }}
              >
                <label>
                  {editReply ? "Edit comment" : "Comment"}
                  <textarea
                    required
                    maxLength={2000}
                    value={reply}
                    disabled={blocked}
                    onChange={(e) => setReply(e.target.value)}
                  />
                </label>
                <button
                  className="toolbarButton toolbarButton--text"
                  disabled={blocked || !reply.trim()}
                >
                  {editReply ? "Save" : "Comment"}
                </button>
                {editReply && (
                  <button
                    className="toolbarButton toolbarButton--text"
                    type="button"
                    onClick={() => {
                      setEditReply(null);
                      setReply("");
                    }}
                  >
                    Cancel
                  </button>
                )}
              </form>
            </section>
          )}
        </article>
      ))}
      {more && (
        <button
          className="toolbarButton toolbarButton--text"
          disabled={blocked}
          onClick={() => void nextPage(false)}
        >
          Older posts
        </button>
      )}
      {confirm && (
        <div role="group" aria-label="Confirm deletion">
          <p>Delete this item?</p>
          <button
            className="toolbarButton toolbarButton--text"
            disabled={blocked}
            onClick={() => void issue(confirm)}
          >
            Confirm Delete
          </button>
          <button
            className="toolbarButton toolbarButton--text"
            disabled={state.busy}
            onClick={() => setConfirm(null)}
          >
            Cancel
          </button>
        </div>
      )}
    </section>
  );
}
