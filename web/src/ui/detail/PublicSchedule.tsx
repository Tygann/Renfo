import { useState, useSyncExternalStore, useLayoutEffect, useRef } from "react";
import { flushSync } from "react-dom";
import {
  loadPublicScheduleModel,
  type PublicScheduleModel,
  type PublicScheduleFestival,
} from "../../features/schedule-display.js";
import { DetailScheduleValue } from "./DetailSummary";

let revision = 0;
const initial: { model: PublicScheduleModel | null; revision: number } = {
  model: null,
  revision: 0,
};
let current = initial;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
function publish(model: PublicScheduleModel | null, request: number) {
  if (request !== revision) return;
  flushSync(() => {
    current = { model, revision: request };
    for (const listener of listeners) listener();
  });
}
export async function showPublicSchedule(festival: PublicScheduleFestival | null) {
  const request = ++revision;
  publish(null, request);
  if (!festival) return;
  try {
    publish(await loadPublicScheduleModel(festival), request);
  } catch {
    /* Keep failed reads from presenting a false or stale opening schedule. */
  }
}
function Icon({ name, publicIcon = false }: { name: string; publicIcon?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const icon = document.createElement("i");
    icon.dataset.lucide = name;
    icon.setAttribute("aria-hidden", "true");
    if (publicIcon) icon.className = "publicScheduleIcon";
    ref.current?.replaceChildren(icon);
    const sdk = (
      window as Window & {
        lucide?: { createIcons: (options: { attrs: Record<string, string> }) => void };
      }
    ).lucide;
    sdk?.createIcons({ attrs: { "stroke-width": "2.1" } });
  }, [name, publicIcon]);
  return publicIcon ? (
    <span className="panelRowIcon sectionRowIcon" ref={ref} />
  ) : (
    <span
      className="detailInfoKey panelRowIcon sectionRowIcon"
      aria-hidden="true"
      title="Dates"
      ref={ref}
    />
  );
}
export function PublicScheduleCard({ model }: { model: PublicScheduleModel }) {
  return (
    <div className="publicSchedule">
      {model.pastLabel && (
        <div className="publicScheduleContext">
          <span className="panelSectionTitle">{model.pastLabel}</span>
          <span className="publicScheduleContextStatus">Past season</span>
        </div>
      )}
      {model.incomplete && (
        <p className="publicScheduleNote">More opening days may be announced.</p>
      )}
      <ul className="publicScheduleList">
        {model.groups.map((row, index) => (
          <li key={index} className="publicScheduleGroup panelRow sectionRow">
            <Icon name={row.icon} publicIcon />
            <span className="publicScheduleGroupTitle">{row.title}</span>
            {row.dates && <span className="publicScheduleGroupDates">{row.dates}</span>}
            {row.hours && <p className="publicScheduleNote">{row.hours}</p>}
            {row.exception && <p className="publicScheduleException">{row.exception}</p>}
            {row.notes.map((note, i) => (
              <p key={i} className="publicScheduleNote">
                {note}
              </p>
            ))}
            {row.ticket && (
              <a href={row.ticket} target="_blank" rel="noopener noreferrer">
                Tickets
              </a>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
export function PublicSchedule() {
  const state = useSyncExternalStore(
    subscribe,
    () => current,
    () => initial,
  );
  const [openRevision, setOpenRevision] = useState<number | null>(null);
  const available = Boolean(state.model),
    expanded = available && openRevision === state.revision;
  const toggle = () => {
    if (available) setOpenRevision(expanded ? null : state.revision);
  };
  return (
    <>
      <div
        id="detailDateRow"
        className={
          "detailInfoRow panelRow sectionRow" +
          (available ? " panelRow--interactive has-schedule" : "")
        }
        role={available ? "button" : undefined}
        tabIndex={available ? 0 : undefined}
        aria-controls={available ? "detailScheduleCard" : undefined}
        aria-expanded={available ? expanded : undefined}
        onClick={toggle}
        onKeyDown={(e) => {
          if (available && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            toggle();
          }
        }}
      >
        <Icon name="calendar-days" />
        <DetailScheduleValue kind="date" />
        <span className="detailScheduleChevron" aria-hidden="true" />
      </div>
      <div id="detailScheduleCard" className="detailScheduleSection" hidden={!expanded}>
        {state.model && <PublicScheduleCard model={state.model} />}
      </div>
    </>
  );
}
