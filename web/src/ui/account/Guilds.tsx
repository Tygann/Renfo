import {
  SocialAction,
  SocialEmpty,
  SocialRefresh,
  SocialPrimary,
  useSocialBackAction,
} from "./SocialPresentation";
import { invitationOrigin, isInvitationOrigin } from "./InvitationOrigin";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { GlassSegmented, GlassSegmentedItem } from "@tygann/glasskit/react";
import { glassControlThemes } from "@tygann/glasskit/theme";
import { useTouchControls } from "../shared/ControlDensity";
import { AppIcon } from "../shared/AppIcon";
import type { GuildPhotoRun } from "./GuildPhoto";
import type { ContentRun } from "./GuildFeed";
import { GuildActivity } from "./GuildEvents";
import { GuildComposeDialog } from "./GuildComposeDialog";
import { InviteQRCode } from "./InviteQRCode";
import { GuildMemberTitleEditor, memberTitle } from "./GuildMemberTitle";
import {
  GuildAnnouncementSettings,
  type GuildAnnouncementRun,
} from "./GuildAnnouncementSettings";
import {
  GuildBadge,
  GuildTagField,
  GuildTagStatus,
  GuildEmblemFields,
  GuildEmblem,
  effectiveEmblem,
  type EmblemColor,
  type EmblemShape,
  validGuildTag,
  type GuildCrest,
  type GuildBadgeValue,
} from "./GuildIdentity";
import { GuildReportButton, type GuildReportRun } from "./GuildReports";
import { useGuildTagAvailability } from "./GuildTagAvailability";
import {
  createGuildEditorSnapshot,
  draftFromGuildSnapshot,
  guildEditorChanges,
  guildSnapshotMatches,
  buildGuildEditCommand,
  type GuildEditorSnapshot,
  type GuildEditIdentity,
} from "./GuildEditor";
import {
  GuildDirectoryView,
  GuildDirectoryManager,
  GuildDirectoryQueue,
} from "./GuildDirectory";
import type { DirectoryRun } from "./GuildDirectoryApi";
import {
  socialSession,
  isSocialSessionCurrent,
  clearGuildSession,
} from "./SocialSession";
export type GuildCommand = {
  op: string;
  guildId?: string;
  targetId?: string;
  requestId?: string;
  name?: string;
  description?: string;
  token?: string;
  after?: string;
  tag?: string;
  crest?: GuildCrest;
  emblemColor?: EmblemColor;
  emblemShape?: EmblemShape;
  visible?: boolean;
  expectedTag?: string | null;
  expectedName?: string;
  expectedDescription?: string;
  identity?: GuildEditIdentity;
  title?: string | null;
  expectedTitle?: string | null;
};
type Guild = {
  id: string;
  name: string;
  description: string;
  role?: "owner" | "admin" | "member";
  expiresAt?: string;
  tag?: string;
  crest?: GuildCrest;
  emblemColor?: EmblemColor;
  emblemShape?: EmblemShape;
  tagChangedAt?: string;
};
export type Member = { id: string; username: string; role?: string; title?: string };
export type GuildResponse = {
  guilds?: Guild[];
  invites?: Guild[];
  invite?: Guild;
  guild?: Guild;
  members?: Member[];
  pendingInvites?: Member[];
  canClaim?: boolean;
  hasMoreGuilds?: boolean;
  hasMoreMembers?: boolean;
  ok?: boolean;
  guildId?: string;
  primaryGuildId?: string;
  badgeVisible?: boolean;
  available?: boolean;
  badge?: GuildBadgeValue | null;
};
export class GuildRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
const validCode = (s: string) =>
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(s.trim());
export function guildToken(value: string): string | null {
  const trimmed = value.trim();
  if (validCode(trimmed)) return trimmed.toLowerCase();
  try {
    const url = new URL(trimmed);
    const token = url.hash.match(/^#guild=([a-f0-9-]+)$/i)?.[1];
    return isInvitationOrigin(url.origin) &&
      url.pathname === "/" &&
      !url.username &&
      !url.password &&
      !url.search &&
      token &&
      validCode(token)
      ? token.toLowerCase()
      : null;
  } catch {
    return null;
  }
}
let incomingGuildCode: string | null = null;
export function setGuildInvitation(token: string) {
  incomingGuildCode = guildToken(token);
}
function takeGuildInvitation() {
  const token = incomingGuildCode;
  incomingGuildCode = null;
  return token ?? "";
}
export function GuildsContent({
  run,
  loadFriends,
  owner,
  report,
  activity,
  directory,
  onBack,
  announcements,
  photos,
}: {
  onBack: () => void;
  owner: string;
  report: GuildReportRun;
  activity: ContentRun;
  directory: DirectoryRun;
  announcements: GuildAnnouncementRun;
  photos?: GuildPhotoRun;
  run: (body: GuildCommand, signal: AbortSignal) => Promise<GuildResponse>;
  loadFriends: (signal: AbortSignal) => Promise<Member[]>;
}) {
  const scope = useRef(socialSession(owner)).current;
  const touch = useTouchControls();
  const [tab, setTab] = useState<"feed" | "events" | "members">("feed");
  const [activityGeneration, setActivityGeneration] = useState(0);
  const [activityLocked, setActivityLocked] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [addingMember, setAddingMember] = useState(false);
  const [titleEditor, setTitleEditor] = useState<Member | null>(null);
  const titleTrigger = useRef<HTMLButtonElement | null>(null);
  const titleAfter = useRef<string | undefined>(undefined);
  const memberPages = useRef(new Map<string, string | undefined>());
  const initialEntry = useRef(true);
  const directEntry = useRef(false);
  const switchFrom = useRef<string | null>(null);
  const [landing, setLanding] = useState<"directory" | "join" | "create" | null>(null);
  const [joinFromDirectory, setJoinFromDirectory] = useState(false);
  const [managerQueue, setManagerQueue] = useState(false);
  const [directoryManagerLocked, setDirectoryManagerLocked] = useState(false);
  const [editor, setEditor] = useState<GuildEditorSnapshot | null>(null);
  const [editorStaleFlag, setEditorStaleFlag] = useState(false);
  const [reloadConfirm, setReloadConfirm] = useState(false);
  const [editorVersion, setEditorVersion] = useState(0);
  const [data, setData] = useState<GuildResponse | null>(null),
    [detail, setDetail] = useState<GuildResponse | null>(null);
  const [selected, setSelected] = useState<string | null>(null),
    [name, setName] = useState(""),
    [description, setDescription] = useState("");
  const [tag, setTag] = useState(""),
    [crest, setCrest] = useState<GuildCrest>("oak"),
    [emblemColor, setEmblemColor] = useState<EmblemColor>("forest"),
    [emblemShape, setEmblemShape] = useState<EmblemShape>("shield");
  const [code, setCode] = useState(""),
    [preview, setPreview] = useState<Guild | null>(null),
    [shareCode, setShareCode] = useState<string | null>(null);
  const [shareDeadline, setShareDeadline] = useState(0);
  const [friends, setFriends] = useState<Member[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [retry, setRetry] = useState<GuildCommand | null>(null),
    [confirm, setConfirm] = useState<{ prompt: string; command: GuildCommand } | null>(
      null,
    );
  const active = useRef<AbortController | null>(null),
    mounted = useRef(true),
    locked = useRef(false),
    selectedRef = useRef<string | null>(null);
  const runRef = useRef(run),
    friendsRef = useRef(loadFriends);
  runRef.current = run;
  friendsRef.current = loadFriends;
  async function work(action: (signal: AbortSignal) => Promise<void>) {
    if (locked.current || !mounted.current || !isSocialSessionCurrent(scope)) return;
    locked.current = true;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError("");
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
    try {
      await action(signal);
    } catch (err) {
      if (mounted.current && !controller.signal.aborted) {
        if (err instanceof GuildRequestError && [401, 403].includes(err.status)) {
          scope?.clear("guild:");
          setLanding(null);
          closeEditor();
          setData(null);
          setDetail(null);
          setPreview(null);
          setShareCode(null);
          setFriends([]);
          setRetry(null);
          setConfirm(null);
          selectedRef.current = null;
          setSelected(null);
        }
        setError(err instanceof Error ? err.message : "Guilds unavailable. Try again.");
      }
    } finally {
      if (mounted.current && active.current === controller) {
        locked.current = false;
        active.current = null;
        setBusy(false);
      }
    }
  }
  function loseGuildDirectoryAccess() {
    scope?.clear("guild:");
    closeEditor();
    setData(null);
    setDetail(null);
    setPreview(null);
    setShareCode(null);
    setFriends([]);
    setRetry(null);
    setConfirm(null);
    selectedRef.current = null;
    setSelected(null);
    setManagerQueue(false);
    setDirectoryManagerLocked(false);
    setLanding(null);
    setError("Sign in to use Guilds.");
  }
  function alive(signal: AbortSignal) {
    return mounted.current && isSocialSessionCurrent(scope) && !signal.aborted;
  }
  async function refresh(
    signal: AbortSignal,
    id = selectedRef.current,
    hydrateIdentity = false,
    onDetail?: (guild: Guild) => void,
  ) {
    const result = await runRef.current({ op: "list" }, signal);
    if (!alive(signal)) return;
    setData(result);
    if (initialEntry.current) {
      initialEntry.current = false;
      const saved = scope?.read<GuildCommand>("guild:pending");
      const draft = scope?.read<{
        name: string;
        description: string;
        tag: string;
        crest: GuildCrest;
        emblemColor: EmblemColor;
        emblemShape: EmblemShape;
      }>("guild:create");
      const route = scope?.read<{ id: string; tab: "feed" | "events" }>("guild:route");
      const pendingMemberId =
        saved && !["accept", "decline", "accept_link"].includes(saved.op)
          ? saved.guildId
          : undefined;
      if (draft && (!saved || saved.op === "create_with_emblem")) {
        setLanding("create");
        setName(draft.name);
        setDescription(draft.description);
        setTag(draft.tag);
        setCrest(draft.crest);
        setEmblemColor(draft.emblemColor);
        setEmblemShape(draft.emblemShape);
      } else if (pendingMemberId || route?.id || result.primaryGuildId) {
        id = pendingMemberId || route?.id || result.primaryGuildId || null;
        selectedRef.current = id ?? null;
        directEntry.current = true;
        setSelected(id ?? null);
        if (route?.id === id) setTab(route.tab);
      }
      // A receipt without an existing guild (create/join) is safe only after
      // the current owner's guild list is confirmed; no automatic replay.
      if (saved && !pendingMemberId) setRetry(saved);
    }
    if (id) {
      try {
        const next = await runRef.current({ op: "detail", guildId: id }, signal);
        if (next.guild?.id !== id) throw new Error("Could not confirm guild details.");
        if (alive(signal)) {
          memberPages.current = new Map(
            next.members?.map((m) => [m.id, undefined]) ?? [],
          );
          setDetail(next);
          const saved = scope?.read<GuildCommand>("guild:pending");
          if (saved?.guildId === id) {
            const manager = next.guild?.role === "owner" || next.guild?.role === "admin";
            const needsManager = [
              "edit_guild_details",
              "create_link",
              "revoke_link",
              "invite",
              "cancel_invite",
              "remove",
              "promote",
              "demote",
              "transfer",
              "set_member_title",
            ].includes(saved.op);
            const needsOwner =
              ["promote", "demote", "transfer", "set_member_title", "resign"].includes(
                saved.op,
              ) ||
              (saved.op === "edit_guild_details" && !!saved.identity);
            if (
              (needsManager && !manager) ||
              (needsOwner && next.guild?.role !== "owner")
            ) {
              scope?.write("guild:pending", null);
              if (saved.op === "create_link")
                scope?.write(`guild:${id}:link-deadline`, null);
              setRetry(null);
            } else setRetry(saved);
          }
          if (next.guild) onDetail?.(next.guild);
          if (hydrateIdentity && next.guild) {
            const emblem = effectiveEmblem(next.guild);
            setTag(next.guild.tag ?? "");
            setCrest(emblem.crest);
            setEmblemColor(emblem.emblemColor);
            setEmblemShape(emblem.emblemShape);
          }
        }
      } catch (err) {
        // A revoked membership is not a normal transient refresh failure.
        if (
          alive(signal) &&
          err instanceof GuildRequestError &&
          [401, 403, 404].includes(err.status)
        ) {
          clearGuildSession(scope, id);
          setRetry(null);
          selectedRef.current = null;
          setSelected(null);
          setDetail(null);
          setShareCode(null);
          setFriends([]);
        }
        throw err;
      }
    }
  }
  useEffect(() => {
    mounted.current = true;
    const incoming = takeGuildInvitation();
    if (incoming) {
      initialEntry.current = false;
      setCode(incoming);
      setLanding("join");
    }
    void work((s) => refresh(s, null));
    const suspend = () => {
      active.current?.abort();
      active.current = null;
      locked.current = false;
      setBusy(false);
      setDetail(null);
      setData(null);
      setPreview(null);
      setShareCode(null);
      setFriends([]);
      setTitleEditor(null);
      setConfirm(null);
      if (!navigator.onLine) setError("Offline. Reconnect to refresh Guilds.");
    };
    const resume = () => {
      if (document.visibilityState === "visible" && navigator.onLine)
        void work((s) => refresh(s));
      else suspend();
    };
    window.addEventListener("online", resume);
    window.addEventListener("offline", suspend);
    document.addEventListener("visibilitychange", resume);
    return () => {
      window.removeEventListener("online", resume);
      window.removeEventListener("offline", suspend);
      document.removeEventListener("visibilitychange", resume);
      mounted.current = false;
      active.current?.abort();
      active.current = null;
      locked.current = false;
    };
    // The parent keys this view by account identity and mounts only while open.
  }, []);
  async function mutate(command: GuildCommand) {
    const pending = scope?.read<GuildCommand>("guild:pending");
    if (
      !data ||
      (command.guildId && selectedRef.current === command.guildId && !detail) ||
      (pending && pending.requestId !== command.requestId)
    )
      return;
    await work(async (signal) => {
      const linkKey =
        command.op === "create_link" && command.guildId
          ? `guild:${command.guildId}:link-deadline`
          : null;
      let linkDeadline = 0;
      if (linkKey) {
        const saved = scope?.read<{ requestId: string | undefined; deadline: number }>(
          linkKey,
        );
        if (saved?.requestId === command.requestId && saved)
          linkDeadline = saved.deadline;
        else if (!pending) {
          linkDeadline = performance.now() + 24 * 60 * 60 * 1000;
          scope?.write(linkKey, { requestId: command.requestId, deadline: linkDeadline });
        }
        // A prior pending receipt without a known start time cannot extend its expiry.
      }
      scope?.write("guild:pending", command);
      setNotice("");
      try {
        const result = await runRef.current(command, signal);
        if (
          result.ok !== true ||
          (command.op === "edit_guild_details" && result.guildId !== command.guildId)
        )
          throw new Error("Could not confirm the update.");
      } catch (err) {
        if (mounted.current && !active.current?.signal.aborted) {
          // Only an uncertain acknowledgement needs its original idempotency key.
          if (
            !(err instanceof GuildRequestError) ||
            err.status >= 500 ||
            [408, 429].includes(err.status)
          )
            setRetry(command);
          else {
            scope?.write("guild:pending", null);
            if (linkKey) scope?.write(linkKey, null);
            setRetry(null);
            if (
              command.op === "edit_guild_details" &&
              err.status === 409 &&
              err.message === "Refresh Guilds before trying again."
            )
              setEditorStaleFlag(true);
            if ([401, 403, 404].includes(err.status)) {
              if (command.guildId) clearGuildSession(scope, command.guildId);
              setDetail(null);
              setShareCode(null);
              setFriends([]);
              selectedRef.current = null;
              setSelected(null);
            }
          }
        }
        throw err;
      }
      if (!alive(signal)) return;
      scope?.write("guild:pending", null);
      setRetry(null);
      setNotice("Guild updated.");
      setActivityGeneration((n) => n + 1);
      if (command.op === "create_with_emblem") {
        scope?.write("guild:create", null);
        setLanding(null);
        setName("");
        setDescription("");
        setTag("");
        setCrest("oak");
        setEmblemColor("forest");
        setEmblemShape("shield");
      }
      if (command.op === "edit_guild_details") closeEditor();
      if (command.op === "create_link") {
        setShareDeadline(linkDeadline);
        setShareCode(command.token ?? null);
        if (linkKey) scope?.write(linkKey, null);
      }
      if (command.op === "revoke_link") setShareCode(null);
      if (command.op === "leave" || command.op === "resign") {
        if (command.guildId) clearGuildSession(scope, command.guildId);
        selectedRef.current = null;
        setSelected(null);
        setDetail(null);
        setShareCode(null);
        setFriends([]);
      }
      if (command.op === "accept_link") {
        setJoinFromDirectory(false);
        setLanding(null);
        setPreview(null);
        setCode("");
      }
      await refresh(signal);
    });
  }
  const canAct =
    !!data &&
    (!selected || !!detail) &&
    !busy &&
    !retry &&
    !directoryManagerLocked &&
    !activityLocked &&
    !titleEditor;
  function issue(op: string, guildId?: string, targetId?: string, token?: string) {
    void mutate({ op, guildId, targetId, token, requestId: crypto.randomUUID() });
  }
  function confirmAction(prompt: string, op: string, guildId: string, targetId?: string) {
    setConfirm({
      prompt,
      command: { op, guildId, targetId, requestId: crypto.randomUUID() },
    });
  }
  const guild = detail?.guild;
  const manager = guild?.role === "owner" || guild?.role === "admin";
  const editing = !!editor && manager && guild?.id === editor.guildId;
  useEffect(() => {
    if (!manager || !selected) {
      setManagerQueue(false);
      setAddingMember(false);
      setShareCode(null);
    }
  }, [manager, selected]);
  useEffect(() => {
    if (guild?.role !== "owner" || !selected) setTitleEditor(null);
  }, [guild?.role, selected]);
  useEffect(() => {
    if (titleEditor || busy || !titleTrigger.current) return;
    const frame = requestAnimationFrame(() => {
      const trigger = titleTrigger.current;
      if (trigger?.isConnected && !trigger.disabled)
        trigger.focus({ preventScroll: true });
      titleTrigger.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [titleEditor, busy]);
  const editingOwner = editing && guild?.role === "owner" && editor?.role === "owner";
  const draft = { name, description, tag, crest, emblemColor, emblemShape };
  useEffect(() => {
    if (landing === "create")
      scope?.write("guild:create", {
        name,
        description,
        tag,
        crest,
        emblemColor,
        emblemShape,
      });
  }, [landing, name, description, tag, crest, emblemColor, emblemShape, scope]);
  const changes = editor ? guildEditorChanges(editor, draft) : null;
  const editorStale =
    !!editor && (editorStaleFlag || !guild || !guildSnapshotMatches(editor, guild));
  const editTrigger = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const restoreEditFocus = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editing) restoreEditFocus.current = true;
    if (editing) restoreEditFocus.current = false;
    wasEditing.current = editing;
    if (restoreEditFocus.current && !busy && !retry) {
      const frame = requestAnimationFrame(() => {
        if (editTrigger.current && !editTrigger.current.disabled) {
          editTrigger.current.focus({ preventScroll: true });
          restoreEditFocus.current = false;
        }
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [editing, busy, retry]);
  function closeEditor() {
    setEditor(null);
    setEditorStaleFlag(false);
    setReloadConfirm(false);
    setConfirm(null);
    setName("");
    setDescription("");
    setTag("");
    setCrest("oak");
    setEmblemColor("forest");
    setEmblemShape("shield");
  }
  function beginEditor(source: Guild) {
    const snapshot = createGuildEditorSnapshot(source);
    if (!snapshot) return;
    const next = draftFromGuildSnapshot(snapshot);
    setName(next.name);
    setDescription(next.description);
    setTag(next.tag);
    setCrest(next.crest);
    setEmblemColor(next.emblemColor);
    setEmblemShape(next.emblemShape);
    setEditor(snapshot);
    setEditorStaleFlag(false);
    setReloadConfirm(false);
    setConfirm(null);
    setEditorVersion((n) => n + 1);
  }
  useEffect(() => {
    if (editor && (!selected || (guild && !manager))) closeEditor();
  }, [editor, selected, guild, manager]);
  const tagAvailability = useGuildTagAvailability({
    tag,
    existingTag: editor ? (editor.tag ?? undefined) : guild?.tag,
    scope: `${owner}:${landing === "create" ? "create" : (selected ?? "none")}:${editorVersion}`,
    active: canAct && !confirm && !editorStale && (landing === "create" || editingOwner),
    check: async (value, signal) => {
      const response = await runRef.current(
        { op: "tag_availability", tag: value },
        signal,
      );
      if (typeof response.available !== "boolean")
        throw new Error("Invalid availability response.");
      return response.available;
    },
  });
  const tagRejected =
    tagAvailability.value.kind === "unavailable" ||
    tagAvailability.value.kind === "invalid";
  const createReady = canAct && !!name.trim() && validGuildTag(tag) && !tagRejected;
  const editReady =
    canAct &&
    editing &&
    !editorStale &&
    !reloadConfirm &&
    !confirm &&
    !!changes?.valid &&
    (changes.metadata || changes.identity) &&
    (!changes.identity || !tagRejected);
  const editorBusy = !canAct || !!confirm || editorStale;
  const tagField = (
    <GuildTagField
      tag={tag}
      setTag={setTag}
      busy={editorBusy}
      availability={tagAvailability.value}
      required={landing === "create" || !!editor?.tag || !!changes?.identity}
    />
  );
  const tagStatus = (
    <GuildTagStatus
      availability={tagAvailability.value}
      onRetry={tagAvailability.retry}
    />
  );
  const emblemFields = (
    <GuildEmblemFields
      crest={crest}
      emblemColor={emblemColor}
      emblemShape={emblemShape}
      setCrest={setCrest}
      setEmblemColor={setEmblemColor}
      setEmblemShape={setEmblemShape}
      busy={editorBusy}
    />
  );
  const goBack = () => {
    if (busy || retry || directoryManagerLocked || activityLocked || titleEditor) return;
    if (addingMember) {
      setAddingMember(false);
      return;
    }
    if (confirm) {
      setConfirm(null);
      return;
    }
    if (reloadConfirm) {
      setReloadConfirm(false);
      return;
    }
    if (editing) {
      closeEditor();
      return;
    }
    if (landing) {
      if (landing === "create") scope?.write("guild:create", null);
      setLanding(landing === "join" && joinFromDirectory ? "directory" : null);
      setJoinFromDirectory(false);
      setPreview(null);
      setCode("");
      setName("");
      setDescription("");
      setTag("");
      setCrest("oak");
      setEmblemColor("forest");
      setEmblemShape("shield");
      return;
    }
    if (switching && switchFrom.current) {
      const id = switchFrom.current;
      setSwitching(false);
      switchFrom.current = null;
      selectedRef.current = id;
      setSelected(id);
      void work((s) => refresh(s, id));
      return;
    }
    if (selected) {
      if (directEntry.current) {
        onBack();
        return;
      }
      selectedRef.current = null;
      setSelected(null);
      setDetail(null);
      setShareCode(null);
      setFriends([]);
      setName("");
      setDescription("");
      setTag("");
      setCrest("oak");
      setEmblemColor("forest");
      setEmblemShape("shield");
    }
  };
  useEffect(() => {
    if (!selected) return;
    const frame = requestAnimationFrame(() =>
      document.getElementById("socialBackBtn")?.focus({ preventScroll: true }),
    );
    return () => cancelAnimationFrame(frame);
  }, [selected]);
  useSocialBackAction(
    landing !== "directory" &&
      !managerQueue &&
      !!(landing || selected || confirm || switching),
    goBack,
    landing === "join"
      ? "Join by Invitation"
      : landing === "create"
        ? "Create Guild"
        : editing
          ? "Edit Guild"
          : switching
            ? "My Guilds"
            : selected
              ? (guild?.name ??
                data?.guilds?.find((g) => g.id === selected)?.name ??
                "Guilds")
              : null,
    !!landing || editing || switching,
  );
  return (
    <div className="friendsContent socialContent" aria-busy={busy}>
      {error && !addingMember && <p role="alert">{error}</p>}
      {notice && !addingMember && <p role="status">{notice}</p>}
      {retry && !addingMember && (
        <button
          disabled={
            busy ||
            !data ||
            (!!retry.guildId && selectedRef.current === retry.guildId && !detail)
          }
          className="toolbarButton toolbarButton--text"
          onClick={() => void mutate(retry)}
        >
          Retry Update
        </button>
      )}
      {landing === "create" ? (
        <SocialPrimary
          label="Create Guild"
          form="createGuildForm"
          disabled={!createReady}
          busy={busy}
        >
          Create
        </SocialPrimary>
      ) : editing ? (
        <SocialPrimary
          label="Save Guild"
          form="editGuildDetailsForm"
          disabled={!editReady}
          busy={busy}
        >
          Save
        </SocialPrimary>
      ) : (
        !landing &&
        !managerQueue && (
          <SocialRefresh
            label="Refresh Guilds"
            disabled={
              busy ||
              !!retry ||
              activityLocked ||
              directoryManagerLocked ||
              (!!landing && !error)
            }
            onClick={() => {
              void work((s) => refresh(s));
            }}
          />
        )
      )}
      {busy && !data && (
        <div className="socialEmpty">
          <p role="status">Loading Guilds…</p>
        </div>
      )}
      {busy && data && (
        <p role="status" className="guildHubUpdating">
          Updating Guilds…
        </p>
      )}
      {managerQueue && guild && manager ? (
        <GuildDirectoryQueue
          key={guild.id + ":" + guild.role}
          guildId={guild.id}
          run={directory}
          onAuthLost={loseGuildDirectoryAccess}
          onBack={() => setManagerQueue(false)}
          onChanged={() => void work((s) => refresh(s))}
        />
      ) : editing && guild && editor ? (
        <form
          id="editGuildDetailsForm"
          className="socialEditor"
          onSubmit={(e) => {
            e.preventDefault();
            if (!editReady) return;
            const command = buildGuildEditCommand(editor, draft, crypto.randomUUID());
            if (!command) return;
            if (
              command.identity?.expectedTag &&
              command.identity.tag !== command.identity.expectedTag
            )
              setConfirm({
                prompt:
                  "Change this guild tag? The old tag is released immediately. Invitations and membership do not change. Tags can be changed once every 24 hours.",
                command,
              });
            else void mutate(command);
          }}
        >
          {editorStale && (
            <section aria-label="Guild changed">
              <p role="status">
                Guild changed since you opened it. Your unsaved changes are preserved.
              </p>
              {!reloadConfirm ? (
                <button
                  type="button"
                  className="toolbarButton"
                  disabled={!canAct}
                  onClick={() => setReloadConfirm(true)}
                >
                  Reload latest guild
                </button>
              ) : (
                <>
                  <p>Discard your unsaved changes and load the latest guild?</p>
                  <button
                    type="button"
                    className="toolbarButton"
                    disabled={!canAct}
                    onClick={() =>
                      void work((s) => refresh(s, editor.guildId, false, beginEditor))
                    }
                  >
                    Discard and reload
                  </button>
                  <button
                    type="button"
                    className="toolbarButton"
                    onClick={() => setReloadConfirm(false)}
                  >
                    Keep my draft
                  </button>
                </>
              )}
            </section>
          )}
          <div className="guildFormSection">
            <div className="panelSurface detailCard detailEditSectionCard sectionList guildIdentityCard">
              <label className="detailEditRow">
                <span className="detailEditRowLabel">Name</span>
                <input
                  aria-label="Guild name"
                  value={name}
                  maxLength={80}
                  aria-invalid={!changes?.validName || undefined}
                  aria-describedby={
                    !changes?.validName ? "guild-edit-name-error" : undefined
                  }
                  required
                  disabled={editorBusy}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              {editingOwner && tagField}
            </div>
            {!changes?.validName && (
              <p id="guild-edit-name-error" className="detailEditHelpText">
                Enter a name without line breaks or control characters.
              </p>
            )}
            {editingOwner && tagStatus}
          </div>
          <div className="guildFormSection">
            <label className="guildFormSectionHeading" htmlFor="editGuildDescription">
              Description
            </label>
            <div className="panelSurface detailCard detailEditSectionCard sectionList detailEditSectionCard--textarea guildDescriptionCard">
              <div className="detailEditStackedField">
                <textarea
                  id="editGuildDescription"
                  value={description}
                  maxLength={500}
                  aria-invalid={!changes?.validDescription || undefined}
                  aria-describedby={
                    !changes?.validDescription
                      ? "guild-edit-description-error"
                      : undefined
                  }
                  disabled={editorBusy}
                  rows={3}
                  placeholder="Optional"
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
            </div>
          </div>
          {!changes?.validDescription && (
            <p id="guild-edit-description-error" className="detailEditHelpText">
              Description cannot contain line breaks or control characters.
            </p>
          )}
          {editingOwner && emblemFields}
        </form>
      ) : selected ? (
        <>
          {guild && (
            <>
              <div className="guildHubHero">
                {guild.tag && guild.crest ? (
                  <GuildBadge
                    badge={{ ...guild, tag: guild.tag, crest: guild.crest }}
                    compact
                  />
                ) : (
                  <GuildEmblem emblem={effectiveEmblem(guild)} generic={!guild.crest} />
                )}
                <h3>{guild.name}</h3>
                {guild.tag && <span className="guildHubTag">{guild.tag}</span>}
                {guild.description && <p>{guild.description}</p>}
                <SocialAction
                  disabled={!canAct}
                  onClick={() => {
                    switchFrom.current = guild.id;
                    setSwitching(true);
                    selectedRef.current = null;
                    setSelected(null);
                    setDetail(null);
                    setShareCode(null);
                    setFriends([]);
                  }}
                >
                  My Guilds
                </SocialAction>
              </div>
              <div className="guildHubTabs">
                <GlassSegmented
                  kind="tabs"
                  labelsInGlass={false}
                  value={tab}
                  aria-label="Guild sections"
                  disabled={!canAct}
                  style={
                    {
                      ...(touch
                        ? glassControlThemes.touchSegmented
                        : glassControlThemes.desktopSegmented),
                      width: "100%",
                    } as CSSProperties
                  }
                  onValueChange={(value) => {
                    if (
                      canAct &&
                      (value === "feed" || value === "events" || value === "members")
                    )
                      setTab(value);
                  }}
                >
                  <GlassSegmentedItem value="feed">Feed</GlassSegmentedItem>
                  <GlassSegmentedItem value="events">Events</GlassSegmentedItem>
                  <GlassSegmentedItem value="members">Members</GlassSegmentedItem>
                </GlassSegmented>
              </div>
              {tab !== "members" && (
                <GuildActivity
                  key={`${guild.id}:${activityGeneration}`}
                  guildId={guild.id}
                  owner={owner}
                  run={activity}
                  report={report}
                  photos={photos}
                  tab={tab}
                  onTabChange={setTab}
                  onLockChange={setActivityLocked}
                />
              )}
              {tab === "members" && (
                <div className="guildHubMembers">
                  <GuildAnnouncementSettings
                    key={guild.id}
                    guildId={guild.id}
                    run={announcements}
                  />
                  {titleEditor && guild.role === "owner" && (
                    <GuildMemberTitleEditor
                      key={titleEditor.id}
                      guildId={guild.id}
                      member={titleEditor}
                      after={titleAfter.current}
                      run={(body, signal) => runRef.current(body, signal)}
                      onUpdated={(updated) =>
                        setDetail((previous) =>
                          previous
                            ? {
                                ...previous,
                                members: previous.members?.map((m) =>
                                  m.id === updated.id ? updated : m,
                                ),
                              }
                            : previous,
                        )
                      }
                      onClose={() => setTitleEditor(null)}
                      onAccessLost={(message) => {
                        setTitleEditor(null);
                        setData(null);
                        setDetail(null);
                        selectedRef.current = null;
                        setSelected(null);
                        setShareCode(null);
                        setFriends([]);
                        setError(message);
                      }}
                    />
                  )}
                  <section aria-label="Primary guild">
                    <button
                      className="toolbarButton"
                      disabled={!canAct}
                      onClick={() =>
                        issue(
                          "set_primary",
                          detail?.primaryGuildId === guild.id ? undefined : guild.id,
                        )
                      }
                    >
                      {detail?.primaryGuildId === guild.id
                        ? "Clear Primary Guild"
                        : "Make Primary Guild"}
                    </button>
                    <p className="detailEditHelpText">
                      Selecting a primary guild never changes membership or location
                      sharing. Manage badge visibility in Account → Privacy.
                    </p>
                  </section>
                  {manager && (
                    <button
                      type="button"
                      className="toolbarButton"
                      ref={editTrigger}
                      disabled={!canAct}
                      onClick={() => beginEditor(guild)}
                    >
                      Edit Guild
                    </button>
                  )}
                  {guild.role !== "owner" && (
                    <GuildReportButton
                      key={guild.id}
                      guildId={guild.id}
                      kind="guild"
                      targetId={guild.id}
                      run={report}
                    />
                  )}
                  <div className="guildSectionToolbar">
                    <h4>Members</h4>
                    {manager && (
                      <SocialAction
                        disabled={!canAct}
                        onClick={() => setAddingMember(true)}
                      >
                        Add Member
                      </SocialAction>
                    )}
                  </div>
                  {!detail.members?.length && (
                    <SocialEmpty
                      icon="users"
                      title="No members"
                      description="Guild members will appear here."
                    />
                  )}
                  <ul className="friendsList">
                    {detail.members?.map((member) => (
                      <li className="friendsRow" key={member.id}>
                        <div className="guildMemberIdentity">
                          <span>
                            {member.username} · {member.role}
                          </span>
                          {memberTitle(member.title) && (
                            <span className="guildMemberTitle">{member.title}</span>
                          )}
                        </div>
                        {guild.role === "owner" && (
                          <button
                            className="toolbarButton"
                            disabled={!canAct}
                            aria-label={`Edit title for ${member.username}`}
                            onClick={(event) => {
                              titleTrigger.current = event.currentTarget;
                              titleAfter.current = memberPages.current.get(member.id);
                              setTitleEditor(member);
                            }}
                          >
                            Edit Title
                          </button>
                        )}
                        {member.id.toLowerCase() !== owner.toLowerCase() && (
                          <>
                            <GuildReportButton
                              guildId={guild.id}
                              kind="member"
                              targetId={member.id}
                              targetLabel={member.username}
                              run={report}
                            />
                            <button
                              disabled={!canAct}
                              className="toolbarButton"
                              aria-label={`Block ${member.username}`}
                              onClick={() =>
                                confirmAction(
                                  `Block ${member.username}? This removes any friendship and stops direct shared location. You can unblock in Friends.`,
                                  "block_member",
                                  guild.id,
                                  member.id,
                                )
                              }
                            >
                              Block
                            </button>
                          </>
                        )}
                        {manager && member.role !== "owner" && (
                          <div className="friendsActions">
                            {guild.role === "owner" && (
                              <>
                                <button
                                  disabled={!canAct}
                                  className="toolbarButton"
                                  onClick={() =>
                                    issue(
                                      member.role === "admin" ? "demote" : "promote",
                                      guild.id,
                                      member.id,
                                    )
                                  }
                                >
                                  {member.role === "admin" ? "Demote" : "Promote"}
                                </button>
                                <button
                                  disabled={!canAct}
                                  className="toolbarButton"
                                  onClick={() =>
                                    confirmAction(
                                      "Transfer ownership?",
                                      "transfer",
                                      guild.id,
                                      member.id,
                                    )
                                  }
                                >
                                  Transfer
                                </button>
                              </>
                            )}
                            {(guild.role === "owner" || member.role !== "admin") && (
                              <button
                                disabled={!canAct}
                                className="toolbarButton"
                                onClick={() =>
                                  confirmAction(
                                    "Remove this member?",
                                    "remove",
                                    guild.id,
                                    member.id,
                                  )
                                }
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                  {detail.hasMoreMembers && (
                    <button
                      disabled={!canAct}
                      className="toolbarButton"
                      onClick={() =>
                        void work(async (s) => {
                          const after = detail.members?.at(-1)?.id;
                          const page = await runRef.current(
                            {
                              op: "detail",
                              guildId: guild.id,
                              after,
                            },
                            s,
                          );
                          if (alive(s)) {
                            if (page.guild?.id !== guild.id)
                              throw Error("Invalid guild member page.");
                            page.members?.forEach((m) =>
                              memberPages.current.set(m.id, after),
                            );
                            setDetail((old) =>
                              old
                                ? {
                                    ...old,
                                    members: [
                                      ...(old.members ?? []),
                                      ...(page.members ?? []),
                                    ],
                                    hasMoreMembers: page.hasMoreMembers,
                                  }
                                : old,
                            );
                          }
                        })
                      }
                    >
                      Load More
                    </button>
                  )}
                  {manager && (
                    <>
                      <h4>Manage Guild</h4>
                      <GuildDirectoryManager
                        key={guild.id + ":" + guild.role}
                        guildId={guild.id}
                        role={guild.role as "owner" | "admin"}
                        tag={guild.tag}
                        run={directory}
                        onAuthLost={loseGuildDirectoryAccess}
                        onLockChange={setDirectoryManagerLocked}
                        onQueue={() => setManagerQueue(true)}
                      />
                      {addingMember && (
                        <GuildComposeDialog
                          title="Add Member"
                          blocked={!canAct}
                          onCancel={() => setAddingMember(false)}
                        >
                          {error && <p role="alert">{error}</p>}
                          {notice && <p role="status">{notice}</p>}
                          {retry && (
                            <button
                              className="toolbarButton"
                              disabled={busy}
                              onClick={() => void mutate(retry)}
                            >
                              Retry Update
                            </button>
                          )}
                          <div className="guildInviteActions">
                            {" "}
                            <button
                              disabled={!canAct}
                              className="toolbarButton"
                              onClick={() =>
                                void work(async (s) => {
                                  const list = await friendsRef.current(s);
                                  if (alive(s)) setFriends(list);
                                })
                              }
                            >
                              Load Friends
                            </button>
                            {friends.map((m) => (
                              <button
                                key={m.id}
                                disabled={!canAct}
                                className="toolbarButton"
                                onClick={() => issue("invite", guild.id, m.id)}
                              >
                                Invite {m.username}
                              </button>
                            ))}
                            {detail.pendingInvites?.map((m) => (
                              <div key={m.id}>
                                {m.username}{" "}
                                <button
                                  disabled={!canAct}
                                  className="toolbarButton"
                                  onClick={() => issue("cancel_invite", guild.id, m.id)}
                                >
                                  Cancel Invite
                                </button>
                              </div>
                            ))}
                            <button
                              disabled={!canAct}
                              className="toolbarButton"
                              onClick={() =>
                                issue(
                                  "create_link",
                                  guild.id,
                                  undefined,
                                  crypto.randomUUID(),
                                )
                              }
                            >
                              Create One-Time Invitation
                            </button>
                            {shareCode && (
                              <>
                                <InviteQRCode
                                  key={shareCode}
                                  link={`${invitationOrigin()}/#guild=${shareCode}`}
                                  deadline={shareDeadline}
                                  disabled={!canAct}
                                  label="Invitation link"
                                  description="Expires after 24 hours or when one person joins."
                                />
                                <button
                                  disabled={!canAct}
                                  className="toolbarButton"
                                  onClick={() =>
                                    issue("revoke_link", guild.id, undefined, shareCode)
                                  }
                                >
                                  Revoke Code
                                </button>
                              </>
                            )}
                            <button
                              className="toolbarButton"
                              disabled={!canAct}
                              onClick={() => setAddingMember(false)}
                            >
                              Done
                            </button>
                          </div>
                        </GuildComposeDialog>
                      )}
                    </>
                  )}
                  {detail.canClaim && (
                    <button
                      disabled={!canAct}
                      className="toolbarButton"
                      onClick={() => confirmAction("Claim ownership?", "claim", guild.id)}
                    >
                      Claim Ownership
                    </button>
                  )}
                  {guild.role !== "owner" ? (
                    <button
                      disabled={!canAct}
                      className="toolbarButton"
                      onClick={() =>
                        confirmAction("Leave this guild?", "leave", guild.id)
                      }
                    >
                      Leave Guild
                    </button>
                  ) : (
                    <>
                      <p>
                        Transfer ownership to another member, or relinquish ownership when
                        leaving. An eligible member may claim it.
                      </p>
                      <button
                        disabled={!canAct}
                        className="toolbarButton"
                        onClick={() =>
                          confirmAction(
                            "Leave and relinquish ownership? An empty guild will be deleted.",
                            "resign",
                            guild.id,
                          )
                        }
                      >
                        Leave &amp; Relinquish Ownership
                      </button>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </>
      ) : (
        data && (
          <>
            {!landing && (
              <>
                {!(data.guilds?.length || data.invites?.length) ? (
                  <SocialEmpty
                    icon="shield"
                    title="No guilds yet."
                    description="Discover a guild, join with an invitation, or create your own. Guild membership never shares your location."
                  >
                    <SocialAction
                      disabled={!canAct}
                      onClick={() => setLanding("directory")}
                    >
                      Join Guild
                    </SocialAction>
                    <button
                      disabled={!canAct}
                      className="socialTextButton"
                      onClick={() => setLanding("create")}
                    >
                      Create Guild
                    </button>
                  </SocialEmpty>
                ) : (
                  <div className="socialListActions">
                    <SocialAction
                      disabled={!canAct}
                      onClick={() => setLanding("directory")}
                    >
                      Join Guild
                    </SocialAction>
                    <button
                      disabled={!canAct}
                      className="socialTextButton"
                      onClick={() => setLanding("create")}
                    >
                      Create Guild
                    </button>
                  </div>
                )}
                {!!data.guilds?.length && <h3>Your Guilds</h3>}

                <ul className="friendsList">
                  {data.guilds?.map((g) => (
                    <li className="friendsRow" key={g.id}>
                      <button
                        disabled={!canAct}
                        className="guildHubRow"
                        aria-label={g.name}
                        onClick={() => {
                          setSwitching(false);
                          switchFrom.current = null;
                          setTab("feed");
                          selectedRef.current = g.id;
                          setSelected(g.id);
                          setName(g.name);
                          setDescription(g.description);
                          setTag(g.tag ?? "");
                          const emblem = effectiveEmblem(g);
                          setCrest(emblem.crest);
                          setEmblemColor(emblem.emblemColor);
                          setEmblemShape(emblem.emblemShape);
                          setDetail(null);
                          void work((s) => refresh(s, g.id, true));
                        }}
                      >
                        {g.tag && g.crest ? (
                          <GuildBadge
                            badge={{ ...g, tag: g.tag, crest: g.crest }}
                            compact
                          />
                        ) : (
                          <GuildEmblem emblem={effectiveEmblem(g)} generic={!g.crest} />
                        )}
                        <span className="guildHubRowName">
                          {g.name}
                          {g.tag && <small>{g.tag}</small>}
                        </span>
                        {data.primaryGuildId === g.id && (
                          <span role="img" aria-label="Primary guild">
                            <AppIcon name="crown" width={18} height={18} />
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
                {data.hasMoreGuilds && (
                  <button
                    disabled={!canAct}
                    className="toolbarButton"
                    onClick={() =>
                      void work(async (signal) => {
                        const page = await runRef.current(
                          { op: "list", after: data.guilds?.at(-1)?.id },
                          signal,
                        );
                        if (alive(signal))
                          setData((previous) =>
                            previous
                              ? {
                                  ...previous,
                                  guilds: [
                                    ...(previous.guilds ?? []),
                                    ...(page.guilds ?? []),
                                  ],
                                  invites: page.invites,
                                  hasMoreGuilds: page.hasMoreGuilds,
                                }
                              : previous,
                          );
                      })
                    }
                  >
                    Load More Guilds
                  </button>
                )}
                {!!data.invites?.length && <h3>Invitations</h3>}
                {data.invites?.map((g) => (
                  <div key={g.id}>
                    <strong>{g.name}</strong>
                    {g.tag && g.crest ? (
                      <GuildBadge badge={{ ...g, tag: g.tag, crest: g.crest }} />
                    ) : (
                      <GuildEmblem emblem={{}} generic />
                    )}
                    <p>{g.description}</p>
                    <button
                      disabled={!canAct}
                      className="toolbarButton"
                      onClick={() => issue("accept", g.id)}
                    >
                      Accept
                    </button>
                    <button
                      disabled={!canAct}
                      className="toolbarButton"
                      onClick={() => issue("decline", g.id)}
                    >
                      Decline
                    </button>
                  </div>
                ))}
              </>
            )}
            {landing === "directory" && (
              <GuildDirectoryView
                run={directory}
                onAuthLost={loseGuildDirectoryAccess}
                onBack={() => {
                  setLanding(null);
                  void work((s) => refresh(s, null));
                }}
                onInvite={() => {
                  setJoinFromDirectory(true);
                  setLanding("join");
                }}
              />
            )}
            {landing === "create" && (
              <form
                id="createGuildForm"
                className="socialEditor"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!createReady) return;
                  void mutate({
                    op: "create_with_emblem",
                    requestId: crypto.randomUUID(),
                    name,
                    description,
                    tag,
                    crest,
                    emblemColor,
                    emblemShape,
                  });
                }}
              >
                <div className="guildFormSection">
                  <div className="panelSurface detailCard detailEditSectionCard sectionList guildIdentityCard">
                    <label className="detailEditRow">
                      <span className="detailEditRowLabel">Name</span>
                      <input
                        aria-label="Guild name"
                        value={name}
                        maxLength={80}
                        required
                        disabled={!canAct}
                        onChange={(e) => setName(e.target.value)}
                      />
                    </label>
                    {tagField}
                  </div>
                  {tagStatus}
                </div>
                <div className="guildFormSection">
                  <label
                    className="guildFormSectionHeading"
                    htmlFor="createGuildDescription"
                  >
                    Description
                  </label>
                  <div className="panelSurface detailCard detailEditSectionCard sectionList detailEditSectionCard--textarea guildDescriptionCard">
                    <div className="detailEditStackedField">
                      <textarea
                        id="createGuildDescription"
                        value={description}
                        maxLength={500}
                        disabled={!canAct}
                        rows={3}
                        placeholder="Optional"
                        onChange={(e) => setDescription(e.target.value)}
                      />
                    </div>
                  </div>
                </div>
                {emblemFields}
              </form>
            )}
            {landing === "join" && (
              <section className="socialEditor">
                <p className="detailEditHelpText">
                  Enter an invitation link or code, then review the guild before joining.
                </p>
                <label>
                  Invitation code
                  <input
                    value={code}
                    disabled={busy}
                    onChange={(e) => {
                      setCode(e.target.value);
                      setPreview(null);
                    }}
                  />
                </label>
                <button
                  disabled={!canAct || !guildToken(code)}
                  className="toolbarButton"
                  onClick={() =>
                    void work(async (s) => {
                      const result = await runRef.current(
                        { op: "preview_link", token: guildToken(code) ?? "" },
                        s,
                      );
                      if (alive(s)) setPreview(result.invite ?? null);
                    })
                  }
                >
                  Preview Invitation
                </button>
                {preview && (
                  <div>
                    <h4>{preview.name}</h4>
                    {preview.tag && preview.crest ? (
                      <GuildBadge
                        badge={{ ...preview, tag: preview.tag, crest: preview.crest }}
                      />
                    ) : (
                      <GuildEmblem emblem={{}} generic />
                    )}
                    <p>{preview.description}</p>
                    <button
                      disabled={!canAct}
                      className="toolbarButton"
                      onClick={() =>
                        issue(
                          "accept_link",
                          preview.id,
                          undefined,
                          guildToken(code) ?? "",
                        )
                      }
                    >
                      Join Guild
                    </button>
                  </div>
                )}
              </section>
            )}
          </>
        )
      )}
      {confirm && (
        <section aria-label="Confirm Guild action">
          <p>{confirm.prompt}</p>
          <button
            disabled={
              !canAct || (confirm.command.op === "edit_guild_details" && editorStale)
            }
            className="toolbarButton"
            onClick={() => {
              void mutate(confirm.command);
              setConfirm(null);
            }}
          >
            Confirm
          </button>
          <button className="toolbarButton" onClick={() => setConfirm(null)}>
            Cancel
          </button>
        </section>
      )}
    </div>
  );
}
