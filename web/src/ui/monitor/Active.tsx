import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
interface Retry {
  waiting: boolean;
  progress: string;
  detail: string;
  disabled: boolean;
}
interface Leads {
  label: string;
  meta: string;
  items: { name: string; location: string; href: string | null }[];
}
interface Status {
  title: string;
  kind: string;
  icon: string;
  statusHidden: boolean;
  progress: string;
  progressHidden: boolean;
  retry: Retry | null;
  leads: Leads | null;
  leadOpen: boolean;
  diagnostics: string;
  proposals: string[];
}
const initial: Status = {
  title: "",
  kind: "Existing Festival Check",
  icon: "",
  statusHidden: false,
  progress: "",
  progressHidden: true,
  retry: null,
  leads: null,
  leadOpen: false,
  diagnostics: "",
  proposals: [],
};
let state = initial;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export function updateMonitorActive(patch: Partial<Status>) {
  flushSync(() => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  });
}
export function resetMonitorActive() {
  updateMonitorActive(initial);
}
let actions: { resume: () => void; openProposal: (id: string) => void } = {
  resume: () => {},
  openProposal: () => {},
};
export function bindMonitorActiveActions(next: typeof actions) {
  actions = next;
}
function Icon({ name, className, id }: { name: string; className: string; id?: string }) {
  const host = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!name) {
      host.current?.replaceChildren();
      return;
    }
    const icon = document.createElement("i");
    icon.dataset.lucide = name;
    host.current?.replaceChildren(icon);
    const sdk = (
      window as Window & {
        lucide?: { createIcons: (options: { attrs: Record<string, string> }) => void };
      }
    ).lucide;
    sdk?.createIcons({ attrs: { "stroke-width": "2.1" } });
  }, [name]);
  return (
    <span
      id={id}
      className={className}
      aria-hidden="true"
      data-icon={id ? name : undefined}
      ref={host}
    />
  );
}
export function MonitorActiveBody() {
  const current = useSyncExternalStore(
    subscribe,
    () => state,
    () => initial,
  );
  const { retry, leads } = current;
  return (
    <div className="sectionList reviewMonitorBody">
      <div
        id="reviewMonitorRetry"
        className="panelRow sectionRow sectionRowMultiline"
        hidden={!retry}
      >
        <Icon name="clock-3" className="panelRowIcon sectionRowIcon" />
        <span className="panelRowCopy sectionRowBody" aria-live="polite">
          <span className="sectionRowTitle">Update Check Paused</span>
          <span className="sectionRowMeta">{retry?.progress}</span>
          <span
            id="reviewMonitorRetryDetail"
            className="sectionRowMeta"
            hidden={!retry?.detail}
          >
            {retry?.detail}
          </span>
        </span>
        <button
          id="reviewMonitorResume"
          type="button"
          className="toolbarButton toolbarButton--compact toolbarButton--primary"
          hidden={!retry || retry.waiting}
          disabled={retry?.disabled}
          onClick={() => actions.resume()}
        >
          Resume
        </button>
      </div>
      <div
        id="reviewMonitorStatusRow"
        className="panelRow sectionRow sectionRowMultiline"
        hidden={current.statusHidden}
      >
        <Icon
          id="reviewMonitorStatusIcon"
          name={current.icon}
          className="panelRowIcon sectionRowIcon"
        />
        <span className="panelRowCopy sectionRowBody" role="status">
          <span id="reviewMonitorRunKind" className="sectionRowTitle">
            {current.kind}
          </span>
          <span id="reviewMonitorResult" className="sectionRowMeta">
            {current.title}
          </span>
          <span
            id="reviewMonitorProgress"
            className="sectionRowMeta"
            hidden={current.progressHidden}
          >
            {current.progress}
          </span>
        </span>
      </div>
      <details
        id="reviewMonitorLeads"
        hidden={!leads}
        open={current.leadOpen}
        onToggle={(event) => {
          if (event.currentTarget.open !== current.leadOpen)
            updateMonitorActive({ leadOpen: event.currentTarget.open });
        }}
      >
        <summary className="panelRow panelRow--interactive sectionRow sectionRowMultiline">
          <Icon className="panelRowIcon sectionRowIcon" name="compass" />
          <span className="panelRowCopy sectionRowBody">
            <span className="sectionRowTitle">Festival Discovery</span>
            <span
              id="reviewMonitorLeadLabel"
              className="sectionRowMeta"
              aria-live="polite"
            >
              {leads?.label}
            </span>
            <span
              id="reviewMonitorLeadMeta"
              className="sectionRowMeta"
              hidden={!leads?.meta}
            >
              {leads?.meta}
            </span>
          </span>
          <span className="panelRowTrailing sectionRowTrailing" aria-hidden="true">
            <Icon name="chevron-right" className="sectionDisclosureIndicator" />
          </span>
        </summary>
        <ul id="reviewMonitorLeadList" className="sectionList">
          {leads?.items.map((lead, index) => (
            <li key={index}>
              <a
                href={lead.href ?? undefined}
                target={lead.href ? "_blank" : undefined}
                rel={lead.href ? "noopener noreferrer" : undefined}
                aria-disabled={!lead.href ? "true" : undefined}
                className="panelRow panelRow--interactive sectionRow sectionRowMultiline"
              >
                <span className="panelRowCopy sectionRowBody">
                  <span className="sectionRowTitle">{lead.name}</span>
                  <small className="sectionRowMeta">{lead.location}</small>
                </span>
                <Icon
                  name="external-link"
                  className="panelRowTrailing sectionRowTrailing"
                />
              </a>
            </li>
          ))}
        </ul>
      </details>
      <p
        id="reviewMonitorDiagnostics"
        className="sectionRowMeta"
        hidden={!current.diagnostics}
      >
        {current.diagnostics}
      </p>
      <div id="reviewMonitorProposal" hidden={!current.proposals.length}>
        {current.proposals.map((id, index) => (
          <button
            key={id}
            type="button"
            className="reviewMonitorLink"
            onClick={() => actions.openProposal(id)}
          >
            {current.proposals.length === 1
              ? "View proposal"
              : `View proposal ${index + 1}`}
          </button>
        ))}
      </div>
    </div>
  );
}
