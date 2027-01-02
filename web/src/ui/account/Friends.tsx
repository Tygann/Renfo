import { GuildBadge, type GuildBadgeValue } from "./GuildIdentity";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { FormEvent } from "react";
import {
  GuildsContent,
  GuildRequestError,
  type GuildCommand,
  type GuildResponse,
} from "./Guilds";
import { GuildContentError, type ContentRun } from "./GuildFeed";
import {
  GuildModerationQueue,
  GuildReportButton,
  type GuildReportRun,
} from "./GuildReports";
import { MeetupsContent } from "./Meetups";
import { syncMeetupOwner } from "./MeetupState";

type Status = "friend" | "incoming" | "outgoing" | "none" | "blocked";
type Person = {
  id: string;
  username: string;
  status: Status;
  avatar_url?: string;
  guildBadge?: GuildBadgeValue;
};
type Command = {
  op: string;
  username?: string;
  targetId?: string;
  requestId?: string;
  discoverable?: boolean;
  linkToken?: string;
};
type Result = {
  people?: Person[];
  blocked?: Person[];
  candidate?: Person;
  candidates?: Person[];
  discoverable?: boolean;
  expiresAt?: string;
  serverNow?: string;
  revoked?: boolean;
};
type State = {
  owner: string | null;
  opened: boolean;
  editing: boolean;
  moderator: boolean;
  available: boolean | null;
  tab: "friends" | "meetups" | "guilds";
  incomingFriendLink: string;
};
let state: State = {
  owner: null,
  opened: false,
  editing: false,
  moderator: false,
  available: null,
  tab: "friends",
  incomingFriendLink: "",
};
let getToken: (owner: string) => Promise<string> = async () => "";
const listeners = new Set<() => void>();
let modal = { open: () => {}, close: () => {} };
export function bindFriendsModal(next: typeof modal) {
  modal = next;
}
export function isFriendsOpen() {
  return state.opened;
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function publish(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
const useFriends = () =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
let availabilityGeneration = 0;
let lifecycleBound = false;
export function bindFriendsToken(provider: (owner: string) => Promise<string>) {
  getToken = provider;
  if (!lifecycleBound && typeof document !== "undefined") {
    lifecycleBound = true;
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") void refreshAvailability();
      else if (state.incomingFriendLink) publish({ incomingFriendLink: "" });
    });
    window.addEventListener("offline", () => {
      if (state.incomingFriendLink) publish({ incomingFriendLink: "" });
    });
    window.addEventListener("pagehide", () => {
      if (state.incomingFriendLink) publish({ incomingFriendLink: "" });
    });
    window.addEventListener("online", () => void refreshAvailability());
  }
}
async function refreshAvailability() {
  const owner = state.owner;
  if (!owner) return;
  const generation = ++availabilityGeneration;
  let available = false;
  try {
    const token = await getToken(owner);
    if (token) {
      const reply = await fetch("/api/friends", {
        method: "POST",
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ op: "availability" }),
      });
      available = reply.ok && (await reply.json())?.enabled === true;
    }
  } catch {
    /* fail closed */
  }
  if (generation !== availabilityGeneration || state.owner !== owner) return;
  syncMeetupOwner(available ? owner : null);
  publish({ available });
}
export function useFriendsAvailable() {
  return useFriends().available === true;
}
export function syncFriendsIdentity(
  owner: string | null,
  editing: boolean,
  moderator = false,
) {
  if (state.owner === owner && state.editing === editing && state.moderator === moderator)
    return;
  const ownerChanged = state.owner !== owner;
  if (state.owner && ownerChanged && state.opened) closeFriends();
  if (ownerChanged) {
    availabilityGeneration++;
    syncMeetupOwner(null);
    publish({
      owner,
      editing,
      moderator,
      available: null,
      incomingFriendLink: state.owner ? "" : state.incomingFriendLink,
    });
    void refreshAvailability();
  } else publish({ editing, moderator });
}
export function setIncomingFriendLink(token: string) {
  if (/^[a-f0-9]{32}$/i.test(token)) publish({ incomingFriendLink: token.toLowerCase() });
}
export function openFriends(tab: "friends" | "meetups" | "guilds" = "friends") {
  if (state.opened) {
    publish({ tab });
    return;
  }
  modal.open();
  publish({ opened: true, tab });
}
export function closeFriends() {
  if (!state.opened) return;
  publish({ opened: false, incomingFriendLink: "" });
  modal.close();
}

