import { invitationOrigin } from "./InvitationOrigin";
import { useSyncExternalStore } from "react";
export type MeetupSummary = { id: string; name: string; expiresAt: string };
export type MeetupInvite = MeetupSummary & { groupId: string; invitedBy: string };
export type MeetupMember = {
  id: string;
  alias: string;
  avatar_url?: string;
  sharing: boolean;
  location: { latitude: number; longitude: number; expiresAt: string } | null;
};
export type Meetup = MeetupSummary & {
  isOwner: boolean;
  memberId: string;
  revision: string;
  nearbyRevision: string;
  leaseUntil: string | null;
  serverNow: string;
  members: MeetupMember[];
};
type InvitationPreview = MeetupSummary & {
  inviteId: string;
  members: { id: string; alias: string }[];
  deadline: number;
};
type Marker = MeetupMember & { deadline: number };
type Snapshot = {
  groups: MeetupSummary[] | null;
  invitations: MeetupInvite[];
  current: Meetup | null;
  markers: Marker[];
  sharing: boolean;
  busy: boolean;
  error: string;
  inviteLink: string;
  inviteLinkDeadline: number;
  invitationToken: string;
  preview: InvitationPreview | null;
};
const empty = (): Snapshot => ({
  groups: null,
  invitations: [],
  current: null,
  markers: [],
  sharing: false,
  busy: false,
  error: "",
  inviteLink: "",
  inviteLinkDeadline: 0,
  invitationToken: "",
  preview: null,
});
let state = empty(),
  owner: string | null = null,
  generation = 0,
  activeRequest: AbortController | null = null;
let getToken: (owner: string) => Promise<string> = async () => "";
let timer: number | undefined, expiryTimer: number | undefined;
let mapObserver: (markers: Marker[]) => void = () => {};
let pendingStart = false,
  pendingStartGroup: string | null = null;
