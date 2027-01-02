import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AppIcon } from "../shared/AppIcon";
import { GuildComposeDialog } from "../account/GuildComposeDialog";
import { socialSession, isSocialSessionCurrent } from "../account/SocialSession";
type Context = { owner: string; festivalId: number };
let current: Context | null = null;
let tokenFor: (owner: string) => Promise<string> = async () => "";
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export function bindAttendanceToken(provider: (owner: string) => Promise<string>) {
  tokenFor = provider;
}
export function publishAttendanceContext(
  owner: string | null,
  festivalId: number | null,
) {
  const next =
    owner &&
    typeof festivalId === "number" &&
    Number.isSafeInteger(festivalId) &&
    festivalId > 0
      ? { owner, festivalId }
      : null;
  if (
    (current === null && next === null) ||
    (current?.owner === next?.owner && current?.festivalId === next?.festivalId)
  )
    return;
  current = next;
  listeners.forEach((listener) => listener());
}
type Slot = { seasonId: string; openingId: number | null };
type Choice = Slot & { label: string; startDate: string; endDate: string };
type Scope = "private" | "friends";
type Plan = Slot & { visibility: Scope };
type Friend = Slot & { id: string; username: string };
type Snapshot = { choices: Choice[]; mine: Plan[]; friends: Friend[] };
type Command = {
  op: "list" | "set" | "remove";
  festivalId: number;
  seasonId?: string;
  openingId?: number | null;
  visibility?: Scope;
  startDate?: string;
  endDate?: string;
  requestId?: string;
};
const key = (slot: Slot) => slot.seasonId + ":" + (slot.openingId ?? "season");
const sameContext = (context: Context) =>
  current?.owner === context.owner && current.festivalId === context.festivalId;
function dates(start: string, end: string) {
  const format = (day: string) =>
    new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" }).format(
      new Date(day + "T00:00:00Z"),
    );
  return start === end ? format(start) : format(start) + " – " + format(end);
}
const choiceLabel = (choice: Choice) =>
  (choice.openingId === null ? choice.label + " season · " : "") +
  dates(choice.startDate, choice.endDate);