async function command(
  owner: string,
  body: Command,
  signal: AbortSignal,
): Promise<Result> {
  const token = await getToken(owner);
  if (!token || state.owner !== owner || signal.aborted)
    throw new Error("Sign in to use Friends.");
  const response = await fetch("/api/friends", {
    method: "POST",
    cache: "no-store",
    signal,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(
      typeof data?.message === "string"
        ? data.message
        : "Friends are unavailable. Try again.",
    );
  if (state.owner !== owner || signal.aborted) throw new Error("Sign in to use Friends.");
  const valid =
    body.op === "issue_link" || body.op === "preview_link"
      ? typeof data?.expiresAt === "string" &&
        typeof data?.serverNow === "string" &&
        Number.isFinite(Date.parse(data.expiresAt)) &&
        Number.isFinite(Date.parse(data.serverNow)) &&
        Date.parse(data.expiresAt) > Date.parse(data.serverNow) &&
        Date.parse(data.expiresAt) - Date.parse(data.serverNow) <= 600000 &&
        (body.op === "issue_link" || !!data?.candidate)
      : body.op === "revoke_link"
        ? data?.revoked === true
        : body.op === "lookup"
          ? !!data?.candidate
          : body.op === "search"
            ? Array.isArray(data?.candidates) &&
              data.candidates.length <= 10 &&
              new Set(data.candidates.map((p: Person) => p.id)).size ===
                data.candidates.length
            : body.op === "discoverability" || body.op === "set_discoverability"
              ? typeof data?.discoverable === "boolean" &&
                (body.discoverable === undefined ||
                  data.discoverable === body.discoverable)
              : Array.isArray(data?.people) && Array.isArray(data?.blocked);
  if (!valid) throw new Error("Could not confirm Friends. Refresh and try again.");
  return data;
}
async function guildCommand(
  owner: string,
  body: GuildCommand,
  signal: AbortSignal,
): Promise<GuildResponse> {
  const token = await getToken(owner);
  if (!token || state.owner !== owner || signal.aborted)
    throw new GuildRequestError("Sign in to use Guilds.", 401);
  const response = await fetch("/api/guilds", {
    method: "POST",
    cache: "no-store",
    signal,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok)
    throw new GuildRequestError(
      typeof data?.message === "string"
        ? data.message
        : "Guilds are unavailable. Try again.",
      response.status,
    );
  if (state.owner !== owner || signal.aborted)
    throw new GuildRequestError("Sign in to use Guilds.", 401);
  if (
    body.op === "list" &&
    (!Array.isArray(data?.guilds) || !Array.isArray(data?.invites))
  )
    throw new Error("Invalid Guilds response.");
  if (
    body.op === "detail" &&
    (!data?.guild ||
      !Array.isArray(data?.members) ||
      !Array.isArray(data?.pendingInvites))
  )
    throw new Error("Invalid guild detail.");
  if (body.op === "preview_link" && !data?.invite)
    throw new Error("Invitation unavailable.");
  return data;
}
function guildContentRun(owner: string): ContentRun {
  return async (endpoint, command, signal) => {
    const token = await getToken(owner);
    if (!token || state.owner !== owner || signal.aborted)
      throw new GuildContentError("Sign in to use Guilds.", 401);
    const response = await fetch("/api/guild-" + endpoint, {
      method: "POST",
      cache: "no-store",
      signal,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(command),
    });
    const result = await response.json();
    if (state.owner !== owner || signal.aborted)
      throw new GuildContentError("Guild access changed.", 401);
    if (!response.ok)
      throw new GuildContentError(
        typeof result?.message === "string"
          ? result.message
          : "Activity unavailable. Try again.",
        response.status,
      );
    return result;
  };
}
function guildReportRun(owner: string): GuildReportRun {
  return async (command, signal) => {
    const token = await getToken(owner);
    if (!token || state.owner !== owner || signal.aborted)
      throw new Error("Sign in to use Guilds.");
    if ((command.op === "list" || command.op === "resolve") && !state.moderator)
      throw Error("Moderator access required.");
    const response = await fetch("/api/guild-report", {
      method: "POST",
      cache: "no-store",
      signal,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(command),
    });
    const result = await response.json();
    if (
      state.owner !== owner ||
      signal.aborted ||
      ((command.op === "list" || command.op === "resolve") && !state.moderator)
    )
      throw Error("Guilds access changed.");
    if (!response.ok)
      throw Error(
        typeof result?.message === "string"
          ? result.message
          : "Report unavailable. Try again.",
      );
    return result;
  };
}
function Portrait({ person }: { person: Person }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="friendsAvatar" aria-hidden="true">
      {person.avatar_url &&
      /^\/api\/avatars\/[0-9a-f-]+$/i.test(person.avatar_url) &&
      !failed ? (
        <img src={person.avatar_url} alt="" onError={() => setFailed(true)} />
      ) : (
        person.username.slice(0, 1).toUpperCase()
      )}
    </span>
  );
}
export function AccountFriendsButton() {
  const snapshot = useFriends();
  if (!snapshot.owner || snapshot.editing || snapshot.available !== true) return null;
  return (
    <button
      type="button"
      className="row panelRow sectionRow friendsAccountRow"
      onClick={() => openFriends("friends")}
    >
      <span className="rowMain">
        <span className="rowTitle">Friends</span>
      </span>
      <span aria-hidden="true">›</span>
    </button>
  );
}
export function AccountGuildBadge() {
  const snapshot = useFriends();
  const [shown, setShown] = useState<{ owner: string; badge: GuildBadgeValue } | null>(
    null,
  );
  useEffect(() => {
    const owner = snapshot.owner;
    const controller = new AbortController();
    let generation = 0;
    setShown(null);
    if (!owner || snapshot.opened || snapshot.editing) return () => controller.abort();
    const refresh = () => {
      setShown(null);
      const current = ++generation;
      void guildCommand(
        owner,
        { op: "own_badge" },
        AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
      )
        .then((result) => {
          if (
            !controller.signal.aborted &&
            state.owner === owner &&
            current === generation &&
            document.visibilityState === "visible" &&
            navigator.onLine
          )
            setShown(result.badge ? { owner, badge: result.badge } : null);
        })
        .catch(() => {});
    };
    refresh();
    const visible = () => {
      if (document.visibilityState === "visible") refresh();
      else {
        generation++;
        setShown(null);
      }
    };
    const offline = () => {
      generation++;
      setShown(null);
    };
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("offline", offline);
    window.addEventListener("online", refresh);
    return () => {
      controller.abort();
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", refresh);
    };
  }, [snapshot.owner, snapshot.opened, snapshot.editing]);
  return snapshot.owner &&
    !snapshot.opened &&
    !snapshot.editing &&
    shown?.owner === snapshot.owner ? (
    <GuildBadge badge={shown.badge} />
  ) : null;
}
export function AccountGuildsButton() {
  const snapshot = useFriends();
  if (!snapshot.owner || snapshot.editing) return null;
  return (
    <button
      type="button"
      className="row panelRow sectionRow friendsAccountRow"
      onClick={() => openFriends("guilds")}
    >
      <span className="rowMain">
        <span className="rowTitle">Guilds</span>
      </span>
      <span aria-hidden="true">›</span>
    </button>
  );
}
export function FriendsDialog() {
  const snapshot = useFriends();
  return (
    <div id="friendsModal" hidden>
      <button
        className="friendsBackdrop"
        type="button"
        aria-label={snapshot.tab === "guilds" ? "Dismiss Guilds" : "Dismiss Friends"}
        onClick={closeFriends}
      />
      <section
        className="friendsDialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="friendsTitle"
        tabIndex={-1}
      >
        <header className="friendsHeader">
          <h2 id="friendsTitle">{snapshot.tab === "guilds" ? "Guilds" : "Friends"}</h2>
          <button
            className="toolbarButton toolbarButton--icon"
            data-panel-material=""
            type="button"
            aria-label={snapshot.tab === "guilds" ? "Close Guilds" : "Close Friends"}
            onClick={closeFriends}
          >
            ×
          </button>
        </header>
        <div className="friendsScrollBody">
          {snapshot.opened &&
            (snapshot.owner &&
            (snapshot.available === true || snapshot.tab === "guilds") ? (
              <>
                {snapshot.available === true && (
                  <div
                    className="friendsTabs segmentedControl"
                    role="group"
                    aria-label="Friends, meetups and guilds"
                  >
                    <button
                      type="button"
                      className="segmentedControlOption"
                      aria-pressed={snapshot.tab === "friends"}
                      onClick={() => publish({ tab: "friends" })}
                    >
                      Friends
                    </button>
                    <button
                      type="button"
                      className="segmentedControlOption"
                      aria-pressed={snapshot.tab === "meetups"}
                      onClick={() => publish({ tab: "meetups" })}
                    >
                      Meetups
                    </button>
                    <button
                      type="button"
                      className="segmentedControlOption"
                      aria-pressed={snapshot.tab === "guilds"}
                      onClick={() => publish({ tab: "guilds" })}
                    >
                      Guilds
                    </button>
                  </div>
                )}
                {snapshot.tab === "friends" ? (
                  <FriendsContent
                    key={snapshot.owner}
                    owner={snapshot.owner}
                    initialFriendLink={snapshot.incomingFriendLink}
                  />
                ) : snapshot.tab === "guilds" ? (
                  <>
                    <GuildsContent
                      key={snapshot.owner}
                      owner={snapshot.owner!}
                      report={guildReportRun(snapshot.owner!)}
                      activity={guildContentRun(snapshot.owner!)}
                      run={(body, signal) => guildCommand(snapshot.owner!, body, signal)}
                      loadFriends={async (signal) =>
                        (
                          (await command(snapshot.owner!, { op: "list" }, signal))
                            .people ?? []
                        ).filter((p) => p.status === "friend")
                      }
                    />
                    {snapshot.moderator && (
                      <GuildModerationQueue
                        key={snapshot.owner + ":moderation"}
                        run={guildReportRun(snapshot.owner!)}
                      />
                    )}
                  </>
                ) : (
                  <MeetupsContent
                    key={snapshot.owner}
                    loadFriends={async () => {
                      const result = await command(
                        snapshot.owner!,
                        { op: "list" },
                        AbortSignal.timeout(8000),
                      );
                      return result.people ?? [];
                    }}
                  />
                )}
              </>
            ) : snapshot.owner ? (
              <p role="status">
                {snapshot.available === null
                  ? "Checking Friends availability…"
                  : "Friends and meetups are not available for this account."}
              </p>
            ) : (
              <p>
                {snapshot.tab === "guilds"
                  ? "Sign in to your Renfo account to use Guilds. Membership does not share your location."
                  : snapshot.incomingFriendLink
                    ? "Sign in to preview this friend link. If you return from another page, reopen the link. Friendship does not share your location."
                    : "Sign in to your Renfo account to add friends. Friendship does not share your location."}
              </p>
            ))}
        </div>
      </section>
    </div>
  );
}
function FriendDiscoverability({ owner }: { owner: string }) {
  const [expanded, setExpanded] = useState(false);
  const [preference, setPreference] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState<boolean | undefined>(undefined);
  const pending = useRef<AbortController | null>(null);
  const active = useRef(false);
  async function readOrSave(value?: boolean) {
    if (pending.current || !active.current) return;
    const controller = new AbortController();
    pending.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    setBusy(true);
    setError("");
    try {
      const result = await command(
        owner,
        value === undefined
          ? { op: "discoverability" }
          : { op: "set_discoverability", discoverable: value },
        controller.signal,
      );
      if (active.current && pending.current === controller && state.owner === owner) {
        setPreference(result.discoverable ?? null);
        setRetry(undefined);
      }
    } catch (err) {
      if (active.current && pending.current === controller && state.owner === owner) {
        setError(
          err instanceof Error && !controller.signal.aborted
            ? err.message
            : "Discovery preference could not be confirmed. Try again.",
        );
        setRetry(value);
      }
    } finally {
      window.clearTimeout(timeout);
      if (pending.current === controller) {
        pending.current = null;
        if (active.current) setBusy(false);
      }
    }
  }
  useEffect(() => {
    if (!expanded) return;
    active.current = true;
    setPreference(null);
    setRetry(undefined);
    void readOrSave();
    return () => {
      active.current = false;
      pending.current?.abort();
      pending.current = null;
    };
    // The confirmed server preference is re-read whenever this surface opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, expanded]);
  return (
    <details onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary>Friend Discovery</summary>
      <div aria-busy={busy}>
        {preference !== null && (
          <label>
            <input
              type="checkbox"
              checked={preference}
              disabled={busy || !!error}
              onChange={(event) => void readOrSave(event.currentTarget.checked)}
            />{" "}
            Allow username search
          </label>
        )}
        {busy && (
          <p role="status">
            {preference === null ? "Loading discovery preference…" : "Updating…"}
          </p>
        )}
        {error && (
          <div role="alert">
            <p>{error}</p>
            <button
              type="button"
              className="toolbarButton toolbarButton--text"
              disabled={busy}
              onClick={() => void readOrSave(retry)}
            >
              Retry discovery preference
            </button>
          </div>
        )}
        <p className="detailEditHelpText">
          Allow other signed-in users to find you by typing part of your username. Anyone
          who knows your exact username can still find you. This never shares your
          location.
        </p>
      </div>
    </details>
  );
}

// A URL fragment is an opaque, ten-minute credential, not a relationship.
// The browser strips it from navigation and keeps it only in owner-scoped memory.
function friendLinkToken(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (
      url.protocol !== "https:" ||
      url.host !== "web.renfo.app" ||
      url.username ||
      url.password ||
      url.search ||
      url.pathname !== "/"
    )
      return null;
    return url.hash.match(/^#friend=([a-f0-9]{32})$/i)?.[1]?.toLowerCase() ?? null;
  } catch {
    return null;
  }
}
function FriendLinks({
  owner,
  initialToken,
  disabled,
  request,
}: {
  owner: string;
  initialToken: string;
  disabled: boolean;
  request: (person: Person, token: string) => void;
}) {
  const [issued, setIssued] = useState("");
  const [input, setInput] = useState(
    initialToken ? `https://web.renfo.app/#friend=${initialToken}` : "",
  );
  const [candidate, setCandidate] = useState<{
    person: Person;
    token: string;
    deadline: number;
  } | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const pending = useRef<AbortController | null>(null);
  const issuedTimer = useRef<number | undefined>(undefined);
  const previewTimer = useRef<number | undefined>(undefined);
  const active = useRef(true);
  function clearIssued() {
    window.clearTimeout(issuedTimer.current);
    setIssued("");
  }
  function clearPreview() {
    window.clearTimeout(previewTimer.current);
    setCandidate(null);
  }
  useEffect(() => {
    active.current = true;
    function clearPrivate(event: Event) {
      if (
        event.type !== "pagehide" &&
        document.visibilityState === "visible" &&
        navigator.onLine
      )
        return;
      pending.current?.abort();
      pending.current = null;
      setWorking(false);
      clearIssued();
      clearPreview();
      setInput("");
      setError("");
      setNotice("");
    }
    document.addEventListener("visibilitychange", clearPrivate);
    window.addEventListener("offline", clearPrivate);
    window.addEventListener("pagehide", clearPrivate);
    return () => {
      active.current = false;
      pending.current?.abort();
      pending.current = null;
      window.clearTimeout(issuedTimer.current);
      window.clearTimeout(previewTimer.current);
      document.removeEventListener("visibilitychange", clearPrivate);
      window.removeEventListener("offline", clearPrivate);
      window.removeEventListener("pagehide", clearPrivate);
    };
  }, [owner]);
  useEffect(() => {
    if (!initialToken || state.owner !== owner) return;
    pending.current?.abort();
    pending.current = null;
    setWorking(false);
    clearPreview();
    setInput(`https://web.renfo.app/#friend=${initialToken}`);
    setError("");
    // Consume the handoff. A hidden background surface cannot restore it by
    // changing tabs, and opening another link updates this same mounted view.
    if (state.incomingFriendLink === initialToken) publish({ incomingFriendLink: "" });
  }, [initialToken, owner]);
  async function run(body: Command, apply: (result: Result, elapsed: number) => void) {
    if (pending.current || disabled) return;
    const controller = new AbortController();
    pending.current = controller;
    const started = performance.now();
    const timer = window.setTimeout(() => controller.abort(), 10000);
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const result = await command(owner, body, controller.signal);
      if (
        active.current &&
        state.owner === owner &&
        pending.current === controller &&
        !controller.signal.aborted
      )
        apply(result, performance.now() - started);
    } catch (err) {
      if (active.current && state.owner === owner && pending.current === controller)
        setError(
          controller.signal.aborted
            ? "Connection interrupted. Try again."
            : err instanceof Error
              ? err.message
              : "Friend link unavailable.",
        );
    } finally {
      window.clearTimeout(timer);
      if (pending.current === controller) {
        pending.current = null;
        if (active.current) setWorking(false);
      }
    }
  }
  function remaining(result: Result, elapsed: number) {
    const ms =
      Date.parse(result.expiresAt ?? "") - Date.parse(result.serverNow ?? "") - elapsed;
    if (!Number.isFinite(ms) || ms <= 0 || ms > 600000)
      throw new Error("Friend link expired. Try again.");
    return ms;
  }
  function issue() {
    clearIssued();
    const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    void run({ op: "issue_link", linkToken: token }, (result, elapsed) => {
      const ms = remaining(result, elapsed);
      setIssued(`https://web.renfo.app/#friend=${token}`);
      issuedTimer.current = window.setTimeout(() => {
        clearIssued();
        setNotice("Friend link expired.");
      }, ms);
    });
  }
  function revoke() {
    clearIssued();
    void run({ op: "revoke_link" }, () => setNotice("Friend link revoked."));
  }
  function preview() {
    clearPreview();
    const token = friendLinkToken(input);
    if (!token) return;
    void run({ op: "preview_link", linkToken: token }, (result, elapsed) => {
      const person = result.candidate;
      if (
        !person ||
        person.id.toLowerCase() === owner.toLowerCase() ||
        person.status === "blocked" ||
        typeof person.username !== "string" ||
        person.username.includes("@")
      )
        throw new Error("Friend link unavailable.");
      const ms = remaining(result, elapsed);
      setCandidate({ person, token, deadline: performance.now() + ms });
      previewTimer.current = window.setTimeout(() => {
        clearPreview();
        setError("Friend link expired. Ask for a new link.");
      }, ms);
    });
  }
  const inactive = disabled || working;
  return (
    <section aria-label="Friend Links" className="friendsContent">
      <h3>Friend Links</h3>
      <p className="detailEditHelpText">
        Share a link with someone you meet. One link at a time; it expires in ten minutes.
        Existing friends and requests are unaffected by revocation.
      </p>
      <div className="friendsActions">
        <button
          type="button"
          className="toolbarButton toolbarButton--text"
          disabled={inactive}
          onClick={issue}
        >
          Generate Friend Link
        </button>
        <button
          type="button"
          className="toolbarButton toolbarButton--text"
          disabled={inactive}
          onClick={revoke}
        >
          Revoke Friend Link
        </button>
      </div>
      {issued && (
        <>
          <label>
            Share Friend Link
            <input value={issued} readOnly onFocus={(event) => event.target.select()} />
          </label>
          <button
            type="button"
            className="toolbarButton toolbarButton--text"
            disabled={inactive}
            onClick={() =>
              void (async () => {
                try {
                  if (!navigator.clipboard) throw new Error();
                  await navigator.clipboard.writeText(issued);
                  if (active.current) setNotice("Friend link copied.");
                } catch {
                  if (active.current)
                    setError("Could not copy automatically. Select the link to copy it.");
                }
              })()
            }
          >
            Copy Friend Link
          </button>
        </>
      )}
      <label htmlFor="friendLinkInput">Friend link</label>
      <input
        id="friendLinkInput"
        type="url"
        autoComplete="off"
        value={input}
        disabled={inactive}
        onChange={(event) => {
          setInput(event.target.value);
          clearPreview();
        }}
      />
      <button
        type="button"
        className="toolbarButton toolbarButton--text"
        disabled={inactive || !friendLinkToken(input)}
        onClick={preview}
      >
        Preview Friend
      </button>
      {candidate && (
        <div aria-label="Friend Link Preview">
          <p>{candidate.person.username}</p>
          {candidate.person.status === "none" ? (
            <button
              type="button"
              className="toolbarButton toolbarButton--text"
              disabled={inactive}
              onClick={() => {
                if (performance.now() >= candidate.deadline) {
                  clearPreview();
                  setError("Friend link expired. Ask for a new link.");
                  return;
                }
                request(candidate.person, candidate.token);
                clearPreview();
                setInput("");
              }}
            >
              Add Friend
            </button>
          ) : (
            <p>
              {candidate.person.status === "friend"
                ? "Already friends"
                : candidate.person.status === "incoming"
                  ? "Incoming request — open Friends to respond."
                  : "Request already sent"}
            </p>
          )}
        </div>
      )}
      {working && <p role="status">Updating…</p>}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}

function FriendsContent({
  owner,
  initialFriendLink,
}: {
  owner: string;
  initialFriendLink: string;
}) {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [blocked, setBlocked] = useState<Person[]>([]);
  const [username, setUsername] = useState("");
  const [candidates, setCandidates] = useState<Person[] | null>(null);
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchError, setSearchError] = useState("");
  const queryRef = useRef("");
  const searchTimer = useRef<number | null>(null);
  const searchPending = useRef<{ controller: AbortController; query: string } | null>(
    null,
  );
  const searchCompleted = useRef<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState<Command | null>(null);
  const pending = useRef<AbortController | null>(null);
  const active = useRef(true);
  async function run(body: Command) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    setBusy(true);
    setError("");
    setNotice("");
    setPeople(
      (old) => old?.map((person) => ({ ...person, guildBadge: undefined })) ?? null,
    );
    try {
      const result = await command(owner, body, controller.signal);
      if (!active.current || state.owner !== owner) return;
      const rows = result.people ?? [];
      setPeople(
        document.visibilityState === "visible" && navigator.onLine
          ? rows
          : rows.map((person) => ({ ...person, guildBadge: undefined })),
      );
      setBlocked(result.blocked ?? []);
      cancelSearch();
      setCandidates(null);
      setRetry(null);
      if (body.requestId) setNotice("Friends updated.");
    } catch (err) {
      if (!active.current || state.owner !== owner) return;
      cancelSearch();
      setCandidates(null);
      setError(
        controller.signal.aborted
          ? "Connection interrupted. Refresh or retry when online."
          : err instanceof Error
            ? err.message
            : "Friends are unavailable.",
      );
      setRetry(body);
    } finally {
      window.clearTimeout(timeout);
      if (pending.current === controller) pending.current = null;
      if (active.current) setBusy(false);
    }
  }
  useEffect(() => {
    active.current = true;
    void run({ op: "list" });
    const stripBadges = () =>
      setPeople(
        (old) => old?.map((person) => ({ ...person, guildBadge: undefined })) ?? null,
      );
    const resume = () => {
      stripBadges();
      if (document.visibilityState === "visible" && navigator.onLine)
        void run({ op: "list" });
    };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    window.addEventListener("offline", stripBadges);
    return () => {
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
      window.removeEventListener("offline", stripBadges);
      active.current = false;
      pending.current?.abort();
      cancelSearch(false);
    };
    // Opening a new owner reconstructs this surface and starts a fresh, uncached read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner]);
  function cancelSearch(render = true) {
    if (searchTimer.current !== null) window.clearTimeout(searchTimer.current);
    searchTimer.current = null;
    searchPending.current?.controller.abort();
    searchPending.current = null;
    searchCompleted.current = null;
    if (render) {
      setSearchBusy(false);
      setSearchError("");
    }
  }
  async function runSearch(query: string) {
    if (
      !query.trim() ||
      queryRef.current !== query ||
      !active.current ||
      searchPending.current?.query === query ||
      searchCompleted.current === query
    )
      return;
    if (searchTimer.current !== null) window.clearTimeout(searchTimer.current);
    searchTimer.current = null;
    searchPending.current?.controller.abort();
    const controller = new AbortController();
    searchPending.current = { controller, query };
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    setCandidates(null);
    setSearchBusy(true);
    setSearchError("");
    try {
      const result = await command(
        owner,
        { op: "search", username: query },
        controller.signal,
      );
      if (
        !active.current ||
        state.owner !== owner ||
        queryRef.current !== query ||
        searchPending.current?.controller !== controller
      )
        return;
      setCandidates(result.candidates ?? []);
      searchCompleted.current = query;
    } catch (err) {
      if (
        !active.current ||
        state.owner !== owner ||
        queryRef.current !== query ||
        searchPending.current?.controller !== controller
      )
        return;
      setSearchError(
        controller.signal.aborted
          ? "Search interrupted. Try again."
          : err instanceof Error
            ? err.message
            : "Search unavailable.",
      );
    } finally {
      window.clearTimeout(timeout);
      if (searchPending.current?.controller === controller) {
        searchPending.current = null;
        if (active.current) setSearchBusy(false);
      }
    }
  }
  function changeUsername(value: string) {
    setUsername(value);
    const query = value.trim();
    queryRef.current = query;
    cancelSearch();
    setCandidates(null);
    if (query.length > 0 && !busy && !retry?.requestId) {
      setSearchBusy(true);
      searchTimer.current = window.setTimeout(() => void runSearch(query), 400);
    }
  }
  function search(event: FormEvent) {
    event.preventDefault();
    const clean = username.trim();
    if (clean.length > 0 && !busy && !retry?.requestId) void runSearch(clean);
  }
  function mutate(op: string, person: Person) {
    void run({
      op,
      targetId: person.id,
      ...(op === "request" || (op === "block" && person.status === "none")
        ? { username: person.username }
        : {}),
      requestId: crypto.randomUUID(),
    });
  }
  function actions(person: Person) {
    const controls =
      person.status === "none"
        ? [
            ["request", "Add Friend"],
            ["block", "Block"],
          ]
        : person.status === "incoming"
          ? [
              ["accept", "Accept"],
              ["decline", "Decline"],
              ["block", "Block"],
            ]
          : person.status === "outgoing"
            ? [
                ["cancel", "Cancel request"],
                ["block", "Block"],
              ]
            : person.status === "friend"
              ? [
                  ["remove", "Remove"],
                  ["block", "Block"],
                ]
              : [["unblock", "Unblock"]];
    return (
      <div className="friendsActions">
        {controls.map(([op, label]) => (
          <button
            key={op}
            type="button"
            className="toolbarButton toolbarButton--text"
            aria-label={`${label} ${person.username}`}
            disabled={busy || !!retry?.requestId}
            onClick={() => mutate(op, person)}
          >
            {label}
          </button>
        ))}
      </div>
    );
  }
  function row(person: Person) {
    return (
      <li className="friendsRow" key={person.id}>
        <Portrait person={person} />
        <div className="friendsName">
          {person.username}{" "}
          {person.status === "friend" && person.guildBadge && (
            <>
              <GuildBadge badge={person.guildBadge} />
              <GuildReportButton
                key={person.guildBadge.tag}
                kind="badge"
                targetId={person.id}
                targetLabel={`Guild Badge of ${person.username}`}
                observedTag={person.guildBadge.tag}
                run={guildReportRun(owner)}
              />
            </>
          )}
        </div>
        {actions(person)}
      </li>
    );
  }
  return (
    <div className="friendsContent" aria-busy={busy}>
      <p className="detailEditHelpText">
        Search by username. Adding a friend does not share your location.
      </p>
      <form className="friendsSearch" onSubmit={search}>
        <label htmlFor="friendsUsername">Username</label>
        <div>
          <input
            id="friendsUsername"
            type="search"
            autoComplete="off"
            autoCapitalize="none"
            maxLength={100}
            value={username}
            disabled={busy || !!retry?.requestId}
            onChange={(event) => changeUsername(event.target.value)}
          />
          <button
            type="submit"
            className="toolbarButton toolbarButton--text"
            disabled={busy || !username.trim() || !!retry?.requestId}
          >
            Search
          </button>
        </div>
      </form>
      {searchBusy && <p role="status">Searching…</p>}
      {searchError && (
        <div role="alert">
          <p>{searchError}</p>
          <button
            type="button"
            className="toolbarButton toolbarButton--text"
            disabled={busy}
            onClick={() => void runSearch(queryRef.current)}
          >
            Retry search
          </button>
        </div>
      )}
      {candidates &&
        (candidates.length ? (
          <ul className="friendsList">{candidates.map(row)}</ul>
        ) : (
          <p role="status">No matching usernames.</p>
        ))}
      <FriendLinks
        owner={owner}
        initialToken={initialFriendLink}
        disabled={busy || !!retry?.requestId}
        request={(person, token) =>
          void run({
            op: "request_link",
            targetId: person.id,
            requestId: crypto.randomUUID(),
            linkToken: token,
          })
        }
      />
      <FriendDiscoverability key={owner} owner={owner} />
      {error && (
        <div role="alert">
          <p>{error}</p>
          <div className="friendsActions">
            <button
              type="button"
              className="toolbarButton toolbarButton--text"
              disabled={busy || !retry}
              onClick={() => retry && void run(retry)}
            >
              Retry
            </button>
            <button
              type="button"
              className="toolbarButton toolbarButton--text"
              disabled={busy}
              onClick={() => void run({ op: "list" })}
            >
              Refresh
            </button>
          </div>
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
      {people === null ? (
        !error && <p role="status">Loading Friends…</p>
      ) : (
        <>
          {[
            ["Friends", "friend"],
            ["Incoming Requests", "incoming"],
            ["Sent Requests", "outgoing"],
          ].map(([label, status]) => (
            <section key={status}>
              <h3>{label}</h3>
              {people.filter((p) => p.status === status).length ? (
                <ul className="friendsList">
                  {people.filter((p) => p.status === status).map(row)}
                </ul>
              ) : (
                <p className="detailEditHelpText">
                  {status === "friend" ? "No friends yet." : "No requests."}
                </p>
              )}
            </section>
          ))}
          {blocked.length > 0 && (
            <section>
              <h3>Blocked</h3>
              <ul className="friendsList">{blocked.map(row)}</ul>
            </section>
          )}
          {!error && (
            <button
              type="button"
              className="toolbarButton toolbarButton--text"
              disabled={busy}
              onClick={() => void run({ op: "list" })}
            >
              Refresh
            </button>
          )}
        </>
      )}
    </div>
  );
}
