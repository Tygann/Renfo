import { glassControlThemes } from "@tygann/glasskit/theme";
import { useTouchControls } from "../shared/ControlDensity";
import { GlassSegmented, GlassSegmentedItem } from "@tygann/glasskit/react";
import { useSyncExternalStore, type CSSProperties } from "react";

const statuses = ["all", "pending", "approved", "rejected"] as const;
export type Status = (typeof statuses)[number];
export type FilterKind = "submissions" | "review";
type State = { active: Status; counts: Record<Status, number> | null; disabled: boolean };
const states: Record<FilterKind, State> = {
  submissions: { active: "all", counts: null, disabled: false },
  review: { active: "pending", counts: null, disabled: false },
};
const subscribers = new Set<() => void>();
function subscribe(listener: () => void) {
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
  };
}
export function publishStatusFilter(kind: FilterKind, patch: Partial<State>) {
  const previous = states[kind];
  const next = { ...previous, ...patch };
  if (
    previous.active === next.active &&
    previous.disabled === next.disabled &&
    statuses.every((s) => previous.counts?.[s] === next.counts?.[s])
  )
    return;
  states[kind] = next;
  subscribers.forEach((listener) => listener());
}
export function readStatusFilter(kind: FilterKind) {
  return states[kind];
}
const choose: Record<FilterKind, (value: Status) => void> = {
  submissions: () => {},
  review: () => {},
};
export function bindStatusFilter(kind: FilterKind, handler: (value: Status) => void) {
  choose[kind] = handler;
}
export function StatusFilter({ kind }: { kind: FilterKind }) {
  const touch = useTouchControls();
  const current = useSyncExternalStore(
    subscribe,
    () => states[kind],
    () => states[kind],
  );
  return (
    <GlassSegmented
      id={kind + "FilterTabs"}
      kind="tabs"
      labelsInGlass={false}
      style={
        {
          ...(touch
            ? glassControlThemes.touchSegmented
            : glassControlThemes.desktopSegmented),
          "--lg-segment-selected-color": "currentColor",
        } as CSSProperties & Record<`--lg-${string}`, string>
      }
      aria-label={
        kind === "review" ? "Review submission filter" : "Submission status filter"
      }
      value={current.active}
      disabled={current.disabled}
      onValueChange={(value) => {
        if (statuses.includes(value as Status) && !current.disabled)
          choose[kind](value as Status);
      }}
    >
      {statuses.map((status) => {
        const label = status[0].toUpperCase() + status.slice(1);
        const count = current.counts?.[status];
        return (
          <GlassSegmentedItem
            key={status}
            id={kind + "Filter" + label + "Btn"}
            value={status}
            aria-label={count === undefined ? label : `${label} (${count})`}
          >
            {label}
            {count !== undefined ? ` (${count})` : ""}
          </GlassSegmentedItem>
        );
      })}
    </GlassSegmented>
  );
}