class AttendanceError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
async function request(
  context: Context,
  command: Command,
  signal: AbortSignal,
): Promise<Snapshot> {
  const token = await tokenFor(context.owner);
  signal.throwIfAborted();
  if (!token || !sameContext(context))
    throw new AttendanceError("Sign in to use attendance plans.", 401);
  const response = await fetch("/api/attendance", {
    method: "POST",
    cache: "no-store",
    signal,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
  });
  const data = await response.json().catch(() => null);
  signal.throwIfAborted();
  if (!sameContext(context))
    throw new AttendanceError("Sign in to use attendance plans.", 401);
  if (!response.ok)
    throw new AttendanceError(
      typeof data?.message === "string" ? data.message : "Unable to load plans.",
      response.status,
    );
  if (
    !Array.isArray(data?.choices) ||
    !Array.isArray(data.mine) ||
    !Array.isArray(data.friends) ||
    data.choices.length > 400 ||
    data.mine.length > 64 ||
    data.friends.length > 400
  )
    throw Error("Attendance plans could not be confirmed.");
  return data;
}
export function DetailAttendance() {
  const context = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  const [opened, setOpened] = useState<Context | null>(null);
  useEffect(() => {
    const hide = () => {
      if (document.visibilityState !== "visible") setOpened(null);
    };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);
  useEffect(() => {
    setOpened(null);
  }, [context?.owner, context?.festivalId]);
  if (!context) return null;
  return (
    <>
      <button
        className="detailInfoRow panelRow sectionRow panelRow--interactive"
        type="button"
        onClick={() => setOpened(context)}
        style={{ width: "100%", textAlign: "left" }}
      >
        <span className="detailInfoKey panelRowIcon sectionRowIcon" aria-hidden="true">
          <AppIcon name="users" />
        </span>
        <span className="detailInfoValue sectionRowTitle">Attendance</span>
        <span className="detailScheduleChevron" aria-hidden="true">
          <AppIcon name="chevron-right" width={16} height={16} />
        </span>
      </button>
      {opened && sameContext(opened) && (
        <AttendanceDialog
          key={opened.owner + ":" + opened.festivalId}
          context={opened}
          close={() => setOpened(null)}
        />
      )}
    </>
  );
}
function AttendanceDialog({ context, close }: { context: Context; close: () => void }) {
  const scope = useRef(socialSession(context.owner)).current;
  const receiptKey = "attendance:" + context.festivalId + ":pending";
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null),
    [failure, setFailure] = useState(""),
    [notice, setNotice] = useState("");
  const [pending, setPending] = useState<Command | null>(
    scope?.read<Command>(receiptKey) ?? null,
  );
  const [choiceID, setChoiceID] = useState(""),
    [visibility, setVisibility] = useState<Scope>("private");
  const [busy, setBusy] = useState(false),
    [writing, setWriting] = useState(false);
  const active = useRef<AbortController | null>(null),
    mounted = useRef(false);
  const selected = useRef("");
  selected.current = choiceID;
  function commit(value: Snapshot) {
    const next = value.choices.some((choice) => key(choice) === selected.current)
      ? selected.current
      : value.mine[0]
        ? key(value.mine[0])
        : value.choices[0]
          ? key(value.choices[0])
          : "";
    setSnapshot(value);
    setChoiceID(next);
    setVisibility(value.mine.find((plan) => key(plan) === next)?.visibility ?? "private");
  }
  async function run(command: Command) {
    if (
      active.current ||
      !mounted.current ||
      !sameContext(context) ||
      !isSocialSessionCurrent(scope)
    )
      return;
    const controller = new AbortController();
    active.current = controller;
    const mutate = command.op !== "list";
    setBusy(true);
    setWriting(mutate);
    setFailure("");
    setNotice("");
    if (mutate) {
      scope?.write(receiptKey, command);
      setPending(command);
    } else setSnapshot(null);
    try {
      const value = await request(
        context,
        command,
        AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
      );
      if (
        !mounted.current ||
        controller.signal.aborted ||
        !sameContext(context) ||
        !isSocialSessionCurrent(scope)
      )
        return;
      commit(value);
      if (mutate) {
        scope?.write(receiptKey, null);
        setPending(null);
        setNotice(command.op === "remove" ? "Plan Removed" : "Plan Saved");
      }
    } catch (error) {
      if (
        !mounted.current ||
        controller.signal.aborted ||
        !sameContext(context) ||
        !isSocialSessionCurrent(scope)
      )
        return;
      setSnapshot(null);
      setFailure(
        error instanceof Error ? error.message : "Attendance plans unavailable.",
      );
      if (
        error instanceof AttendanceError &&
        error.status < 500 &&
        error.status !== 408 &&
        error.status !== 429
      ) {
        scope?.write(receiptKey, null);
        setPending(null);
      }
    } finally {
      if (mounted.current && active.current === controller) {
        active.current = null;
        setBusy(false);
        setWriting(false);
      }
    }
  }
  const refresh = () => run({ op: "list", festivalId: context.festivalId });
  useEffect(() => {
    mounted.current = true;
    void refresh();
    return () => {
      mounted.current = false;
      active.current?.abort();
      active.current = null;
    };
  }, []);
  const choice = snapshot?.choices.find((item) => key(item) === choiceID);
  const existing = snapshot?.mine.find((plan) => key(plan) === choiceID);
  function select(id: string) {
    setChoiceID(id);
    setVisibility(
      snapshot?.mine.find((plan) => key(plan) === id)?.visibility ?? "private",
    );
  }
  function update(op: "set" | "remove") {
    if (!choice || busy || pending) return;
    void run({
      op,
      festivalId: context.festivalId,
      seasonId: choice.seasonId,
      openingId: choice.openingId,
      requestId: crypto.randomUUID(),
      ...(op === "set"
        ? { visibility, startDate: choice.startDate, endDate: choice.endDate }
        : {}),
    });
  }
  return (
    <GuildComposeDialog title="Attendance" blocked={writing} onCancel={close}>
      <div className="guildActivity">
        {!snapshot && !failure && <p role="status">Loading Plans…</p>}
        {failure && (
          <>
            <p role="alert">{failure}</p>
            <button
              className="toolbarButton toolbarButton--text"
              disabled={busy}
              onClick={() => void refresh()}
            >
              Refresh Plans
            </button>
          </>
        )}
        {snapshot && (
          <>
            {pending && (
              <>
                <p>A previous update could not be confirmed.</p>
                <button
                  className="toolbarButton toolbarButton--text"
                  disabled={busy}
                  onClick={() => void run(pending)}
                >
                  Retry Same Update
                </button>
              </>
            )}
            <h4>Your Plans</h4>
            <p>
              Only Me is the default. Friends shares selected faire dates with accepted
              friends only, not your location or check-ins. Plans expire after their
              dates.
            </p>
            {snapshot.choices.length === 0 ? (
              <p>No confirmed upcoming dates.</p>
            ) : (
              <>
                <label>
                  Dates{" "}
                  <select
                    value={choiceID}
                    disabled={busy || !!pending}
                    onChange={(event) => select(event.target.value)}
                  >
                    {snapshot.choices.map((item) => (
                      <option key={key(item)} value={key(item)}>
                        {choiceLabel(item)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Visible To{" "}
                  <select
                    value={visibility}
                    disabled={busy || !!pending}
                    onChange={(event) => setVisibility(event.target.value as Scope)}
                  >
                    <option value="private">Only Me</option>
                    <option value="friends">Friends</option>
                  </select>
                </label>
                <button
                  className="toolbarButton toolbarButton--text"
                  disabled={
                    !choice || busy || !!pending || existing?.visibility === visibility
                  }
                  onClick={() => update("set")}
                >
                  {existing ? "Save Plan" : "Add Plan"}
                </button>
                {existing && (
                  <button
                    className="toolbarButton toolbarButton--text"
                    disabled={busy || !!pending}
                    onClick={() => update("remove")}
                  >
                    Remove Plan
                  </button>
                )}
              </>
            )}
            {snapshot.mine.length > 0 && (
              <section aria-label="Planned Visits">
                <h4>Planned Visits</h4>
                {snapshot.mine.map((plan) => {
                  const item = snapshot.choices.find((value) => key(value) === key(plan));
                  return (
                    item && (
                      <p key={key(plan)}>
                        {choiceLabel(item)} ·{" "}
                        {plan.visibility === "private" ? "Only Me" : "Friends"}
                      </p>
                    )
                  );
                })}
              </section>
            )}
            <section aria-label="Friends Attending">
              <h4>Friends Attending</h4>
              {snapshot.friends.length === 0 ? (
                <p>No friends have shared plans.</p>
              ) : (
                snapshot.friends.map((friend) => {
                  const item = snapshot.choices.find(
                    (value) => key(value) === key(friend),
                  );
                  return (
                    item && (
                      <p key={friend.id + ":" + key(friend)}>
                        {friend.username} · {choiceLabel(item)}
                      </p>
                    )
                  );
                })
              )}
            </section>
          </>
        )}
        {writing && <p role="status">Saving…</p>}
        {notice && <p role="status">{notice}</p>}
        <button
          className="toolbarButton toolbarButton--text"
          disabled={writing}
          onClick={close}
        >
          Close
        </button>
      </div>
    </GuildComposeDialog>
  );
}