const subscribers = new Set<() => void>();
const subscribe = (subscriber: () => void) => {
  subscribers.add(subscriber);
  return () => {
    subscribers.delete(subscriber);
  };
};
export function useMeetups() {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
}
function publish(patch: Partial<Snapshot>) {
  state = { ...state, ...patch };
  subscribers.forEach((s) => s());
  if (patch.markers) mapObserver(state.markers);
}
export function bindMeetupMap(observer: (markers: Marker[]) => void) {
  mapObserver = observer;
  observer(state.markers);
}
export function bindMeetupToken(provider: (owner: string) => Promise<string>) {
  getToken = provider;
}
export function syncMeetupOwner(next: string | null) {
  if (next === owner) return;
  const incoming = owner === null ? state.invitationToken : "";
  void stopSharing();
  owner = next;
  generation++;
  publish({ ...empty(), invitationToken: incoming });
}
export function setInvitationToken(token: string) {
  if (/^[a-f0-9]{32}$/i.test(token)) publish({ invitationToken: token, preview: null });
}
function clearTimers() {
  if (timer !== undefined) window.clearTimeout(timer);
  if (expiryTimer !== undefined) window.clearInterval(expiryTimer);
  timer = undefined;
  expiryTimer = undefined;
}
function clearLive() {
  generation++;
  clearTimers();
  activeRequest?.abort();
  activeRequest = null;
  pendingStart = false;
  pendingStartGroup = null;
  const current = state.current
    ? {
        ...state.current,
        members: state.current.members.map((m) => ({
          ...m,
          location: null,
          sharing: false,
        })),
      }
    : null;
  publish({ sharing: false, busy: false, markers: [], current, preview: null });
}
export class MeetupCommandError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
async function post(
  body: Record<string, unknown>,
  signal?: AbortSignal,
  expectedOwner = owner,
) {
  if (!expectedOwner) throw new Error("Sign in to use meetups.");
  const token = await getToken(expectedOwner);
  if (!token || expectedOwner !== owner || signal?.aborted)
    throw new Error("Sign in to use meetups.");
  const response = await fetch("/api/meetups", {
    method: "POST",
    cache: "no-store",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
    keepalive: body.op === "stop",
  });
  const data = await response.json();
  if (!response.ok)
    throw new MeetupCommandError(
      typeof data?.message === "string" ? data.message : "Meetups are unavailable.",
      response.status,
    );
  return data;
}
function validateMeetup(data: Meetup) {
  if (
    !data ||
    typeof data.id !== "string" ||
    typeof data.revision !== "string" ||
    !Array.isArray(data.members) ||
    !Number.isFinite(Date.parse(data.serverNow))
  )
    throw new Error("Could not confirm meetup state.");
  return data;
}
function markers(data: Meetup, started: number): Marker[] {
  const server = Date.parse(data.serverNow),
    now = performance.now();
  return data.members.flatMap((m) => {
    const l = m.location;
    if (
      !l ||
      !m.sharing ||
      !Number.isFinite(l.latitude) ||
      !Number.isFinite(l.longitude) ||
      Math.abs(l.latitude) > 90 ||
      Math.abs(l.longitude) > 180
    )
      return [];
    const ms = Math.min(20000, Date.parse(l.expiresAt) - server) - (now - started);
    return ms > 0 ? [{ ...m, deadline: now + ms }] : [];
  });
}
function freshPosition(): Promise<{
  latitude: number;
  longitude: number;
  ageMs: number;
}> {
  return new Promise((resolve, reject) => {
    if (document.visibilityState !== "visible" || !navigator.geolocation) {
      reject(new Error("Location is unavailable."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const ageMs = Math.max(0, Math.ceil(Date.now() - position.timestamp));
        const { latitude, longitude, accuracy } = position.coords;
        if (
          !Number.isFinite(latitude) ||
          !Number.isFinite(longitude) ||
          !Number.isFinite(accuracy) ||
          accuracy < 0 ||
          ageMs > 10000
        ) {
          reject(new Error("A fresh location is unavailable. Try again."));
          return;
        }
        resolve({
          latitude: Math.round(latitude * 1000) / 1000,
          longitude: Math.round(longitude * 1000) / 1000,
          ageMs,
        });
      },
      (error) =>
        reject(
          new Error(
            error.code === 1
              ? "Location permission is denied. You can still use meetups without sharing."
              : "Location is unavailable. Try again.",
          ),
        ),
      { enableHighAccuracy: false, maximumAge: 0, timeout: 8000 },
    );
  });
}
async function bounded(body: Record<string, unknown>, expected: number) {
  const controller = new AbortController();
  activeRequest = controller;
  const timeout = window.setTimeout(() => controller.abort(), 8000);
  try {
    const value = await post(body, controller.signal);
    if (expected !== generation) throw new Error("Meetup changed.");
    return value;
  } finally {
    window.clearTimeout(timeout);
    if (activeRequest === controller) activeRequest = null;
  }
}
async function action(body: Record<string, unknown>, consume: (data: any) => void) {
  if (state.busy || state.sharing || pendingStart) return;
  const expected = generation;
  publish({ busy: true, error: "" });
  try {
    const value = await bounded(body, expected);
    consume(value);
  } catch (error) {
    if (expected === generation)
      publish({
        error: error instanceof Error ? error.message : "Meetups are unavailable.",
      });
  } finally {
    if (expected === generation) publish({ busy: false });
  }
}
export function loadMeetups() {
  return action({ op: "list" }, (data) => {
    if (!Array.isArray(data.groups) || !Array.isArray(data.invitations))
      throw new Error("Could not confirm meetups.");
    publish({ groups: data.groups, invitations: data.invitations });
  });
}
export function selectMeetup(groupId: string) {
  return action({ op: "state", groupId }, (data) =>
    publish({
      current: validateMeetup(data),
      markers: [],
      inviteLink: "",
      inviteLinkDeadline: 0,
    }),
  );
}
export function createMeetup(name: string, groupId: string) {
  return action({ op: "create", name, groupId }, (data) =>
    publish({ current: validateMeetup(data), inviteLink: "", inviteLinkDeadline: 0 }),
  );
}
export function previewInvitation(inviteId?: string, inviteToken?: string) {
  if (state.busy || state.sharing) return;
  publish({ preview: null });
  const started = performance.now();
  return action(
    { op: "preview", ...(inviteId ? { inviteId } : { inviteToken }) },
    (data) => {
      const remaining =
        Date.parse(data?.expiresAt) -
        Date.parse(data?.serverNow) -
        (performance.now() - started);
      if (
        !data ||
        typeof data.id !== "string" ||
        typeof data.inviteId !== "string" ||
        typeof data.name !== "string" ||
        !Array.isArray(data.members) ||
        !Number.isFinite(remaining) ||
        remaining <= 0
      )
        throw new Error("Invitation unavailable. Preview it again.");
      const members = data.members.map((member: MeetupMember) => {
        if (typeof member?.id !== "string" || typeof member.alias !== "string")
          throw new Error("Could not confirm invitation members.");
        return { id: member.id, alias: member.alias };
      });
      publish({
        preview: {
          id: data.id,
          inviteId: data.inviteId,
          name: data.name,
          expiresAt: data.expiresAt,
          members,
          deadline: performance.now() + Math.min(600000, remaining),
        },
      });
    },
  );
}
export function clearInvitationPreview() {
  if (!state.busy) publish({ preview: null });
}
export function acceptInvitationPreview() {
  const preview = state.preview;
  if (!preview || performance.now() >= preview.deadline) {
    publish({ preview: null, error: "Invitation expired. Review a fresh invitation." });
    return;
  }
  return action({ op: "join", inviteId: preview.inviteId }, (data) =>
    publish({
      current: validateMeetup(data),
      invitationToken: "",
      preview: null,
      inviteLink: "",
      inviteLinkDeadline: 0,
    }),
  );
}
export function inviteFriend(targetId: string, inviteToken: string, notAfter: number) {
  const groupId = state.current?.id;
  if (!groupId || !state.current?.isOwner || state.busy || state.sharing || pendingStart)
    return;
  publish({ inviteLink: "", inviteLinkDeadline: 0 });
  const sent = performance.now();
  return action({ op: "invite", groupId, targetId, inviteToken }, (data) => {
    const current = validateMeetup(data);
    const remaining = Date.parse(current.expiresAt) - Date.parse(current.serverNow);
    const deadline = Math.min(notAfter, sent + remaining);
    if (!current.isOwner || !Number.isFinite(deadline) || deadline <= performance.now())
      throw new Error("Invitation expired. Invite your friend again.");
    publish({
      current,
      inviteLink: `${invitationOrigin()}/#meetup=${inviteToken}`,
      inviteLinkDeadline: deadline,
    });
  });
}
export function showMeetupList() {
  if (state.sharing || pendingStart) void stopSharing();
  publish({ current: null, groups: null, inviteLink: "", inviteLinkDeadline: 0 });
  void loadMeetups();
}
export async function leaveMeetup() {
  const current = state.current;
  if (!current) return;
  await stopSharing();
  await action(
    { op: current.isOwner ? "close" : "leave", groupId: current.id },
    (data) => {
      if (data.closed !== true) throw new Error("Could not confirm meetup ended.");
      publish({ current: null, groups: null, inviteLink: "", inviteLinkDeadline: 0 });
    },
  );
  if (!state.current) void loadMeetups();
}
export async function removeMeetupMember(peerId: string) {
  const current = state.current;
  if (!current?.isOwner) return;
  await stopSharing();
  return action({ op: "remove", groupId: current.id, peerId }, (data) =>
    publish({ current: validateMeetup(data), markers: [] }),
  );
}
export async function refreshMeetup() {
  if (state.current) await selectMeetup(state.current.id);
  else await loadMeetups();
}
export async function stopSharing() {
  const groupId = pendingStartGroup ?? (state.sharing ? state.current?.id : null);
  const previousOwner = owner;
  clearLive();
  const expected = generation;
  if (!groupId || !previousOwner) return;
  try {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 5000);
    try {
      const ended = validateMeetup(
        await post({ op: "stop", groupId }, controller.signal, previousOwner),
      );
      if (
        expected === generation &&
        owner === previousOwner &&
        state.current?.id === groupId
      )
        publish({ current: ended });
    } finally {
      window.clearTimeout(timeout);
    }
  } catch {
    if (
      expected === generation &&
      owner === previousOwner &&
      state.current?.id === groupId &&
      !state.error
    )
      publish({
        error:
          "Sharing stopped here. Server confirmation is unavailable; previous location expires within 20 seconds.",
      });
    /* Server lease is bounded; no offline replay. */
  }
}
async function updateSharing(expected: number) {
  const current = state.current;
  if (!current || expected !== generation || !state.sharing) return;
  try {
    const position = await freshPosition();
    if (expected !== generation || !state.sharing) return;
    const started = performance.now();
    const data = validateMeetup(
      await bounded(
        { op: "location", groupId: current.id, revision: current.revision, ...position },
        expected,
      ),
    );
    if (!data.leaseUntil || Date.parse(data.leaseUntil) <= Date.parse(data.serverNow))
      throw new Error("Sharing ended.");
    publish({ current: data, markers: markers(data, started) });
    timer = window.setTimeout(() => void updateSharing(expected), 4000);
  } catch (error) {
    if (expected === generation) {
      void stopSharing();
      publish({
        error: error instanceof Error ? error.message : "Sharing is unavailable.",
      });
    }
  }
}
export async function startSharing() {
  const current = state.current;
  if (!current || state.busy || state.sharing || pendingStart || !owner) return;
  const expected = generation;
  pendingStart = true;
  publish({ busy: true, error: "" });
  try {
    let position = await freshPosition();
    if (expected !== generation) return;
    pendingStartGroup = current.id;
    const started = performance.now();
    const startedState = validateMeetup(
      await bounded(
        { op: "start", groupId: current.id, revision: current.revision },
        expected,
      ),
    );
    // Permission was acquired before start; verify another fresh sample if the
    // network round trip consumed the original sample's allowed lifetime.
    if (performance.now() - started + position.ageMs > 10000)
      position = await freshPosition();
    else
      position = {
        ...position,
        ageMs: Math.min(10000, Math.ceil(position.ageMs + performance.now() - started)),
      };
    if (expected !== generation) return;
    const sampleStart = performance.now();
    const live = validateMeetup(
      await bounded(
        {
          op: "location",
          groupId: current.id,
          revision: startedState.revision,
          ...position,
        },
        expected,
      ),
    );
    if (!live.leaseUntil || Date.parse(live.leaseUntil) <= Date.parse(live.serverNow))
      throw new Error("Could not confirm sharing.");
    pendingStart = false;
    pendingStartGroup = null;
    publish({
      current: live,
      sharing: true,
      busy: false,
      markers: markers(live, sampleStart),
    });
    expiryTimer = window.setInterval(() => {
      const fresh = state.markers.filter((m) => m.deadline > performance.now());
      if (fresh.length !== state.markers.length) publish({ markers: fresh });
    }, 500);
    timer = window.setTimeout(() => void updateSharing(expected), 4000);
  } catch (error) {
    if (expected === generation) {
      void stopSharing();
      publish({
        error: error instanceof Error ? error.message : "Sharing is unavailable.",
      });
    }
  }
}
export function initializeMeetupLifecycle() {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") void stopSharing();
    else if (owner && state.current && !state.sharing && !state.busy)
      void refreshMeetup();
  });
  window.addEventListener("pagehide", () => void stopSharing());
  window.addEventListener("offline", () => {
    if (state.sharing || pendingStart) {
      void stopSharing();
      publish({ error: "Offline. Sharing stopped." });
    }
  });
}

