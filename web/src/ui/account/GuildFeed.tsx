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
  shareResponse?: boolean;
  afterAttendeeId?: string;
  meetingPoint?: { latitude: number; longitude: number };
  clearMeetingPoint?: boolean;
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
  photos,
}: {
  onLockChange: (locked: boolean) => void;
  guildId: string;
  owner: string;
  run: ContentRun;
  renderEvent?: (item: FeedItem) => ReactNode;
  events?: ReactNode;
  report: GuildReportRun;
  photos?: GuildPhotoRun;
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
  const [photoFile, setPhotoFile] = useState<File | null>(null),
    [photoId, setPhotoId] = useState<string | null>(null),
    [photoUploaded, setPhotoUploaded] = useState(false),
    [photoAttempted, setPhotoAttempted] = useState(false),
    [photoBusy, setPhotoBusy] = useState(false),
    [photoError, setPhotoError] = useState(""),
    [previewURL, setPreviewURL] = useState<string | null>(null);
  // User-picked local files and their upload receipt may survive an in-memory
  // composer remount; never store a downloaded Guild image here.
  const photoDraftKey = state.draftKey + ":photo";
  const replyDraftKey = state.draftKey + ":reply";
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
    state.scope?.write(photoDraftKey, null);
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
    const id = crypto.randomUUID();
    state.scope?.write(photoDraftKey, { file, id, attempted: false, uploaded: false });
    setPhotoFile(file);
    setPhotoId(id);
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
        const photo = state.scope?.read<{
          file: File;
          id: string;
          attempted: boolean;
          uploaded: boolean;
        }>(photoDraftKey);
        if (photo && !edit) {
          setPhotoFile(photo.file);
          setPhotoId(photo.id);
          setPhotoAttempted(photo.attempted);
          setPhotoUploaded(photo.uploaded);
        }
      } else if (saved) {
        state.saveDraft(null);
        clearPhoto();
      }
      const savedReply = state.scope?.read<{ postId: string; body: string }>(
        replyDraftKey,
      );
      if (savedReply && page.some((p) => p.id === savedReply.postId)) {
        selectedRef.current = savedReply.postId;
        setSelected(savedReply.postId);
        setReply(savedReply.body);
      } else if (savedReply) state.scope?.write(replyDraftKey, null);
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
  useEffect(() => {
    if (!state.restricted) return;
    photoController.current?.abort();
    photoController.current = null;
    setPhotoBusy(false);
    clearPhoto();
    setCompose(false);
    setEditing(null);
    setDraft("");
    setPosts(null);
    setSelected(null);
    setComments(null);
    setReply("");
    setEditReply(null);
    // Access loss clears all user-entry state and ephemeral media.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.restricted]);
  const blocked = state.busy || !!state.retry || photoBusy;
  useEffect(() => {
    onLockChange(blocked || compose);
    return () => onLockChange(false);
  }, [blocked, compose, onLockChange]);
  async function submit(command: ContentCommand) {
    if (await state.mutate("feed", command, refresh)) {
      if (command.op === "create" || command.op === "edit") {
        state.saveDraft(null);
        setCompose(false);
        setDraft("");
        setEditing(null);
        clearPhoto();
      }
      if (command.op === "comment" || command.op === "edit_comment") {
        state.scope?.write(replyDraftKey, null);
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
      state.scope?.write(photoDraftKey, {
        file: photoFile,
        id: photoId,
        attempted: true,
        uploaded: false,
      });
      try {
        await photos.upload(
          guildId,
          photoId,
          photoFile,
          AbortSignal.any([ctrl.signal, AbortSignal.timeout(30000)]),
        );
        if (ctrl.signal.aborted || !photoMounted.current) return;
        state.scope?.write(photoDraftKey, {
          file: photoFile,
          id: photoId,
          attempted: true,
          uploaded: true,
        });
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
    state.scope?.write(replyDraftKey, { postId: id, body: "" });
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
            clearPhoto(true);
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
                <p>
                  One photo per post, shared only with this guild. Add a short caption.
                </p>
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
            <button
              className="toolbarButton toolbarButton--text"
              type="button"
              disabled={blocked}
              onClick={() => {
                state.saveDraft(null);
                setCompose(false);
                setEditing(null);
                setDraft("");
                clearPhoto(true);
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
                state.scope?.write(replyDraftKey, null);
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
                    onChange={(e) => {
                      setReply(e.target.value);
                      state.scope?.write(replyDraftKey, {
                        postId: item.id,
                        body: e.target.value,
                      });
                    }}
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
