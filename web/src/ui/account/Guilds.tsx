import {
  SocialAction,
  SocialEmpty,
  SocialRefresh,
  SocialPrimary,
  useSocialBackAction,
} from "./SocialPresentation";
import { invitationOrigin, isInvitationOrigin } from "./InvitationOrigin";
import { useEffect, useRef, useState } from "react";
import type { ContentRun } from "./GuildFeed";
import { GuildActivity } from "./GuildEvents";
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
type Member = { id: string; username: string; role?: string };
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
}: {
  owner: string;
  report: GuildReportRun;
  activity: ContentRun;
  run: (body: GuildCommand, signal: AbortSignal) => Promise<GuildResponse>;
  loadFriends: (signal: AbortSignal) => Promise<Member[]>;
}) {
  const [landing, setLanding] = useState<"join" | "create" | null>(null);
  const [editingIdentity, setEditingIdentity] = useState(false);
  const [activityGeneration, setActivityGeneration] = useState(0);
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
    if (locked.current || !mounted.current) return;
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
  function alive(signal: AbortSignal) {
    return mounted.current && !signal.aborted;
  }
  async function refresh(
    signal: AbortSignal,
    id = selectedRef.current,
    hydrateIdentity = false,
  ) {
    const result = await runRef.current({ op: "list" }, signal);
    if (!alive(signal)) return;
    setData(result);
    if (id) {
      try {
        const next = await runRef.current({ op: "detail", guildId: id }, signal);
        if (alive(signal)) {
          setDetail(next);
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
          [401, 404].includes(err.status)
        ) {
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
      setCode(incoming);
      setLanding("join");
    }
    void work((s) => refresh(s, null));
    const resume = () => {
      if (document.visibilityState === "visible") void work((s) => refresh(s));
    };
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
      mounted.current = false;
      active.current?.abort();
      active.current = null;
      locked.current = false;
    };
    // The parent keys this view by account identity and mounts only while open.
  }, []);
  async function mutate(command: GuildCommand) {
    if (retry && retry.requestId !== command.requestId) return;
    await work(async (signal) => {
      setNotice("");
      try {
        const result = await runRef.current(command, signal);
        if (result.ok !== true) throw new Error("Could not confirm the update.");
      } catch (err) {
        if (mounted.current && !active.current?.signal.aborted) {
          // Only an uncertain acknowledgement needs its original idempotency key.
          if (
            !(err instanceof GuildRequestError) ||
            err.status >= 500 ||
            err.status === 408
          )
            setRetry(command);
          else if ([401, 404].includes(err.status)) {
            setDetail(null);
            setShareCode(null);
            setFriends([]);
            selectedRef.current = null;
            setSelected(null);
          }
        }
        throw err;
      }
      if (!alive(signal)) return;
      setRetry(null);
      setNotice("Guild updated.");
      setActivityGeneration((n) => n + 1);
      if (command.op === "create_with_emblem") {
        setLanding(null);
        setName("");
        setDescription("");
        setTag("");
        setCrest("oak");
        setEmblemColor("forest");
        setEmblemShape("shield");
      }
      if (command.op === "set_identity_with_emblem") setEditingIdentity(false);
      if (command.op === "create_link") setShareCode(command.token ?? null);
      if (command.op === "revoke_link") setShareCode(null);
      if (command.op === "leave" || command.op === "resign") {
        selectedRef.current = null;
        setSelected(null);
        setDetail(null);
        setShareCode(null);
        setFriends([]);
      }
      if (command.op === "accept_link") {
        setLanding(null);
        setPreview(null);
        setCode("");
      }
      await refresh(signal);
    });
  }
  const canAct = !busy && !retry;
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
  const editing = editingIdentity && guild?.role === "owner";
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
  const identityChanged =
    !!guild &&
    (tag !== guild.tag ||
      crest !== effectiveEmblem(guild).crest ||
      emblemColor !== effectiveEmblem(guild).emblemColor ||
      emblemShape !== effectiveEmblem(guild).emblemShape);
  function resetIdentity() {
    if (!guild) return;
    const emblem = effectiveEmblem(guild);
    setTag(guild.tag ?? "");
    setCrest(emblem.crest);
    setEmblemColor(emblem.emblemColor);
    setEmblemShape(emblem.emblemShape);
  }
  useEffect(() => {
    if (!selected || (guild && guild.role !== "owner")) setEditingIdentity(false);
  }, [selected, guild]);
  const tagAvailability = useGuildTagAvailability({
    tag,
    existingTag: guild?.tag,
    scope: `${owner}:${landing === "create" ? "create" : (selected ?? "none")}`,
    active: canAct && !confirm && (landing === "create" || editing),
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
  const identityReady =
    canAct &&
    editing &&
    identityChanged &&
    validGuildTag(tag) &&
    !tagRejected &&
    !confirm;
  const tagField = (
    <GuildTagField
      tag={tag}
      setTag={setTag}
      busy={!canAct || !!confirm}
      availability={tagAvailability.value}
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
      busy={!canAct || !!confirm}
    />
  );
  const goBack = () => {
    if (busy || retry) return;
    if (confirm) {
      setConfirm(null);
      return;
    }
    if (editing) {
      resetIdentity();
      setEditingIdentity(false);
      return;
    }
    if (landing) {
      setLanding(null);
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
    if (selected) {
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
  useSocialBackAction(
    !!(landing || selected || confirm),
    goBack,
    landing === "join"
      ? "Join Guild"
      : landing === "create"
        ? "Create Guild"
        : editing
          ? "Edit Guild"
          : null,
  );
  const manager = guild?.role === "owner" || guild?.role === "admin";
  return (
    <div className="friendsContent socialContent" aria-busy={busy}>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {retry && (
        <button
          disabled={busy}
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
          label="Save Guild Identity"
          form="editGuildIdentityForm"
          disabled={!identityReady}
          busy={busy}
        >
          Save
        </SocialPrimary>
      ) : (
        !landing && (
          <SocialRefresh
            label="Refresh Guilds"
            disabled={busy || (!!landing && !error)}
            onClick={() => {
              setRetry(null);
              void work((s) => refresh(s));
            }}
          />
        )
      )}
      {busy && <p role="status">{data ? "Updating Guilds…" : "Loading Guilds…"}</p>}
      {editing && guild ? (
        <form
          id="editGuildIdentityForm"
          className="socialEditor"
          onSubmit={(e) => {
            e.preventDefault();
            if (!identityReady) return;
            const command: GuildCommand = {
              op: "set_identity_with_emblem",
              guildId: guild.id,
              expectedTag: guild.tag ?? null,
              tag,
              crest,
              emblemColor,
              emblemShape,
              requestId: crypto.randomUUID(),
            };
            if (guild.tag && tag !== guild.tag)
              setConfirm({
                prompt:
                  "Change this guild tag? The old tag is released immediately. Invitations and membership do not change. Tags can be changed once every 24 hours.",
                command,
              });
            else void mutate(command);
          }}
        >
          <div className="guildFormSection">
            <div className="panelSurface detailCard detailEditSectionCard sectionList guildIdentityCard">
              {tagField}
            </div>
            {tagStatus}
          </div>
          {emblemFields}
        </form>
      ) : selected ? (
        <>
          {guild && (
            <>
              <h3>{guild.name}</h3>
              {guild.tag && guild.crest ? (
                <GuildBadge badge={{ ...guild, tag: guild.tag, crest: guild.crest }} />
              ) : (
                <GuildEmblem emblem={{}} generic />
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
                {detail?.primaryGuildId === guild.id && (
                  <label>
                    <input
                      type="checkbox"
                      checked={detail?.badgeVisible === true}
                      disabled={!canAct || (!guild.tag && !detail?.badgeVisible)}
                      onChange={(e) =>
                        void mutate({
                          op: "set_badge_visibility",
                          guildId: guild.id,
                          visible: e.target.checked,
                          requestId: crypto.randomUUID(),
                        })
                      }
                    />{" "}
                    Show guild badge to accepted friends
                  </label>
                )}
                {detail?.primaryGuildId === guild.id && !guild.tag && (
                  <p className="detailEditHelpText">
                    This guild needs a claimed tag before it can display a badge.
                  </p>
                )}
                <p className="detailEditHelpText">
                  Selecting a primary guild never changes membership or location sharing.
                  Badge visibility is private by default.
                </p>
              </section>
              {guild.role === "owner" && (
                <button
                  type="button"
                  className="toolbarButton"
                  ref={editTrigger}
                  disabled={!canAct}
                  onClick={() => {
                    resetIdentity();
                    setEditingIdentity(true);
                  }}
                >
                  Edit Guild Identity
                </button>
              )}
              <p>{guild.description}</p>
              {guild.role !== "owner" && (
                <GuildReportButton
                  key={guild.id}
                  guildId={guild.id}
                  kind="guild"
                  targetId={guild.id}
                  run={report}
                />
              )}
              <GuildActivity
                key={`${guild.id}:${activityGeneration}`}
                guildId={guild.id}
                run={activity}
                report={report}
              />
              <h4>Members</h4>
              <ul className="friendsList">
                {detail.members?.map((member) => (
                  <li className="friendsRow" key={member.id}>
                    <span>
                      {member.username} · {member.role}
                    </span>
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
                      const page = await runRef.current(
                        {
                          op: "detail",
                          guildId: guild.id,
                          after: detail.members?.at(-1)?.id,
                        },
                        s,
                      );
                      if (alive(s))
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
                    })
                  }
                >
                  Load More
                </button>
              )}
              {manager && (
                <>
                  <h4>Manage Guild</h4>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void mutate({
                        op: "edit",
                        guildId: guild.id,
                        name,
                        description,
                        requestId: crypto.randomUUID(),
                      });
                    }}
                  >
                    <label>
                      Guild name
                      <input
                        value={name}
                        maxLength={80}
                        required
                        onChange={(e) => setName(e.target.value)}
                      />
                    </label>
                    <label>
                      Description
                      <input
                        value={description}
                        maxLength={500}
                        onChange={(e) => setDescription(e.target.value)}
                      />
                    </label>
                    <button
                      disabled={!canAct || !name.trim()}
                      className="toolbarButton"
                      type="submit"
                    >
                      Save Guild
                    </button>
                  </form>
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
                      issue("create_link", guild.id, undefined, crypto.randomUUID())
                    }
                  >
                    Create One-Time Invitation
                  </button>
                  {shareCode && (
                    <>
                      <label>
                        Invitation Code
                        <input
                          readOnly
                          value={`${invitationOrigin()}/#guild=${shareCode}`}
                          onFocus={(e) => e.currentTarget.select()}
                        />
                      </label>
                      <p>Expires in 24 hours or after one person joins.</p>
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
                  onClick={() => confirmAction("Leave this guild?", "leave", guild.id)}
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
                    description="Join with an invitation or create your own guild. Guild membership never shares your location."
                  >
                    <SocialAction disabled={!canAct} onClick={() => setLanding("join")}>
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
                    <SocialAction disabled={!canAct} onClick={() => setLanding("join")}>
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
                        className="toolbarButton"
                        onClick={() => {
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
                        {g.name}
                      </button>
                      {g.tag && g.crest ? (
                        <GuildBadge badge={{ ...g, tag: g.tag, crest: g.crest }} />
                      ) : (
                        <GuildEmblem emblem={{}} generic />
                      )}
                      {data.primaryGuildId === g.id && <span>Primary</span>}
                      <span>{g.role}</span>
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
            disabled={!canAct}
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
