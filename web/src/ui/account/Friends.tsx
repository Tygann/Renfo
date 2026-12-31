import { SettingsPage } from "../settings/SettingsRoute";
import { GlassSwitch } from "@tygann/glasskit/react";
import {
  SocialAction,
  SocialEmpty,
  SocialRefresh,
  useSocialBackAction,
  backSocialSubpage,
  useSocialSubpageTitle,
} from "./SocialPresentation";
import { IconToolbarButton } from "../shared/TouchToolbar";
import {
  StockToolbarGlyph,
  StockRowDisclosureGlyph,
  StockCompactStatusGlyph,
} from "../shared/StockToolbarGlyph";
import { AppIcon } from "../shared/AppIcon";
import { GuildBadgePreference } from "./GuildBadgePreference";
import { GuildBadge, type GuildBadgeValue } from "./GuildIdentity";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { FormEvent } from "react";
import {
  GuildsContent,
  GuildRequestError,
  type GuildCommand,
  type GuildResponse,
} from "./Guilds";
import {
  DirectoryError,
  parseDirectoryResponse,
  type DirectoryRun,
} from "./GuildDirectoryApi";
import { GuildContentError, type ContentRun } from "./GuildFeed";
import {
  GuildModerationQueue,
  GuildReportButton,
  type GuildReportRun,
} from "./GuildReports";
import { MeetupsContent } from "./Meetups";
import { syncMeetupOwner } from "./MeetupState";
import { PeopleContent } from "./People";
import {
  socialSession,
  syncSocialSession,
  isSocialSessionCurrent,
} from "./SocialSession";
import { bindPeopleToken, syncPeopleOwner, selectPeopleMember } from "./PeopleState";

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
};
type Result = {
  people?: Person[];
  blocked?: Person[];
  candidate?: Person;
  candidates?: Person[];
  discoverable?: boolean;
};
type State = {
  owner: string | null;
  opened: boolean;
  editing: boolean;
  moderator: boolean;
  available: boolean | null;
  peopleAvailable: boolean;
  tab:
    | "friends"
    | "people"
    | "meetups"
    | "guilds"
    | "discovery"
    | "reports"
    | "guild-badge";
};
let state: State = {
  owner: null,
  opened: false,
  editing: false,
  moderator: false,
  available: null,
  peopleAvailable: false,
  tab: "friends",
};
let getToken: (owner: string) => Promise<string> = async () => "";
const listeners = new Set<() => void>();
let modal = { open: () => {}, close: () => {} };
let returnToPeople = false;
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
  bindPeopleToken(provider);
  if (!lifecycleBound && typeof document !== "undefined") {
    lifecycleBound = true;
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") void refreshAvailability();
    });
    window.addEventListener("online", () => void refreshAvailability());
  }
}
async function refreshAvailability() {
  const owner = state.owner;
  if (!owner) return;
  const generation = ++availabilityGeneration;
  let available = false;
  let peopleAvailable = false;
  let denied = false;
  try {
    const token = await getToken(owner);
    if (token) {
      const reply = await fetch("/api/friends", {
        method: "POST",
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ op: "availability" }),
      });
      const data = reply.ok ? await reply.json() : null;
      available = data?.enabled === true;
      denied = [401, 403].includes(reply.status) || (reply.ok && data?.enabled === false);
      peopleAvailable = available && data?.peopleEnabled === true;
    }
  } catch {
    /* fail closed */
  }
  if (generation !== availabilityGeneration || state.owner !== owner) return;
  if (denied) socialSession(owner)?.clear("friends:");
  syncMeetupOwner(available ? owner : null);
  syncPeopleOwner(peopleAvailable ? owner : null);
  publish({ available, peopleAvailable });
}
export function useFriendsAvailable() {
  return useFriends().available === true;
}
export function usePeopleAvailable() {
  return useFriends().peopleAvailable;
}
export function openPeople(id: string | null = null) {
  selectPeopleMember(id);
  openFriends("people");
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
    syncSocialSession(owner);
    syncMeetupOwner(null);
    syncPeopleOwner(null);
    publish({
      owner,
      editing,
      moderator,
      available: null,
      peopleAvailable: false,
    });
    void refreshAvailability();
  } else publish({ editing, moderator });
}
export function openFriends(tab: State["tab"] = "friends") {
  returnToPeople = false;
  if (state.opened) {
    publish({ tab });
    return;
  }
  publish({ opened: true, tab });
  modal.open();
}
export function closeFriends(navigate = true) {
  if (!state.opened) return;
  returnToPeople = false;
  publish({ opened: false });
  if (navigate) modal.close();
}

class FriendsRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
async function command(
  owner: string,
  body: Command,
  signal: AbortSignal,
): Promise<Result> {
  const token = await getToken(owner);
  signal.throwIfAborted();
  if (!token || state.owner !== owner)
    throw new FriendsRequestError("Sign in to use Friends.", 401);
  const response = await fetch("/api/friends", {
    method: "POST",
    cache: "no-store",
    signal,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  signal.throwIfAborted();
  if (!response.ok)
    throw new FriendsRequestError(
      typeof data?.message === "string"
        ? data.message
        : "Friends are unavailable. Try again.",
      response.status,
    );
  if (state.owner !== owner)
    throw new FriendsRequestError("Sign in to use Friends.", 401);
  const valid =
    body.op === "lookup"
      ? !!data?.candidate
      : body.op === "search"
        ? Array.isArray(data?.candidates) &&
          data.candidates.length <= 10 &&
          new Set(data.candidates.map((p: Person) => p.id)).size ===
            data.candidates.length
        : body.op === "discoverability" || body.op === "set_discoverability"
          ? typeof data?.discoverable === "boolean" &&
            (body.discoverable === undefined || data.discoverable === body.discoverable)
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
  signal.throwIfAborted();
  if (!token || state.owner !== owner)
    throw new GuildRequestError("Sign in to use Guilds.", 401);
  const response = await fetch("/api/guilds", {
    method: "POST",
    cache: "no-store",
    signal,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  signal.throwIfAborted();
  if (!response.ok)
    throw new GuildRequestError(
      typeof data?.message === "string"
        ? data.message
        : "Guilds are unavailable. Try again.",
      response.status,
    );
  if (state.owner !== owner) throw new GuildRequestError("Sign in to use Guilds.", 401);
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
function guildDirectoryRun(owner: string): DirectoryRun {
  return async (body, signal) => {
    const token = await getToken(owner);
    if (!token || state.owner !== owner || signal.aborted)
      throw new DirectoryError("Sign in to use Guilds.", 401);
    const response = await fetch("/api/guild-directory", {
      method: "POST",
      cache: "no-store",
      signal,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (state.owner !== owner || signal.aborted)
      throw new DirectoryError("Sign in to use Guilds.", 401);
    const data = await response.json().catch(() => null);
    if (state.owner !== owner || signal.aborted)
      throw new DirectoryError("Sign in to use Guilds.", 401);
    if (!response.ok)
      throw new DirectoryError(
        typeof data?.message === "string"
          ? data.message
          : "Guild directory is unavailable. Try again.",
        response.status,
      );
    return parseDirectoryResponse(body, data);
  };
}
function guildContentRun(owner: string): ContentRun {
  return async (endpoint, command, signal) => {
    const token = await getToken(owner);
    signal.throwIfAborted();
    if (!token || state.owner !== owner)
      throw new GuildContentError("Sign in to use Guilds.", 401);
    const response = await fetch("/api/guild-" + endpoint, {
      method: "POST",
      cache: "no-store",
      signal,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(command),
    });
    const result = await response.json().catch(() => null);
    signal.throwIfAborted();
    if (state.owner !== owner) throw new GuildContentError("Guild access changed.", 401);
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
const socialTitles = {
  friends: "Friends",
  people: "People",
  meetups: "Meetups",
  guilds: "Guilds",
  discovery: "Friend Discovery",
  reports: "Guild Reports",
  "guild-badge": "Guild Badge",
} as const;
export function useSocialTitle() {
  const snapshot = useFriends();
  const subpage = useSocialSubpageTitle();
  return (snapshot.opened && subpage) || socialTitles[snapshot.tab];
}
function SocialAccountRow({
  tab,
  label,
  icon,
  tint = "blue",
  disabled = false,
}: {
  tab: State["tab"];
  label: string;
  icon: string;
  tint?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="settingsRow panelRow panelRow--interactive sectionRow"
      disabled={disabled}
      onClick={() => openFriends(tab)}
    >
      <span
        className="settingsRowIcon panelRowIcon sectionRowIcon"
        data-tint={tint}
        aria-hidden="true"
      >
        <AppIcon name={icon} weight="fill" width={18} height={18} />
      </span>
      <span className="settingsRowCopy panelRowCopy sectionRowBody">
        <span className="settingsRowLabel panelRowLabel sectionRowTitle">{label}</span>
      </span>
      <span
        className="settingsChevron panelRowTrailing sectionRowTrailing"
        aria-hidden="true"
      >
        <StockRowDisclosureGlyph />
      </span>
    </button>
  );
}
export function AccountSocialRows() {
  const snapshot = useFriends();
  if (!snapshot.owner || snapshot.editing) return null;
  return (
    <>
      <section className="settingsSection socialAccountSection" aria-label="Social">
        <p className="panelSectionHeading">Social</p>
        <div className="sectionList panelSurface detailCard">
          {snapshot.available !== false && (
            <>
              <SocialAccountRow
                tab="friends"
                label="Friends"
                icon="users"
                disabled={snapshot.available === null}
              />
              <SocialAccountRow
                tab="meetups"
                label="Meetups"
                icon="map-pin"
                tint="green"
                disabled={snapshot.available === null}
              />
            </>
          )}
          <SocialAccountRow
            tab="guilds"
            label="Guilds"
            icon="guilds-navigation"
            tint="purple"
          />
        </div>
      </section>
      <section className="settingsSection socialAccountSection" aria-label="Privacy">
        <p className="panelSectionHeading">Privacy</p>
        <div className="sectionList panelSurface detailCard">
          {snapshot.available !== false && (
            <SocialAccountRow
              tab="discovery"
              label="Friend Discovery"
              icon="search"
              disabled={snapshot.available === null}
            />
          )}
          <SocialAccountRow
            tab="guild-badge"
            label="Guild Badge"
            icon="guilds-navigation"
            tint="purple"
          />
        </div>
      </section>
      {snapshot.moderator && (
        <section
          className="settingsSection socialAccountSection"
          aria-label="Administration"
        >
          <p className="panelSectionHeading">Administration</p>
          <div className="sectionList panelSurface detailCard">
            <SocialAccountRow
              tab="reports"
              label="Guild Reports"
              icon="flag"
              tint="orange"
            />
          </div>
        </section>
      )}
    </>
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
    <GuildBadge badge={shown.badge} compact />
  ) : null;
}
export function FriendsDialog() {
  const snapshot = useFriends();
  const title = useSocialTitle();
  const permitted =
    snapshot.owner &&
    (snapshot.tab === "reports"
      ? snapshot.moderator
      : snapshot.tab === "guilds" ||
        snapshot.tab === "guild-badge" ||
        (snapshot.tab === "people"
          ? snapshot.peopleAvailable
          : snapshot.available === true));
  return (
    <SettingsPage
      route="social"
      id="friendsModal"
      className="settingsPage socialPage"
      aria-labelledby="friendsTitle"
    >
      <header className="settingsPageHeader">
        <IconToolbarButton
          id="socialBackBtn"
          toolbarClassName="settingsHeaderBackBtn"
          type="button"
          aria-label="Back"
          title="Back"
          onClick={() => {
            if (backSocialSubpage()) return;
            if (returnToPeople && snapshot.peopleAvailable) {
              openPeople();
              return;
            }
            closeFriends();
          }}
        >
          <StockToolbarGlyph name="chevron-left" />
        </IconToolbarButton>
        <h2 className="settingsPageTitle" id="friendsTitle">
          {title}
        </h2>
        <span id="socialHeaderAction" />
      </header>
      <div className="settingsPageBody socialPageBody" data-lg-ignore>
        {snapshot.opened &&
          (permitted ? (
            snapshot.tab === "friends" ? (
              <FriendsContent key={snapshot.owner} owner={snapshot.owner!} />
            ) : snapshot.tab === "people" ? (
              <PeopleContent
                key={snapshot.owner}
                friends={() => {
                  openFriends("friends");
                  returnToPeople = true;
                }}
                parties={() => {
                  openFriends("meetups");
                  returnToPeople = true;
                }}
              />
            ) : snapshot.tab === "guilds" ? (
              <GuildsContent
                key={snapshot.owner}
                owner={snapshot.owner!}
                onBack={() => closeFriends()}
                report={guildReportRun(snapshot.owner!)}
                activity={guildContentRun(snapshot.owner!)}
                directory={guildDirectoryRun(snapshot.owner!)}
                run={(body, signal) => guildCommand(snapshot.owner!, body, signal)}
                loadFriends={async (signal) =>
                  (
                    (await command(snapshot.owner!, { op: "list" }, signal)).people ?? []
                  ).filter((p) => p.status === "friend")
                }
              />
            ) : snapshot.tab === "guild-badge" ? (
              <GuildBadgePreference
                key={snapshot.owner}
                owner={snapshot.owner!}
                run={(body, signal) => guildCommand(snapshot.owner!, body, signal)}
                onBack={() => closeFriends()}
              />
            ) : snapshot.tab === "discovery" ? (
              <FriendDiscoverability key={snapshot.owner} owner={snapshot.owner!} />
            ) : snapshot.tab === "reports" ? (
              <GuildModerationQueue
                key={snapshot.owner + ":moderation"}
                run={guildReportRun(snapshot.owner!)}
              />
            ) : (
              <MeetupsContent
                key={snapshot.owner}
                loadFriends={async () =>
                  (
                    await command(
                      snapshot.owner!,
                      { op: "list" },
                      AbortSignal.timeout(8000),
                    )
                  ).people ?? []
                }
              />
            )
          ) : (
            <div className="socialEmpty">
              <StockCompactStatusGlyph
                name={snapshot.tab === "guilds" ? "shield" : "users"}
              />
              <h3>{snapshot.owner ? "Unavailable" : "Sign In"}</h3>
              <p role="status">
                {snapshot.owner
                  ? snapshot.available === null
                    ? "Checking Friends availability…"
                    : "Friends and meetups are not available for this account."
                  : "Sign in to your Renfo account to use this feature. Membership does not share your location."}
              </p>
            </div>
          ))}
      </div>
    </SettingsPage>
  );
}
function FriendDiscoverability({ owner }: { owner: string }) {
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
  }, [owner]);
  return (
    <section className="socialEditor" aria-busy={busy}>
      <div className="sectionList panelSurface detailCard">
        {preference !== null && (
          <div className="socialPreferenceRow">
            <span id="friendDiscoveryLabel">Allow username search</span>
            <GlassSwitch
              aria-labelledby="friendDiscoveryLabel"
              checked={preference}
              disabled={busy || !!error}
              onCheckedChange={(next) => void readOrSave(next)}
            />
          </div>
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
    </section>
  );
}

function FriendsContent({ owner }: { owner: string }) {
  const scope = useRef(socialSession(owner)).current;
  const [adding, setAdding] = useState(false);
  const hydrated = useRef(false);
  const live = () =>
    active.current && state.available === true && isSocialSessionCurrent(scope);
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
    if (pending.current || !live()) return;
    const saved = scope?.read<Command>("friends:pending");
    if (
      body.requestId &&
      (people === null || (saved && saved.requestId !== body.requestId))
    )
      return;
    if (body.requestId) scope?.write("friends:pending", body);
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
      if (!live() || pending.current !== controller) return;
      const rows = result.people ?? [];
      setPeople(
        document.visibilityState === "visible" && navigator.onLine
          ? rows
          : rows.map((person) => ({ ...person, guildBadge: undefined })),
      );
      setBlocked(result.blocked ?? []);
      if (!hydrated.current) {
        hydrated.current = true;
        const draft = scope?.read<string>("friends:draft");
        if (draft !== null && draft !== undefined) {
          setAdding(true);
          setUsername(draft);
          queryRef.current = draft.trim();
        }
      }
      if (body.requestId) {
        scope?.write("friends:pending", null);
        cancelSearch();
        setCandidates(null);
        setRetry(null);
        setNotice("Friends updated.");
        if (body.op === "request") {
          setAdding(false);
          setUsername("");
          queryRef.current = "";
          scope?.write("friends:draft", null);
        }
      } else {
        setRetry(scope?.read<Command>("friends:pending") ?? null);
      }
    } catch (err) {
      if (!live() || pending.current !== controller) return;
      cancelSearch();
      setCandidates(null);
      setError(
        controller.signal.aborted
          ? "Connection interrupted. Refresh or retry when online."
          : err instanceof Error
            ? err.message
            : "Friends are unavailable.",
      );
      if (err instanceof FriendsRequestError && [401, 403].includes(err.status)) {
        scope?.clear("friends:");
        setPeople(null);
        setBlocked([]);
        setAdding(false);
        setUsername("");
        queryRef.current = "";
        hydrated.current = false;
      } else if (
        body.requestId &&
        err instanceof FriendsRequestError &&
        err.status >= 400 &&
        err.status < 500 &&
        ![408, 429].includes(err.status)
      )
        scope?.write("friends:pending", null);
      setRetry(scope?.read<Command>("friends:pending") ?? { op: "list" });
    } finally {
      window.clearTimeout(timeout);
      if (pending.current === controller) pending.current = null;
      if (live() && pending.current === null) setBusy(false);
    }
  }
  useEffect(() => {
    active.current = true;
    void run({ op: "list" });
    const stripBadges = () =>
      setPeople(
        (old) => old?.map((person) => ({ ...person, guildBadge: undefined })) ?? null,
      );
    const suspend = () => {
      pending.current?.abort();
      pending.current = null;
      setBusy(false);
      cancelSearch();
      setCandidates(null);
      setPeople(null);
      setBlocked([]);
      if (!navigator.onLine) {
        setError("Offline. Reconnect to refresh Friends.");
        setRetry(scope?.read<Command>("friends:pending") ?? { op: "list" });
      }
    };
    const resume = () => {
      stripBadges();
      if (document.visibilityState === "visible" && navigator.onLine)
        void run({ op: "list" });
      else suspend();
    };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    window.addEventListener("offline", suspend);
    return () => {
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
      window.removeEventListener("offline", suspend);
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
      if (err instanceof FriendsRequestError && [401, 403].includes(err.status)) {
        scope?.clear("friends:");
        setPeople(null);
        setBlocked([]);
        setAdding(false);
        setUsername("");
        queryRef.current = "";
        setRetry({ op: "list" });
        setError(err.message);
        return;
      }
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
    scope?.write("friends:draft", value);
    const query = value.trim();
    queryRef.current = query;
    cancelSearch();
    setCandidates(null);
    if (query.length > 0 && !busy && !retry?.requestId) {
      setSearchBusy(true);
      searchTimer.current = window.setTimeout(() => void runSearch(query), 400);
    }
  }
  useSocialBackAction(
    adding,
    () => {
      if (!busy && !retry?.requestId) {
        setAdding(false);
        changeUsername("");
        scope?.write("friends:draft", null);
      }
    },
    "Add Friend",
  );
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
          <span className="accountIdentityLine">
            <span>{person.username}</span>
            {person.status === "friend" && person.guildBadge && (
              <GuildBadge badge={person.guildBadge} compact />
            )}
          </span>
          {person.status === "friend" && person.guildBadge && (
            <>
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
    <div className="friendsContent socialContent" aria-busy={busy}>
      {!adding && !error && (
        <SocialRefresh
          label="Refresh"
          disabled={busy}
          onClick={() => void run({ op: "list" })}
        />
      )}
      {adding ? (
        <>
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
                disabled={busy || people === null || !!retry?.requestId}
                onChange={(event) => changeUsername(event.target.value)}
              />
              <button
                type="submit"
                className="toolbarButton toolbarButton--text"
                disabled={
                  busy || people === null || !username.trim() || !!retry?.requestId
                }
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
        </>
      ) : null}
      {(error || retry?.requestId) && (
        <div role="alert">
          <p>{error || "A previous update was not confirmed. Retry the same update."}</p>
          <div className="friendsActions">
            <button
              type="button"
              className="toolbarButton toolbarButton--text"
              disabled={busy || !retry || (!!retry.requestId && people === null)}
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
      {!adding &&
        (people === null ? (
          !error && (
            <div className="socialEmpty">
              <p role="status">Loading Friends…</p>
            </div>
          )
        ) : (
          <>
            {people.length === 0 && blocked.length === 0 ? (
              <SocialEmpty
                icon="users"
                title="No friends yet."
                description="Find people you know by username. Adding a friend never shares your location."
              >
                <SocialAction
                  type="button"
                  disabled={busy || !!retry?.requestId}
                  onClick={() => {
                    setAdding(true);
                    scope?.write("friends:draft", "");
                  }}
                >
                  Add Friend
                </SocialAction>
              </SocialEmpty>
            ) : (
              <div className="socialListActions">
                <SocialAction
                  type="button"
                  disabled={busy || !!retry?.requestId}
                  onClick={() => {
                    setAdding(true);
                    scope?.write("friends:draft", "");
                  }}
                >
                  Add Friend
                </SocialAction>
              </div>
            )}
            {[
              ["Friends", "friend"],
              ["Incoming Requests", "incoming"],
              ["Sent Requests", "outgoing"],
            ]
              .filter(([, status]) => people.some((p) => p.status === status))
              .map(([label, status]) => (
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
          </>
        ))}
    </div>
  );
}
