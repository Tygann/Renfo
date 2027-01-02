import type { GuildPhotoRun } from "./GuildPhoto";
import { useEffect, useRef, useState } from "react";
import { IconToolbarButton } from "../shared/TouchToolbar";
import { StockToolbarGlyph } from "../shared/StockToolbarGlyph";
import { SocialAction, SocialEmpty } from "./SocialPresentation";
import { GuildComposeDialog } from "./GuildComposeDialog";
import {
  downloadGuildEvent,
  meetingPointFromDraft,
  guildMeetingMapURL,
} from "./GuildEventPlanning";
import { GuildReportButton, type GuildReportRun } from "./GuildReports";
import {
  GuildFeed,
  useGuildContent,
  type ContentCommand,
  type ContentRun,
  type EventItem,
} from "./GuildFeed";

type Faire = { id: number; name: string; latitude?: number; longitude?: number };
type Draft = {
  title: string;
  festivalId: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  meetingSpot: string;
  latitude?: string;
  longitude?: string;
};
const initial = (): Draft => ({
  title: "",
  festivalId: "",
  startsAt: "",
  endsAt: "",
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  meetingSpot: "",
  latitude: "",
  longitude: "",
});
export function formatLocal(date: Date, zone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: zone,
  }).formatToParts(date);
  const part = (name: string) => parts.find((p) => p.type === name)?.value;
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
}
// A wall-clock minute in the selected IANA timezone, not the browser's zone.
// Discover offsets on either side of a timezone transition; reject a skipped
// or repeated minute instead of silently scheduling the wrong instant.
export function eventInstant(value: string, zone: string): string {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) throw Error("Choose a date and time.");
  const guess = Date.parse(value + "Z");
  if (!Number.isFinite(guess)) throw Error("Choose a valid date and time.");
  const matches = new Set<number>();
  for (const delta of [-24, -12, 0, 12, 24]) {
    const sample = guess + delta * 3600000;
    const offset = Date.parse(formatLocal(new Date(sample), zone) + "Z") - sample;
    const candidate = guess - offset;
    if (formatLocal(new Date(candidate), zone) === value) matches.add(candidate);
  }
  if (matches.size !== 1)
    throw Error(
      "This local time is skipped or repeated in that timezone. Choose an unambiguous time.",
    );
  return new Date([...matches][0]).toISOString();
}
function formatDate(date: string, zone: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: zone,
  }).format(new Date(date));
}
const responseLabels = { going: "Going", maybe: "Maybe", not_going: "Not Going" };
export function GuildActivity({
  guildId,
  owner,
  run,
  report,
  tab,
  onTabChange,
  onLockChange,
  photos,
}: {
  guildId: string;
  owner: string;
  run: ContentRun;
  report: GuildReportRun;
  tab: "feed" | "events";
  onTabChange: (tab: "feed" | "events") => void;
  onLockChange: (locked: boolean) => void;
  photos?: GuildPhotoRun;
}) {
  const [opened, setOpened] = useState<string | null>(null);
  useEffect(() => {
    if (tab === "feed") setOpened(null);
  }, [tab]);
  return tab === "feed" ? (
    <GuildFeed
      guildId={guildId}
      owner={owner}
      run={run}
      report={report}
      onLockChange={onLockChange}
      photos={photos}
      renderEvent={(item) => (
        <button
          className="toolbarButton toolbarButton--text"
          onClick={() => {
            setOpened(item.id);
            onTabChange("events");
          }}
        >
          View Event
        </button>
      )}
    />
  ) : (
    <GuildEvents
      key={opened ?? "list"}
      guildId={guildId}
      owner={owner}
      run={run}
      report={report}
      initialId={opened}
      onLockChange={onLockChange}
    />
  );
}
function GuildEvents({
  guildId,
  owner,
  run,
  initialId,
  report,
  onLockChange,
}: {
  onLockChange: (locked: boolean) => void;
  guildId: string;
  owner: string;
  run: ContentRun;
  initialId: string | null;
  report: GuildReportRun;
}) {
  const state = useGuildContent(run, owner, guildId, "events");
  const restored = useRef(false);
  const [items, setItems] = useState<EventItem[] | null>(null),
    [detail, setDetail] = useState<EventItem | null>(null),
    [selected, setSelected] = useState(initialId);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const [more, setMore] = useState(false),
    [editor, setEditor] = useState(false),
    [draft, setDraft] = useState(initial);
  const [faires, setFaires] = useState<Faire[] | null>(null),
    [faireError, setFaireError] = useState(false),
    [formError, setFormError] = useState("");
  const [cancelConfirm, setCancelConfirm] = useState(false);
  const [shareDraft, setShareDraft] = useState(false);
  const [attendeePageAdvanced, setAttendeePageAdvanced] = useState(false);
  const [calendarAlarm, setCalendarAlarm] = useState(false);
  useEffect(() => {
    setShareDraft(false);
    setCalendarAlarm(false);
  }, [selected]);
  const zones =
    typeof Intl.supportedValuesOf === "function"
      ? Intl.supportedValuesOf("timeZone")
      : [
          "UTC",
          "America/Chicago",
          "America/New_York",
          "America/Denver",
          "America/Los_Angeles",
          "Europe/London",
        ];
  const blocked = state.busy || !!state.retry;
  useEffect(() => {
    onLockChange(blocked || editor);
    return () => onLockChange(false);
  }, [blocked, editor, onLockChange]);
  function validItems(data: Awaited<ReturnType<ContentRun>>) {
    if (!Array.isArray(data.items) || data.items.length > 20)
      throw Error("Invalid event page.");
    return data.items as EventItem[];
  }
  async function getDetail(id: string, signal: AbortSignal, afterAttendeeId?: string) {
    const res = await run(
      "events",
      { op: "detail", guildId, itemId: id, afterAttendeeId },
      signal,
    );
    if (!res.event || res.event.id !== id) throw Error("Invalid event details.");
    if (!signal.aborted && selectedRef.current === id) {
      setDetail(res.event);
      setAttendeePageAdvanced(Boolean(afterAttendeeId));
    }
    return res.event;
  }
  async function refresh(signal: AbortSignal) {
    const page = validItems(await run("events", { op: "list", guildId }, signal));
    if (signal.aborted) return;
    setItems(page);
    setMore(page.length === 20);
    if (!restored.current) {
      restored.current = true;
      const saved = state.scope?.read<{
        draft: Draft;
        editId?: string;
        revision?: number;
      }>(state.draftKey);
      if (saved?.editId) {
        selectedRef.current = saved.editId;
        setSelected(saved.editId);
        const event = await getDetail(saved.editId, signal);
        if (
          !signal.aborted &&
          event.canManage &&
          event.revision === saved.revision &&
          !event.cancelled
        ) {
          setDraft(saved.draft);
          setEditor(true);
        } else state.saveDraft(null);
      } else if (saved) {
        setDraft(saved.draft);
        setEditor(true);
      }
    }
    if (selectedRef.current) await getDetail(selectedRef.current, signal);
    state.allow();
  }
  useEffect(() => {
    void state.work(refresh);
  }, [guildId]);
  useEffect(() => {
    if (!editor || faires) return;
    const ctrl = new AbortController();
    setFaireError(false);
    fetch("/api/festivals", { signal: ctrl.signal })
      .then(async (res) => {
        if (!res.ok) throw Error("Faire list unavailable");
        const data = await res.json();
        if (!Array.isArray(data)) throw Error("Invalid faire list");
        const rows = data
          .filter(
            (x: Faire) =>
              Number.isSafeInteger(x.id) && x.id > 0 && typeof x.name === "string",
          )
          .sort((a: Faire, b: Faire) => a.name.localeCompare(b.name));
        if (!ctrl.signal.aborted) setFaires(rows);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setFaireError(true);
      });
    return () => ctrl.abort();
  }, [editor, faires]);
  async function choose(id: string) {
    setSelected(id);
    selectedRef.current = id;
    setDetail(null);
    setEditor(false);
    await state.work((signal) => getDetail(id, signal));
  }
  async function submit(command: ContentCommand) {
    if (await state.mutate("events", command, refresh)) {
      state.saveDraft(null);
      setEditor(false);
      setDraft(initial());
      setCancelConfirm(false);
    }
  }
  function createOrEdit() {
    setFormError("");
    try {
      const startsAt =
        detail &&
        detail.startsAt &&
        formatLocal(new Date(detail.startsAt), draft.timezone) === draft.startsAt
          ? detail.startsAt
          : eventInstant(draft.startsAt, draft.timezone);
      const endsAt =
        detail &&
        detail.endsAt &&
        formatLocal(new Date(detail.endsAt), draft.timezone) === draft.endsAt
          ? detail.endsAt
          : eventInstant(draft.endsAt, draft.timezone);
      if (Date.parse(endsAt) <= Date.parse(startsAt))
        throw Error("End time must be after start time.");
      const meetingPoint = meetingPointFromDraft(
        draft.latitude ?? "",
        draft.longitude ?? "",
      );
      void submit({
        op: detail ? "edit" : "create",
        guildId,
        itemId: detail?.id ?? crypto.randomUUID(),
        requestId: crypto.randomUUID(),
        title: draft.title,
        festivalId: Number(draft.festivalId),
        startsAt,
        endsAt,
        timezone: draft.timezone,
        meetingSpot: draft.meetingSpot,
        ...(meetingPoint
          ? { meetingPoint }
          : detail?.meetingPoint
            ? { clearMeetingPoint: true }
            : {}),
        revision: detail?.revision,
      });
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Check event details.");
    }
  }
  function edit() {
    if (!detail) return;
    const next = {
      title: detail.title,
      festivalId: String(detail.festivalId ?? ""),
      startsAt: formatLocal(new Date(detail.startsAt), detail.timezone),
      endsAt: formatLocal(new Date(detail.endsAt), detail.timezone),
      timezone: detail.timezone,
      meetingSpot: detail.meetingSpot,
      latitude: detail.meetingPoint ? String(detail.meetingPoint.latitude) : "",
      longitude: detail.meetingPoint ? String(detail.meetingPoint.longitude) : "",
    };
    setDraft(next);
    state.saveDraft({ draft: next, editId: detail.id, revision: detail.revision });
    setFormError("");
    setEditor(true);
  }
  const update = (op: string, extra: Partial<ContentCommand> = {}) => {
    if (detail)
      void submit({
        op,
        guildId,
        itemId: detail.id,
        requestId: crypto.randomUUID(),
        ...extra,
      });
  };
  const field = (k: keyof Draft, value: string) => {
    const next = {
      ...draft,
      [k]: value,
      ...(k === "festivalId" && value !== draft.festivalId
        ? { latitude: "", longitude: "" }
        : {}),
    };
    setDraft(next);
    state.saveDraft({ draft: next, editId: detail?.id, revision: detail?.revision });
  };
  if (state.restricted)
    return (
      <section className="guildActivity" aria-label="Guild events">
        <p role="alert">{state.error}</p>
        <button
          className="toolbarButton toolbarButton--text"
          onClick={() => {
            selectedRef.current = null;
            setSelected(null);
            setDetail(null);
            void state.work(refresh);
          }}
          disabled={state.busy}
        >
          Check event access again
        </button>
      </section>
    );
  return (
    <section className="guildActivity" aria-label="Guild events" aria-busy={state.busy}>
      {!editor && state.error && <p role="alert">{state.error}</p>}
      {state.notice && <p role="status">{state.notice}</p>}
      {state.busy && <p role="status">Loading events…</p>}
      {!editor && (
        <div className="guildSectionToolbar">
          {state.retry ? (
            <button
              className="toolbarButton toolbarButton--text"
              disabled={state.busy}
              onClick={() => void submit(state.retry!.command)}
            >
              Retry same event update
            </button>
          ) : (
            <IconToolbarButton
              aria-label="Refresh Events"
              title="Refresh Events"
              disabled={state.busy}
              onClick={() => void state.work(refresh)}
            >
              <StockToolbarGlyph name="refresh-cw" />
            </IconToolbarButton>
          )}
          {!selected && (
            <SocialAction
              disabled={blocked || !items}
              onClick={() => {
                const next = initial();
                setDraft(next);
                state.saveDraft({ draft: next });
                setFormError("");
                setEditor(true);
              }}
            >
              Create Event
            </SocialAction>
          )}
        </div>
      )}
      {selected && (
        <button
          className="toolbarButton toolbarButton--text"
          disabled={blocked}
          onClick={() => {
            setSelected(null);
            selectedRef.current = null;
            setDetail(null);
            setEditor(false);
          }}
        >
          Back to Events
        </button>
      )}
      {editor && (
        <GuildComposeDialog
          title={detail ? "Edit Event" : "Create Event"}
          blocked={blocked}
          onCancel={() => {
            state.saveDraft(null);
            setEditor(false);
          }}
        >
          {state.error && <p role="alert">{state.error}</p>}
          {state.retry && (
            <button
              className="toolbarButton toolbarButton--text"
              disabled={state.busy}
              onClick={() => void submit(state.retry!.command)}
            >
              Retry same event update
            </button>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!blocked && faires && draft.festivalId) createOrEdit();
            }}
          >
            <label>
              Event title{" "}
              <input
                required
                maxLength={160}
                value={draft.title}
                onChange={(e) => field("title", e.target.value)}
                disabled={blocked}
              />
            </label>
            <label>
              Faire{" "}
              <select
                required
                value={draft.festivalId}
                onChange={(e) => field("festivalId", e.target.value)}
                disabled={blocked || !faires}
              >
                <option value="">Choose faire</option>
                {faires?.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
            {faireError && (
              <p role="alert">
                Faire list unavailable. Close and reopen the editor to try again.
              </p>
            )}
            {!faires && !faireError && <p role="status">Loading faires…</p>}
            <label>
              Timezone{" "}
              <select
                value={draft.timezone}
                onChange={(e) => field("timezone", e.target.value)}
                disabled={blocked}
              >
                {[...new Set([draft.timezone, ...zones])].map((z) => (
                  <option key={z}>{z}</option>
                ))}
              </select>
            </label>
            <label>
              Starts{" "}
              <input
                type="datetime-local"
                required
                value={draft.startsAt}
                onChange={(e) => field("startsAt", e.target.value)}
                disabled={blocked}
              />
            </label>
            <label>
              Ends{" "}
              <input
                type="datetime-local"
                required
                value={draft.endsAt}
                onChange={(e) => field("endsAt", e.target.value)}
                disabled={blocked}
              />
            </label>
            <label>
              Meeting spot{" "}
              <input
                maxLength={500}
                required
                value={draft.meetingSpot}
                onChange={(e) => field("meetingSpot", e.target.value)}
                disabled={blocked}
              />
            </label>
            <fieldset>
              <legend>Optional map point</legend>
              <p>
                Enter a meeting place, not your current location. Visible only to current
                Guild members.
              </p>
              <label>
                Latitude{" "}
                <input
                  type="number"
                  inputMode="decimal"
                  min="-90"
                  max="90"
                  step="any"
                  value={draft.latitude ?? ""}
                  onChange={(event) => field("latitude", event.target.value)}
                  disabled={blocked}
                />
              </label>
              <label>
                Longitude{" "}
                <input
                  type="number"
                  inputMode="decimal"
                  min="-180"
                  max="180"
                  step="any"
                  value={draft.longitude ?? ""}
                  onChange={(event) => field("longitude", event.target.value)}
                  disabled={blocked}
                />
              </label>
              {faires?.some(
                (f) =>
                  String(f.id) === draft.festivalId &&
                  typeof f.latitude === "number" &&
                  typeof f.longitude === "number",
              ) && (
                <button
                  type="button"
                  className="toolbarButton toolbarButton--text"
                  disabled={blocked}
                  onClick={() => {
                    const faire = faires?.find((f) => String(f.id) === draft.festivalId);
                    if (
                      typeof faire?.latitude !== "number" ||
                      typeof faire.longitude !== "number"
                    )
                      return;
                    const next = {
                      ...draft,
                      latitude: String(faire.latitude),
                      longitude: String(faire.longitude),
                    };
                    setDraft(next);
                    state.saveDraft({
                      draft: next,
                      editId: detail?.id,
                      revision: detail?.revision,
                    });
                  }}
                >
                  Use Faire Location
                </button>
              )}
            </fieldset>
            {formError && <p role="alert">{formError}</p>}
            <button
              className="toolbarButton toolbarButton--text"
              disabled={
                blocked ||
                !faires ||
                !draft.festivalId ||
                !draft.title.trim() ||
                !draft.meetingSpot.trim() ||
                !draft.startsAt ||
                !draft.endsAt
              }
            >
              {detail ? "Save Event" : "Create Event"}
            </button>
            <button
              className="toolbarButton toolbarButton--text"
              type="button"
              disabled={blocked}
              onClick={() => {
                state.saveDraft(null);
                setEditor(false);
              }}
            >
              Cancel Editor
            </button>
          </form>
        </GuildComposeDialog>
      )}
      {!selected && !editor && items?.length === 0 && (
        <SocialEmpty
          icon="map-pin"
          title="No upcoming guild events."
          description="Plan a faire visit with your guild."
        />
      )}
      {!selected &&
        !editor &&
        items?.map((item) => (
          <article key={item.id}>
            <button
              className="toolbarButton toolbarButton--text"
              disabled={blocked}
              onClick={() => void choose(item.id)}
            >
              {item.title}
            </button>
            <p>
              {formatDate(item.startsAt, item.timezone)} · {item.timezone} ·{" "}
              {item.festivalName ?? "Faire unavailable"}
              {item.cancelled ? " · Cancelled" : ""}
            </p>
          </article>
        ))}
      {!selected && !editor && more && (
        <button
          className="toolbarButton toolbarButton--text"
          disabled={blocked}
          onClick={() =>
            void state.work(async (signal) => {
              const last = items?.at(-1);
              if (!last) return;
              const page = validItems(
                await run(
                  "events",
                  { op: "list", guildId, afterId: last.id, afterAt: last.startsAt },
                  signal,
                ),
              );
              if (!signal.aborted) {
                setItems((old) => [
                  ...(old ?? []),
                  ...page.filter((x) => !old?.some((p) => p.id === x.id)),
                ]);
                setMore(page.length === 20);
              }
            })
          }
        >
          More Events
        </button>
      )}
      {detail && !editor && (
        <article>
          <h5>
            {detail.title}
            {detail.cancelled ? " · Cancelled" : ""}
          </h5>
          {detail.festivalId !== null && (
            <p>Faire: {detail.festivalName ?? "Linked faire"}</p>
          )}
          <p>
            {formatDate(detail.startsAt, detail.timezone)} –{" "}
            {formatDate(detail.endsAt, detail.timezone)} ({detail.timezone})
          </p>
          <p>{detail.meetingSpot}</p>
          {detail.meetingPoint && (
            <a
              className="toolbarButton toolbarButton--text"
              href={guildMeetingMapURL(detail.meetingPoint)}
              target="_blank"
              rel="noopener noreferrer"
            >
              View Meeting Point
            </a>
          )}
          {detail.canReport && (
            <GuildReportButton
              guildId={guildId}
              kind="event"
              targetId={detail.id}
              run={report}
            />
          )}
          <p>
            {detail.counts?.going ?? 0} Going · {detail.counts?.maybe ?? 0} Maybe ·{" "}
            {detail.counts?.notGoing ?? 0} Not Going
          </p>
          {!detail.cancelled && Date.parse(detail.endsAt) > Date.now() && (
            <div role="group" aria-label="Your RSVP">
              {detail.shareResponse !== undefined && (
                <label>
                  <input
                    type="checkbox"
                    checked={detail.response ? detail.shareResponse : shareDraft}
                    disabled={blocked}
                    onChange={(event) => {
                      if (detail.response)
                        update("rsvp", {
                          response: detail.response,
                          shareResponse: event.target.checked,
                        });
                      else setShareDraft(event.target.checked);
                    }}
                  />
                  Share my response with Guild members
                </label>
              )}
              {detail.shareResponse !== undefined && (
                <p>Only shared responses show member names. All responses still count.</p>
              )}
              {Object.entries(responseLabels).map(([value, label]) => (
                <button
                  className="toolbarButton toolbarButton--text"
                  key={value}
                  disabled={blocked}
                  aria-pressed={detail.response === value}
                  onClick={() =>
                    update("rsvp", {
                      response: value,
                      ...(detail.shareResponse !== undefined
                        ? {
                            shareResponse: detail.response
                              ? detail.shareResponse
                              : shareDraft,
                          }
                        : {}),
                    })
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {detail.response && (
            <button
              className="toolbarButton toolbarButton--text"
              disabled={blocked}
              onClick={() => update("clear_rsvp")}
            >
              Clear RSVP
            </button>
          )}
          {detail.attendees && (
            <section aria-label="Shared Responses">
              {detail.attendees.length === 0 ? (
                <p>No members have shared a response on this page.</p>
              ) : (
                detail.attendees.map((person) => (
                  <p key={person.id}>
                    {person.username} · {responseLabels[person.response]}
                  </p>
                ))
              )}
              {detail.moreAttendees && (
                <button
                  className="toolbarButton toolbarButton--text"
                  disabled={blocked}
                  onClick={() =>
                    void state.work((signal) =>
                      getDetail(detail.id, signal, detail.attendees?.at(-1)?.id),
                    )
                  }
                >
                  More Responses
                </button>
              )}
              {attendeePageAdvanced && (
                <button
                  className="toolbarButton toolbarButton--text"
                  disabled={blocked}
                  onClick={() =>
                    void state.work((signal) => getDetail(detail.id, signal))
                  }
                >
                  First Responses
                </button>
              )}
            </section>
          )}
          {!detail.cancelled && Date.parse(detail.startsAt) > Date.now() && (
            <section aria-label="Planning">
              <label>
                <input
                  type="checkbox"
                  checked={calendarAlarm}
                  onChange={(event) => setCalendarAlarm(event.target.checked)}
                  disabled={blocked}
                />
                Include a reminder one hour before
              </label>
              <button
                className="toolbarButton toolbarButton--text"
                disabled={blocked}
                onClick={() => downloadGuildEvent(detail, calendarAlarm)}
              >
                Add to Calendar
              </button>
              <p>
                Calendar copies are not automatically updated when the guild changes an
                event.
              </p>
            </section>
          )}
          {detail.canManage &&
            !detail.cancelled &&
            Date.parse(detail.endsAt) > Date.now() && (
              <>
                <button
                  className="toolbarButton toolbarButton--text"
                  disabled={blocked}
                  onClick={edit}
                >
                  Edit Event
                </button>
                <button
                  className="toolbarButton toolbarButton--text"
                  disabled={blocked}
                  onClick={() => setCancelConfirm(true)}
                >
                  Cancel Event
                </button>
              </>
            )}
          {cancelConfirm && (
            <div role="group" aria-label="Confirm event cancellation">
              <p>Cancel this event for everyone?</p>
              <button
                className="toolbarButton toolbarButton--text"
                disabled={blocked}
                onClick={() => update("cancel", { revision: detail.revision })}
              >
                Confirm Cancellation
              </button>
              <button
                className="toolbarButton toolbarButton--text"
                disabled={blocked}
                onClick={() => setCancelConfirm(false)}
              >
                Keep Event
              </button>
            </div>
          )}
        </article>
      )}
    </section>
  );
}
