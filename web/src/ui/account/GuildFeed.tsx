import "./GuildActivity.css";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { GuildReportButton, type GuildReportRun } from "./GuildReports";
import {
  GuildPrivatePhoto,
  MAX_GUILD_PHOTO_BYTES,
  type GuildPhotoRun,
} from "./GuildPhoto";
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
  reaction?: GuildPostReaction | "none";
  photoId?: string;
};
export type GuildPostReaction = "like" | "love" | "cheer";
export type ReactionSummary = Record<GuildPostReaction, number> & {
  mine: GuildPostReaction | null;
};
const reactionOptions = [
  { type: "like", label: "Like", icon: "👍" },
  { type: "love", label: "Love", icon: "❤️" },
  { type: "cheer", label: "Cheer", icon: "👏" },
] as const;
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
  reactions?: ReactionSummary;
  photoId?: string;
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
export function useGuildContent(run: ContentRun) {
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
    if (active.current || !mounted.current) return;
    const ctrl = new AbortController();
    active.current = ctrl;
    setBusy(true);
    setError("");
    try {
      const result = await action(
        AbortSignal.any([ctrl.signal, AbortSignal.timeout(15000)]),
      );
      if (!ctrl.signal.aborted && mounted.current) return result;
    } catch (err) {
      if (mounted.current && !ctrl.signal.aborted) {
        if (err instanceof GuildContentError && [401, 403, 404].includes(err.status)) {
          setRestricted(true);
          setRetry(null);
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
    if (retry && retry.command.requestId !== command.requestId) return false;
    return (
      (await work(async (signal) => {
        setNotice("");
        try {
          const response = await latest.current(endpoint, command, signal);
          if (response.ok !== true || response.id !== command.itemId)
            throw Error("Update couldn't be confirmed.");
        } catch (err) {
          if (
            mounted.current &&
            !(err instanceof GuildContentError && err.status >= 400 && err.status < 500)
          )
            setRetry({ command, endpoint });
          else if (mounted.current) setRetry(null);
          throw err;
        }
        if (signal.aborted || !mounted.current) return false;
        setRetry(null);
        setNotice("Updated.");
        try {
          await refresh(signal);
        } catch (err) {
          if (err instanceof GuildContentError && [401, 403, 404].includes(err.status))
            setRestricted(true);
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
    clearRetry: () => setRetry(null),
    allow: () => setRestricted(false),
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
  run,
  renderEvent,
  events,
  report,
  photos,
}: {
  guildId: string;
  run: ContentRun;
  renderEvent?: (item: FeedItem) => ReactNode;
  events?: ReactNode;
  report: GuildReportRun;
  photos?: GuildPhotoRun;
}) {
  const state = useGuildContent(run);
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
  const [photoFile, setPhotoFile] = useState<File | null>(null),
    [photoId, setPhotoId] = useState<string | null>(null),
    [photoUploaded, setPhotoUploaded] = useState(false),
    [photoAttempted, setPhotoAttempted] = useState(false),
    [photoBusy, setPhotoBusy] = useState(false),
    [photoError, setPhotoError] = useState(""),
    [previewURL, setPreviewURL] = useState<string | null>(null);
  const photoController = useRef<AbortController | null>(null),
    photoInput = useRef<HTMLInputElement>(null),
    photoMounted = useRef(true);
  useEffect(() => {
    photoMounted.current = true;
    return () => {
      photoMounted.current = false;
      photoController.current?.abort();
      photoController.current = null;
    };
  }, [guildId]);
  useEffect(() => {
    if (!photoFile) {
      setPreviewURL(null);
      return;
    }
    const url = URL.createObjectURL(photoFile);
    setPreviewURL(url);
    return () => URL.revokeObjectURL(url);
  }, [photoFile]);
  function clearPhoto(cancel = false) {
    if (cancel && photoAttempted && photoId && photos) {
      void photos.cancel(guildId, photoId, AbortSignal.timeout(10000)).catch(() => {
        /* Staging expiry durably removes abandoned uploads. */
      });
    }
    setPhotoFile(null);
    setPhotoId(null);
    setPhotoUploaded(false);
    setPhotoAttempted(false);
    setPhotoError("");
    if (photoInput.current) photoInput.current.value = "";
  }
  function choosePhoto(file: File | undefined) {
    if (!file) return;
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size < 1 ||
      file.size > MAX_GUILD_PHOTO_BYTES
    ) {
      setPhotoError("Choose a JPEG, PNG, or WebP photo up to 5 MB.");
      if (photoInput.current) photoInput.current.value = "";
      return;
    }
    if (photoAttempted && photoId && photos)
      void photos.cancel(guildId, photoId, AbortSignal.timeout(10000)).catch(() => {});
    setPhotoFile(file);
    setPhotoId(crypto.randomUUID());
    setPhotoAttempted(false);
    setPhotoUploaded(false);
    setPhotoError("");
  }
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
  const blocked = state.busy || !!state.retry || photoBusy;
  async function submit(command: ContentCommand) {
    if (await state.mutate("feed", command, refresh)) {
      if (command.op === "create" || command.op === "edit") {
        setDraft("");
        setEditing(null);
        clearPhoto();
      }
      if (command.op === "comment" || command.op === "edit_comment") {
        setReply("");
        setEditReply(null);
      }
      setConfirm(null);
    }
  }
  async function submitPost() {
    if (blocked || !draft.trim() || photoController.current) return;
    if (!editing && photoFile && photoId && photos && !photoUploaded) {
      const ctrl = new AbortController();
      photoController.current = ctrl;
      setPhotoBusy(true);
      setPhotoError("");
      setPhotoAttempted(true);
      try {
        await photos.upload(
          guildId,
          photoId,
          photoFile,
          AbortSignal.any([ctrl.signal, AbortSignal.timeout(30000)]),
        );
        if (ctrl.signal.aborted || !photoMounted.current) return;
        setPhotoUploaded(true);
        if (document.visibilityState !== "visible" || !navigator.onLine) {
          setPhotoError("Photo uploaded. Return to this guild and press Post.");
          return;
        }
        await issue(action("create", crypto.randomUUID(), { body: draft, photoId }));
      } catch (err) {
        if (!ctrl.signal.aborted && photoMounted.current)
          setPhotoError(
            err instanceof Error
              ? err.message
              : "Photo upload could not be confirmed. Retry Post.",
          );
      } finally {
        if (photoController.current === ctrl) {
          photoController.current = null;
          if (photoMounted.current) setPhotoBusy(false);
        }
      }
      return;
    }
    await issue(
      action(editing ? "edit" : "create", editing?.id ?? crypto.randomUUID(), {
        body: draft,
        revision: editing?.revision,
        ...(!editing && photoId ? { photoId } : {}),
      }),
    );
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
      <h4>Guild Feed</h4>
      {state.error && <p role="alert">{state.error}</p>}
      {state.notice && <p role="status">{state.notice}</p>}
      {state.retry && (
        <button
          className="toolbarButton toolbarButton--text"
          disabled={state.busy}
          onClick={() => void submit(state.retry!.command)}
        >
          Retry same update
        </button>
      )}
      <button
        className="toolbarButton toolbarButton--text"
        disabled={blocked}
        onClick={() => {
          void state.work(refresh);
        }}
      >
        Refresh
      </button>
      {state.busy && <p role="status">Loading guild activity…</p>}
      {events}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!blocked && draft.trim()) void submitPost();
        }}
      >
        <label>
          {editing ? "Edit post" : "New post"}
          <textarea
            maxLength={4000}
            required
            value={draft}
            disabled={blocked}
            onChange={(e) => setDraft(e.target.value)}
          />
        </label>
        {!editing && photos && (
          <>
            {previewURL && (
              <div className="guildLocalPhoto">
                <img src={previewURL} alt="Attached photo" />
                <button
                  type="button"
                  className="toolbarButton toolbarButton--text"
                  disabled={blocked}
                  onClick={() => clearPhoto(true)}
                >
                  Remove Photo
                </button>
              </div>
            )}
            <label>
              {photoFile ? "Replace Photo" : "Add Photo"}
              <input
                ref={photoInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={blocked}
                onChange={(e) => choosePhoto(e.target.files?.[0])}
              />
            </label>
            <p>One photo per post, shared only with this guild. Add a short caption.</p>
            {photoBusy && <p role="status">Uploading Photo…</p>}
            {photoError && <p role="alert">{photoError}</p>}
          </>
        )}
        <button
          className="toolbarButton toolbarButton--text"
          disabled={blocked || posts === null || !draft.trim()}
        >
          {" "}
          {editing ? "Save edits" : "Post"}
        </button>
        {editing && (
          <button
            className="toolbarButton toolbarButton--text"
            type="button"
            disabled={blocked}
            onClick={() => {
              setEditing(null);
              setDraft("");
            }}
          >
            Cancel
          </button>
        )}
      </form>
      {posts?.length === 0 && <p>No guild activity yet.</p>}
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
          {item.kind === "post" && item.photoId && photos && (
            <GuildPrivatePhoto id={item.photoId} run={photos} />
          )}
          {item.kind === "post" && item.reactions && (
            <div role="group" aria-label="Reactions" className="guildReactions">
              {reactionOptions.map(({ type, label, icon }) => (
                <button
                  key={type}
                  type="button"
                  className="toolbarButton toolbarButton--text"
                  disabled={blocked}
                  aria-label={label}
                  aria-pressed={item.reactions!.mine === type}
                  aria-description={String(item.reactions![type])}
                  onClick={() =>
                    void issue(
                      action("react", item.id, {
                        reaction: item.reactions!.mine === type ? "none" : type,
                      }),
                    )
                  }
                >
                  <span aria-hidden="true">
                    {icon} {item.reactions![type]}
                  </span>
                </button>
              ))}
            </div>
          )}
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
              disabled={blocked || !!photoFile}
              onClick={() => {
                setEditing(item);
                setDraft(item.body);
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
