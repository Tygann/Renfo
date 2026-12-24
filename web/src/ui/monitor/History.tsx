import {
  Fragment,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
export interface MonitorRun {
  key: string;
  kind: "audit" | "check-history" | "discovery" | "routine";
  id?: string;
  time?: string;
  title: string;
  icon?: string;
  meta?: { text: string; className?: string }[];
  checkId?: string;
  discoveryId?: string;
  checkOffset?: number;
  hasSummary?: boolean;
  open?: (row: HTMLElement) => void;
}
interface HistoryState {
  runs: MonitorRun[];
  activeTime: string;
  expanded: boolean;
}
const initial: HistoryState = { runs: [], activeTime: "", expanded: false };
let state = initial;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
function publish(next: HistoryState) {
  flushSync(() => {
    state = next;
    for (const listener of listeners) listener();
  });
}
export function upsertMonitorRun(run: MonitorRun) {
  publish({
    ...state,
    runs: [...state.runs.filter((item) => item.key !== run.key), run],
  });
}
export function getMonitorRun(key: string) {
  return state.runs.find((run) => run.key === key);
}
export function patchMonitorRun(key: string, patch: Partial<MonitorRun>) {
  const run = getMonitorRun(key);
  if (!run) return;
  publish({
    ...state,
    runs: state.runs.map((item) => (item.key === key ? { ...item, ...patch } : item)),
  });
}
export function removeMonitorRun(key: string) {
  publish({ ...state, runs: state.runs.filter((run) => run.key !== key) });
}
export function clearMonitorRuns(kind: MonitorRun["kind"]) {
  publish({ ...state, runs: state.runs.filter((run) => run.kind !== kind) });
}
export function resetMonitorHistory() {
  publish(initial);
}
export function setMonitorActiveTime(activeTime: string) {
  if (state.activeTime !== activeTime) publish({ ...state, activeTime });
}
export function organizeMonitorRuns(runs: MonitorRun[], activeTime: string) {
  const routine = runs.find((run) => run.kind === "routine");
  const sorted = [
    { key: "active", time: activeTime, run: null },
    ...runs.map((run) => ({ key: run.key, time: run.time, run })),
  ].sort((a, b) => (Date.parse(b.time ?? "") || 0) - (Date.parse(a.time ?? "") || 0));
  let count = 0;
  return sorted.map((item) => {
    const run = item.run;
    const linked = Boolean(
      run?.id &&
      ((run.kind === "check-history" && routine?.checkId === run.id) ||
        (run.kind === "discovery" && routine?.discoveryId === run.id)),
    );
    const older = Boolean(run && !linked && (!run.time || ++count > 3));
    return { ...item, linked, older };
  });
}
function Icon({ name, className }: { name: string; className: string }) {
  const host = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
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
  return <span className={className} aria-hidden="true" ref={host} />;
}
function Chevron() {
  return (
    <span className="panelRowTrailing sectionRowTrailing" aria-hidden="true">
      <Icon name="chevron-right" className="sectionDisclosureIndicator" />
    </span>
  );
}
function Row({
  run,
  linked,
  older,
}: {
  run: MonitorRun;
  linked: boolean;
  older: boolean;
}) {
  const Tag = run.open ? "button" : "div";
  return (
    <Tag
      className={
        "panelRow sectionRow sectionRowMultiline" +
        (run.open ? " panelRow--interactive" : "")
      }
      type={run.open ? "button" : undefined}
      data-run-kind={run.kind}
      data-run-id={run.id}
      data-run-time={run.time}
      data-check-id={run.checkId}
      data-discovery-id={run.discoveryId}
      data-check-offset={run.checkOffset}
      data-has-summary={run.hasSummary ? "true" : undefined}
      data-routine-child={linked ? "" : undefined}
      data-older-run={older ? "" : undefined}
      hidden={linked}
      onClick={run.open ? (event) => run.open?.(event.currentTarget) : undefined}
    >
      {run.icon && <Icon name={run.icon} className="panelRowIcon sectionRowIcon" />}
      <span className="panelRowCopy sectionRowBody">
        <span className="sectionRowTitle">{run.title}</span>
        {run.meta?.map((meta, index) => (
          <span
            key={index}
            className={"sectionRowMeta" + (meta.className ? " " + meta.className : "")}
          >
            {meta.text}
          </span>
        ))}
      </span>
      {run.open && run.checkOffset === undefined && <Chevron />}
    </Tag>
  );
}
export function MonitorHistory({ children }: { children: ReactNode }) {
  const value = useSyncExternalStore(
    subscribe,
    () => state,
    () => initial,
  );
  const rows = organizeMonitorRuns(value.runs, value.activeTime);
  return (
    <>
      <div
        id="reviewMonitorRunList"
        className="panelSurface settingsGroup sectionList"
        data-show-history={value.expanded ? "" : undefined}
      >
        {rows.map((item) =>
          item.run ? (
            <Row key={item.key} run={item.run} linked={item.linked} older={item.older} />
          ) : (
            <Fragment key="active">{children}</Fragment>
          ),
        )}
      </div>
      <button
        id="reviewMonitorHistoryToggle"
        type="button"
        className="panelRow panelRow--interactive sectionRow"
        aria-expanded={value.expanded}
        aria-controls="reviewMonitorRunList"
        hidden={!rows.some((row) => row.older)}
        onClick={() => publish({ ...state, expanded: !state.expanded })}
      >
        <span className="panelRowCopy sectionRowBody">
          <span className="sectionRowTitle">
            {value.expanded ? "Hide Run History" : "View Run History"}
          </span>
        </span>
        <Chevron />
      </button>
    </>
  );
}
