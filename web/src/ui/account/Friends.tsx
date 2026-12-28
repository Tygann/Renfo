import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { FormEvent } from "react";
import { MeetupsContent } from "./Meetups";
import { syncMeetupOwner } from "./MeetupState";

type Status = "friend" | "incoming" | "outgoing" | "none" | "blocked";
type Person = { id: string; username: string; status: Status; avatar_url?: string };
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
  available: boolean | null;
  tab: "friends" | "meetups";
};
let state: State = {
  owner: null,
  opened: false,
  editing: false,
  available: null,
  tab: "friends",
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
export function syncFriendsIdentity(owner: string | null, editing: boolean) {
  if (state.owner === owner && state.editing === editing) return;
  const ownerChanged = state.owner !== owner;
  if (state.owner && ownerChanged && state.opened) closeFriends();
  if (ownerChanged) {
    availabilityGeneration++;
    syncMeetupOwner(null);
    publish({ owner, editing, available: null });
    void refreshAvailability();
  } else publish({ editing });
}
export function openFriends(tab: "friends" | "meetups" = "friends") {
  if (state.opened) {
    publish({ tab });
    return;
  }
  modal.open();
  publish({ opened: true, tab });
}
export function closeFriends() {
  if (!state.opened) return;
  publish({ opened: false });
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
export function FriendsDialog() {
  const snapshot = useFriends();
  return (
    <div id="friendsModal" hidden>
      <button
        className="friendsBackdrop"
        type="button"
        aria-label="Dismiss Friends"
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
          <h2 id="friendsTitle">Friends</h2>
          <button
            className="toolbarButton toolbarButton--icon"
            data-panel-material=""
            type="button"
            aria-label="Close Friends"
            onClick={closeFriends}
          >
            ×
          </button>
        </header>
        <div className="friendsScrollBody">
          {snapshot.opened &&
            (snapshot.owner && snapshot.available === true ? (
              <>
                <div
                  className="friendsTabs segmentedControl"
                  role="group"
                  aria-label="Friends and meetups"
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
                </div>
                {snapshot.tab === "friends" ? (
                  <FriendsContent key={snapshot.owner} owner={snapshot.owner} />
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
                Sign in to your Renfo account to add friends. Friendship does not share
                your location.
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

function FriendsContent({ owner }: { owner: string }) {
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
    try {
      const result = await command(owner, body, controller.signal);
      if (!active.current || state.owner !== owner) return;
      setPeople(result.people ?? []);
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
    return () => {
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
    if (query.length >= 2 && !busy && !retry?.requestId) {
      setSearchBusy(true);
      searchTimer.current = window.setTimeout(() => void runSearch(query), 400);
    }
  }
  function search(event: FormEvent) {
    event.preventDefault();
    const clean = username.trim();
    if (clean.length >= 2 && !busy && !retry?.requestId) void runSearch(clean);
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
        <span className="friendsName">{person.username}</span>
        {actions(person)}
      </li>
    );
  }
  return (
    <div className="friendsContent" aria-busy={busy}>
      <p className="detailEditHelpText">
        Search by username (at least 2 characters). Adding a friend does not share your
        location.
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
            disabled={busy || username.trim().length < 2 || !!retry?.requestId}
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
