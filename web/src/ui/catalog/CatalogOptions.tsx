import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
type Group = "none" | "state" | "status";
type Sort = "name" | "startDate" | "distance";
type Choice = "group" | "sort";
type State = {
  group: Group;
  sort: Sort;
  hideDiscontinued: boolean;
  showStatus: boolean;
  expanded: Choice | null;
};
const defaults: State = {
  group: "none",
  sort: "name",
  hideDiscontinued: false,
  showStatus: false,
  expanded: null,
};
let state = defaults;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
function update(patch: Partial<State>) {
  if (Object.entries(patch).every(([key, value]) => state[key as keyof State] === value))
    return;
  flushSync(() => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  });
}
export const setCatalogOptions = (patch: Partial<Omit<State, "expanded">>) =>
  update(patch);
export function dismissCatalogChoices() {
  update({ expanded: null });
}
function toggle(type: Choice) {
  update({ expanded: state.expanded === type ? null : type });
}
type Actions = {
  group: (value: Group) => void;
  sort: (value: Sort) => void;
  toggleStatus: () => void;
  toggleDiscontinued: () => void;
};
const noop = () => {};
let actions: Actions = {
  group: noop,
  sort: noop,
  toggleStatus: noop,
  toggleDiscontinued: noop,
};
export function bindCatalogOptions(next: Actions) {
  actions = next;
}
function Icon({ name, className, id }: { name: string; className: string; id?: string }) {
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
  return <span className={className} id={id} aria-hidden="true" ref={host} />;
}
const groups: Record<Group, string> = { none: "None", state: "State", status: "Status" };
const sorts: Record<Sort, string> = {
  name: "Name",
  startDate: "Start Date",
  distance: "Distance",
};
export function CatalogOptions() {
  const current = useSyncExternalStore(
    subscribe,
    () => state,
    () => defaults,
  );
  return (
    <>
      <button
        id="groupMenuRow"
        className={"optionsRow" + (current.expanded === "group" ? " is-open" : "")}
        type="button"
        aria-label="Group by setting"
        aria-expanded={current.expanded === "group"}
        onClick={() => toggle("group")}
      >
        <Icon className="optionsIcon" name="layout-list" />
        <span className="optionsText">
          <p className="optionsTitle">Group By</p>
          <p id="groupSummary" className="optionsValue">
            {groups[current.group]}
          </p>
        </span>
        <Icon className="optionsChevron" name="chevron-right" />
      </button>
      <div
        id="groupChoices"
        className="optionsChoices"
        hidden={current.expanded !== "group"}
      >
        {Object.entries(groups).map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={"optionChoice" + (current.group === value ? " is-active" : "")}
            data-select="group"
            data-value={value}
            onClick={() => actions.group(value as Group)}
          >
            {label}
          </button>
        ))}
      </div>
      <button
        id="sortMenuRow"
        className={"optionsRow" + (current.expanded === "sort" ? " is-open" : "")}
        type="button"
        aria-label="Sort by setting"
        aria-expanded={current.expanded === "sort"}
        onClick={() => toggle("sort")}
      >
        <Icon className="optionsIcon" name="arrow-up-down" />
        <span className="optionsText">
          <p className="optionsTitle">Sort By</p>
          <p id="sortSummary" className="optionsValue">
            {sorts[current.sort]}
          </p>
        </span>
        <Icon className="optionsChevron" name="chevron-right" />
      </button>
      <div
        id="sortChoices"
        className="optionsChoices"
        hidden={current.expanded !== "sort"}
      >
        {Object.entries(sorts).map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={"optionChoice" + (current.sort === value ? " is-active" : "")}
            data-select="sort"
            data-value={value}
            onClick={() => actions.sort(value as Sort)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="optionsChoices">
        <button
          id="daysUntilToggleRow"
          className="optionsRow"
          type="button"
          aria-label="Toggle status badges"
          onClick={() => actions.toggleStatus()}
        >
          <Icon name="badge-info" className="optionsIcon" id="daysUntilToggleIcon" />
          <span className="optionsText">
            <p id="daysUntilToggleTitle" className="optionsTitle">
              {current.showStatus ? "Hide Status Badges" : "Show Status Badges"}
            </p>
          </span>
        </button>
        <button
          id="discontinuedToggleRow"
          className="optionsRow"
          type="button"
          aria-label="Toggle discontinued festivals"
          onClick={() => actions.toggleDiscontinued()}
        >
          <Icon name="circle-off" className="optionsIcon" id="discontinuedToggleIcon" />
          <span className="optionsText">
            <p id="discontinuedToggleTitle" className="optionsTitle">
              {current.hideDiscontinued ? "Show Discontinued" : "Hide Discontinued"}
            </p>
          </span>
        </button>
      </div>
    </>
  );
}