// Party rendezvous is a stationary shared point, not a device position or
// a location lease. Its request lifecycle is separate from the live-map poll.
export type PartyPoint = { label: string; latitude: number; longitude: number };
export type PartyArrival = { id: string; alias: string; arrived: boolean };
export type PartyCoordination = {
  groupId: string;
  memberId: string;
  isOwner: boolean;
  meetingRevision: string;
  arrivalRevision: string;
  rendezvous: PartyPoint | null;
  members: PartyArrival[];
  serverNow: string;
  expiresAt: string;
};
export type PartyCoordinationCommand = {
  op: "coordination" | "set_rendezvous" | "clear_rendezvous" | "set_arrival";
  expectedMeetingRevision?: string;
  expectedArrivalRevision?: string;
  label?: string;
  latitude?: number;
  longitude?: number;
  arrived?: boolean;
};
export async function fetchPartyCoordination(
  groupId: string,
  body: PartyCoordinationCommand,
  signal: AbortSignal,
): Promise<PartyCoordination> {
  const expectedOwner = owner;
  if (!expectedOwner || state.current?.id !== groupId || signal.aborted)
    throw new Error("Party unavailable.");
  const result = await post({ ...body, groupId }, signal, expectedOwner);
  if (owner !== expectedOwner || state.current?.id !== groupId || signal.aborted)
    throw new Error("Party changed.");
  const id = (value: unknown) =>
    typeof value === "string" &&
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
  if (
    !result ||
    result.groupId !== groupId ||
    !id(result.memberId) ||
    !id(result.meetingRevision) ||
    !id(result.arrivalRevision) ||
    typeof result.isOwner !== "boolean" ||
    !Number.isFinite(Date.parse(result.serverNow)) ||
    !Number.isFinite(Date.parse(result.expiresAt)) ||
    !Array.isArray(result.members) ||
    result.members.length > 8 ||
    result.members.some(
      (m: PartyArrival) =>
        !id(m.id) ||
        typeof m.alias !== "string" ||
        m.alias.includes("@") ||
        typeof m.arrived !== "boolean",
    ) ||
    new Set(result.members.map((m: PartyArrival) => m.id)).size !==
      result.members.length ||
    !result.members.some((m: PartyArrival) => m.id === result.memberId) ||
    (result.rendezvous !== null &&
      (!result.rendezvous ||
        typeof result.rendezvous.label !== "string" ||
        !result.rendezvous.label.trim() ||
        result.rendezvous.label.length > 60 ||
        !Number.isFinite(result.rendezvous.latitude) ||
        !Number.isFinite(result.rendezvous.longitude) ||
        Math.abs(result.rendezvous.latitude) > 90 ||
        Math.abs(result.rendezvous.longitude) > 180))
  )
    throw new Error("Could not confirm party coordination.");
  return result;
}
