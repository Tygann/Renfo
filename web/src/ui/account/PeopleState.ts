import { useSyncExternalStore } from "react";

type Position = {
  latitude: number;
  longitude: number;
  captured: number;
  age: number;
};
type Location = { latitude: number; longitude: number; deadline: number };
export type PeopleMember = {
  id: string;
  alias: string;
  avatar_url: string;
  revision: string;
  outgoingDeadline: number;
  location: Location | null;
};
export type PeopleMarker = PeopleMember & { location: Location };
type State = {
  members: PeopleMember[] | null;
  active: string[];
  pending: string | null;
  busy: boolean;
  error: string | null;
  notice: string | null;
  selected: string | null;
};
const empty = (): State => ({
  members: null,
  active: [],
  pending: null,
  busy: false,
  error: null,
  notice: null,
  selected: null,
});
let state = empty();
const listeners = new Set<() => void>();
let mapObserver: (markers: PeopleMarker[]) => void = () => {};
let lastMarkerKey: string | null = null;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const usePeople = () =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validId = (value: unknown): value is string =>
  typeof value === "string" && uuid.test(value);
const coarse = (value: unknown, max: number): value is number =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  Math.abs(value) <= max &&
  Math.round(value * 1000) / 1000 === value;
const time = (value: unknown) => (typeof value === "string" ? Date.parse(value) : NaN);
const visible = () => document.visibilityState === "visible" && navigator.onLine;
export function parsePeople(
  data: unknown,
  sent: number,
  now = performance.now(),
): PeopleMember[] {
  if (!data || typeof data !== "object") throw new Error("Invalid People response.");
  const d = data as { serverNow?: unknown; members?: unknown };
  const server = time(d.serverNow),
    elapsed = Math.max(0, now - sent);
  if (!Number.isFinite(server) || !Array.isArray(d.members))
    throw new Error("Invalid People response.");
  const seen = new Set<string>();
  return d.members.map((m: Record<string, unknown>) => {
    if (
      !m ||
      !validId(m.id) ||
      !validId(m.revision) ||
      typeof m.alias !== "string" ||
      seen.has(m.id) ||
      m.avatar_url !== "/api/avatars/" + m.id
    )
      throw new Error("Invalid People member.");
    seen.add(m.id);
    const lease = Math.min(time(m.leaseUntil), time(m.grantUntil));
    const outgoingDeadline = Number.isFinite(lease)
      ? now + Math.max(0, Math.min(35000, lease - server) - elapsed)
      : 0;
    const l = m.location as {
      latitude?: unknown;
      longitude?: unknown;
      expiresAt?: unknown;
    } | null;
    const duration = time(l?.expiresAt) - server;
    const remaining = Math.min(20000, duration) - elapsed;
    const location =
      m.sharing === true &&
      l &&
      duration > 0 &&
      duration <= 20000 &&
      remaining > 0 &&
      coarse(l.latitude, 90) &&
      coarse(l.longitude, 180)
        ? {
            latitude: l.latitude,
            longitude: l.longitude,
            deadline: now + remaining,
          }
        : null;
    return {
      id: m.id,
      alias: m.alias,
      avatar_url: m.avatar_url,
      revision: m.revision,
      outgoingDeadline,
      location,
    };
  });
}
function publish(patch: Partial<State>) {
  state = { ...state, ...patch };
  const markers = (state.members ?? []).filter((m): m is PeopleMarker =>
    Boolean(m.location && m.location.deadline > performance.now()),
  );
  const key = JSON.stringify(
    markers.map((m) => [
      m.id,
      m.alias,
      m.avatar_url,
      m.location.latitude,
      m.location.longitude,
    ]),
  );
  if (lastMarkerKey !== key) {
    lastMarkerKey = key;
    mapObserver(markers);
  }
  listeners.forEach((l) => l());
}
export function bindPeopleMap(observer: typeof mapObserver) {
  mapObserver = observer;
  lastMarkerKey = null;
  publish({});
}
export function selectPeopleMember(id: string | null) {
  publish({ selected: id });
}
let owner: string | null = null;
let generation = 0;
let getToken: (owner: string) => Promise<string> = async () => "";
let timer: ReturnType<typeof setTimeout> | undefined;
let expiry: ReturnType<typeof setInterval> | undefined;
let request: AbortController | null = null;
let active = new Map<string, string>();
let possiblyStarted = new Set<string>();
let lastToken = "";
let revokeWork: Promise<boolean> | null = null;
let started = false;
let permission: PermissionStatus | null = null;
let permissionListener: (() => void) | null = null;
const stoppedText =
  "Sharing stopped here. Server confirmation is unavailable; previous locations expire within 20 seconds.";
export function bindPeopleToken(provider: typeof getToken) {
  getToken = provider;
}
function current(expected: number, expectedOwner: string) {
  return generation === expected && owner === expectedOwner && visible();
}
function clearTimers() {
  clearTimeout(timer);
  timer = undefined;
  request?.abort();
  request = null;
}
function invalidate() {
  generation++;
  clearTimers();
}
function clearMembers() {
  publish({
    members: state.members?.map((m) => ({ ...m, location: null })) ?? null,
  });
}
function clearPermission() {
  if (permission && permissionListener)
    permission.removeEventListener("change", permissionListener);
  permission = null;
  permissionListener = null;
}
function resetSharing() {
  active = new Map();
  possiblyStarted = new Set();
  lastToken = "";
  clearPermission();
}
async function post(
  body: Record<string, unknown>,
  expected: number,
  expectedOwner: string,
) {
  const queuedAt = performance.now();
  if (!current(expected, expectedOwner)) throw new Error("People is unavailable.");
  const token = await getToken(expectedOwner);
  if (!token || !current(expected, expectedOwner))
    throw new Error("Sign in again to use People.");
  // Retain only the old in-memory bearer needed to revoke our own pending/active grant.
  if (body.op === "start" || body.op === "location") lastToken = token;
  const controller = new AbortController();
  request = controller;
  const timeout = setTimeout(() => controller.abort(), 8000);
  const sent = performance.now();
  try {
    if (body.op === "location") {
      const ageMs = Math.ceil(Number(body.ageMs) + sent - queuedAt);
      if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > 10000)
        throw new Error("A fresh location is unavailable.");
      body = { ...body, ageMs };
    }
    const response = await fetch("/api/people", {
      method: "POST",
      cache: "no-store",
      credentials: "omit",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!current(expected, expectedOwner) || controller.signal.aborted)
      throw new Error("People request interrupted.");
    if (!response.ok)
      throw new Error(
        response.status === 401 || response.status === 403
          ? "People is unavailable for this account."
          : "People is unavailable. Refresh and try again.",
      );
    const rows = parsePeople(await response.json(), sent);
    if (!current(expected, expectedOwner) || controller.signal.aborted)
      throw new Error("People request interrupted.");
    return rows;
  } finally {
    clearTimeout(timeout);
    if (request === controller) request = null;
  }
}
// Stops are deliberately not tied to the cancelled request/generation. An
// old-owner bearer can revoke only that owner's own grant, never the new owner.
function revoke(ids: string[], token: string, all = false): Promise<boolean> {
  if (!ids.length && !all) return Promise.resolve(true);
  if (!token) return Promise.resolve(false);
  const bodies = all
    ? [{ op: "stop_all" }]
    : ids.map((targetId) => ({ op: "stop", targetId }));
  return Promise.all(
    bodies.map(async (body) => {
      try {
        const response = await fetch("/api/people", {
          method: "POST",
          cache: "no-store",
          credentials: "omit",
          keepalive: true,
          signal: AbortSignal.timeout(8000),
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        });
        if (!response.ok) return false;
        const rows = parsePeople(await response.json(), performance.now());
        return all
          ? rows.every((m) => m.outgoingDeadline <= performance.now())
          : !rows.some(
              (m) =>
                m.id === ("targetId" in body ? body.targetId : null) &&
                m.outgoingDeadline > performance.now(),
            );
      } catch {
        return false;
      }
    }),
  ).then((results) => results.every(Boolean));
}
function suspend(message: string | null = null, all = false) {
  const ids = [...new Set([...active.keys(), ...possiblyStarted])],
    token = lastToken;
  const previous = owner;
  invalidate();
  clearInterval(expiry);
  expiry = undefined;
  resetSharing();
  publish({
    active: [],
    pending: null,
    busy: false,
    error: message,
    notice: null,
    members: null,
  });
  if (ids.length || all) {
    const task = revoke(ids, token, all);
    revokeWork = task;
    const epoch = generation;
    void task.then((ok) => {
      if (revokeWork === task) revokeWork = null;
      if (owner === previous && generation === epoch) {
        if (!ok) publish({ error: stoppedText });
        else if (!message) publish({ notice: "Location sharing stopped." });
      }
      if (visible()) schedule();
    });
  }
}
export function syncPeopleOwner(next: string | null) {
  if (next === owner) return;
  suspend();
  owner = next;
  publish(empty());
  if (next && visible()) schedule(0);
}
export function stopPeopleBeforeSignOut() {
  suspend();
}
function schedule(delay = 4000) {
  clearTimeout(timer);
  if (owner && visible() && !state.busy && !revokeWork)
    timer = setTimeout(() => void tick(), delay);
}
function apply(rows: PeopleMember[]) {
  const now = performance.now();
  const previousActive = active.size;
  for (const [id, revision] of active) {
    const person = rows.find((m) => m.id === id);
    if (!person || person.revision !== revision || person.outgoingDeadline <= now) {
      active.delete(id);
      possiblyStarted.delete(id);
    }
  }
  if (!active.size && !possiblyStarted.size) {
    lastToken = "";
    clearPermission();
  }
  publish({
    members: rows,
    active: [...active.keys()],
    ...(previousActive > active.size
      ? { notice: "Location sharing ended. Start again if you want to share." }
      : {}),
  });
  if (expiry === undefined)
    expiry = setInterval(() => {
      const now = performance.now();
      if (!visible()) {
        suspend();
        return;
      }
      if (state.members?.some((m) => m.location && m.location.deadline <= now))
        publish({
          members: state.members.map((m) =>
            m.location && m.location.deadline <= now ? { ...m, location: null } : m,
          ),
        });
      if (
        [...active.keys()].some(
          (id) => (state.members?.find((m) => m.id === id)?.outgoingDeadline ?? 0) <= now,
        )
      ) {
        suspend("Location sharing expired. Start again if you want to share.");
        schedule();
      }
    }, 250);
}
function freshPosition(): Promise<Position> {
  return new Promise((resolve, reject) => {
    if (!visible() || !navigator.geolocation)
      return reject(new Error("Location is unavailable."));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        const age = Math.ceil(Date.now() - pos.timestamp);
        if (
          !visible() ||
          !Number.isFinite(age) ||
          age < 0 ||
          age > 10000 ||
          !Number.isFinite(latitude) ||
          Math.abs(latitude) > 90 ||
          !Number.isFinite(longitude) ||
          Math.abs(longitude) > 180 ||
          !Number.isFinite(accuracy) ||
          accuracy < 0
        )
          return reject(new Error("A fresh location is unavailable."));
        resolve({
          latitude: Math.round(latitude * 1000) / 1000,
          longitude: Math.round(longitude * 1000) / 1000,
          captured: performance.now(),
          age,
        });
      },
      (error) =>
        reject(
          new Error(
            error.code === 1
              ? "Location permission is denied."
              : "A fresh location is unavailable.",
          ),
        ),
      { maximumAge: 0, timeout: 8000, enableHighAccuracy: false },
    );
  });
}
function sample(pos: Position, id: string, revision: string) {
  const ageMs = Math.ceil(pos.age + performance.now() - pos.captured);
  if (ageMs < 0 || ageMs > 10000) throw new Error("A fresh location is unavailable.");
  return {
    op: "location",
    targetId: id,
    revision,
    latitude: pos.latitude,
    longitude: pos.longitude,
    ageMs,
  };
}
async function tick() {
  if (!owner || !visible() || state.busy || revokeWork) return;
  const expected = generation,
    expectedOwner = owner;
  try {
    if (active.size) {
      if (permission && permission.state !== "granted")
        throw new Error("Location permission ended.");
      const pos = await freshPosition();
      if (!current(expected, expectedOwner)) return;
      for (const [id, rev] of [...active]) {
        if (!current(expected, expectedOwner) || active.get(id) !== rev) return;
        apply(await post(sample(pos, id, rev), expected, expectedOwner));
      }
    } else apply(await post({ op: "state" }, expected, expectedOwner));
  } catch {
    if (!current(expected, expectedOwner)) return;
    suspend("People unavailable. Location sharing stopped.");
  }
  schedule();
}
export function refreshPeople() {
  if (!owner || !visible() || state.busy || revokeWork) return;
  invalidate(); // preserve active revisions, but refresh serially.
  publish({ error: null, notice: null });
  schedule(0);
}
export async function startPeopleShare(id: string) {
  if (
    !owner ||
    !visible() ||
    state.busy ||
    revokeWork ||
    active.has(id) ||
    active.size >= 8
  )
    return;
  const person = state.members?.find((m) => m.id === id);
  if (!person || person.outgoingDeadline > performance.now()) return;
  invalidate();
  const expected = generation,
    expectedOwner = owner;
  publish({ busy: true, pending: id, error: null, notice: null });
  try {
    let pos = await freshPosition();
    if (!current(expected, expectedOwner)) return;
    // Query only after explicit permission; listen for permission changes when supported.
    if (!permission && navigator.permissions?.query) {
      const status = await navigator.permissions
        .query({ name: "geolocation" })
        .catch(() => null);
      if (!current(expected, expectedOwner)) return;
      if (status && status.state !== "granted")
        throw new Error("Location permission is denied.");
      if (status) {
        permission = status;
        permissionListener = () => {
          if (status.state !== "granted") {
            suspend("Location permission ended.");
            schedule();
          }
        };
        status.addEventListener("change", permissionListener);
      }
    }
    possiblyStarted.add(id);
    const rows = await post(
      { op: "start", targetId: id, revision: person.revision },
      expected,
      expectedOwner,
    );
    if (!current(expected, expectedOwner)) return;
    const grant = rows.find((m) => m.id === id);
    if (
      !grant ||
      grant.revision === person.revision ||
      grant.outgoingDeadline <= performance.now()
    )
      throw new Error("Could not confirm sharing.");
    if (pos.age + performance.now() - pos.captured > 10000) pos = await freshPosition();
    if (!current(expected, expectedOwner)) return;
    const result = await post(sample(pos, id, grant.revision), expected, expectedOwner);
    if (!current(expected, expectedOwner)) return;
    const confirmed = result.find((m) => m.id === id);
    if (
      !confirmed ||
      confirmed.revision !== grant.revision ||
      confirmed.outgoingDeadline <= performance.now()
    )
      throw new Error("Could not confirm sharing.");
    active.set(id, grant.revision);
    possiblyStarted.delete(id);
    apply(result);
    publish({
      busy: false,
      pending: null,
      notice: "Sharing approximate location.",
    });
  } catch (error) {
    if (!current(expected, expectedOwner)) return;
    suspend(error instanceof Error ? error.message : "Could not start sharing.");
  }
  schedule();
}
export async function stopPeopleShare(id?: string) {
  if (!owner || revokeWork) return;
  const expectedOwner = owner;
  if (state.pending && id && id !== state.pending) return;
  const targets = id
    ? [id]
    : [
        ...new Set([
          ...active.keys(),
          ...possiblyStarted,
          ...(state.pending ? [state.pending] : []),
        ]),
      ];
  if (!targets.length) return;
  const mayHaveSent = targets.filter(
    (target) =>
      active.has(target) ||
      possiblyStarted.has(target) ||
      state.members?.some(
        (m) => m.id === target && m.outgoingDeadline > performance.now(),
      ),
  );
  invalidate();
  const expected = generation;
  // Don't cancel a different person's existing local grant when stopping one.
  for (const target of targets) {
    active.delete(target);
    possiblyStarted.delete(target);
  }
  const previouslyKnownToken = lastToken;
  publish({
    active: [...active.keys()],
    pending: null,
    busy: true,
    error: null,
    notice: null,
  });
  clearMembers();
  const token = previouslyKnownToken || (await getToken(expectedOwner).catch(() => ""));
  if (owner !== expectedOwner || generation !== expected) return;
  const work = revoke(mayHaveSent, token, !id && mayHaveSent.length > 0);
  revokeWork = work;
  const ok = await work;
  if (revokeWork === work) revokeWork = null;
  if (owner !== expectedOwner || generation !== expected) return;
  if (!ok) {
    suspend(stoppedText);
    schedule();
    return;
  }
  if (!active.size && !possiblyStarted.size) {
    lastToken = "";
    clearPermission();
  }
  publish({ busy: false, notice: "Location sharing stopped." });
  schedule(0);
}
export function initializePeopleLifecycle() {
  if (started) return;
  started = true;
  document.addEventListener("visibilitychange", () => {
    if (!visible()) suspend();
    else schedule(0);
  });
  window.addEventListener("pagehide", () => suspend());
  window.addEventListener("pageshow", () => {
    if (visible()) schedule(0);
  });
  window.addEventListener("offline", () => suspend("Offline. Location sharing stopped."));
  window.addEventListener("online", () => schedule(0));
}
