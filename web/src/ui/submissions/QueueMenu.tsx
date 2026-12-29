import { TouchToolbar } from "../shared/TouchToolbar";
import { StockToolbarGlyph } from "../shared/StockToolbarGlyph";
import {
  GlassMenu,
  GlassMenuTrigger,
  GlassToolbarButton,
  GlassMenuPopup,
  GlassMenuItem,
  GlassMenuSubmenu,
  GlassMenuSubmenuTrigger,
  GlassMenuSubmenuPopup,
  GlassMenuSeparator,
} from "@tygann/glasskit/react";
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import type { FilterKind } from "./StatusFilter";
type State = {
  open: boolean;
  busy: boolean;
  refreshing: boolean;
  canSelect: boolean;
  selectionMode: boolean;
  sourceDisabled: boolean;
  source: string;
  sources: { value: string; label: string }[];
  sort: string;
};
const empty = (): State => ({
  open: false,
  busy: false,
  refreshing: false,
  canSelect: false,
  selectionMode: false,
  sourceDisabled: false,
  source: "all",
  sources: [{ value: "all", label: "All" }],
  sort: "newest",
});
const states: Record<FilterKind, State> = { review: empty(), submissions: empty() };
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export function updateQueueMenu(kind: FilterKind, patch: Partial<State>) {
  const previous = states[kind];
  if (
    Object.entries(patch).every(
      ([key, value]) =>
        JSON.stringify(previous[key as keyof State]) === JSON.stringify(value),
    )
  )
    return;
  states[kind] = { ...previous, ...patch };
  listeners.forEach((listener) => listener());
}
export function focusQueueMenu(kind: FilterKind) {
  document
    .querySelector<HTMLElement>(`[data-renfo-control=${kind}MenuBtn]`)
    ?.focus({ preventScroll: true });
}
export function closeQueueMenu(kind: FilterKind, focus = false) {
  updateQueueMenu(kind, { open: false });
  if (focus) focusQueueMenu(kind);
}
type Action = "refresh" | "search" | "select" | "source" | "sort";
const actions: Record<FilterKind, Partial<Record<Action, (value?: string) => void>>> = {
  review: {},
  submissions: {},
};
export function bindQueueMenuAction(
  kind: FilterKind,
  action: Action,
  handler: (value?: string) => void,
) {
  actions[kind][action] = handler;
}
// Controller adapter for existing standalone non-React fixture harnesses; stock app never binds menu DOM rows.
export function queueMenuAdapter(kind: FilterKind) {
  return {
    update: (patch: Partial<State>) => updateQueueMenu(kind, patch),
    close: (focus = false) => closeQueueMenu(kind, focus),
    focus: () => focusQueueMenu(kind),
    bindSearch: (callback: () => void) => bindQueueMenuAction(kind, "search", callback),
    bindSelect: (callback: () => void) => bindQueueMenuAction(kind, "select", callback),
  };
}
function Icon({ name }: { name: string }) {
  const host = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const icon = document.createElement("i");
    icon.dataset.lucide = name;
    icon.setAttribute("aria-hidden", "true");
    host.current?.replaceChildren(icon);
    (
      window as Window & {
        lucide?: { createIcons: (options: { attrs: Record<string, string> }) => void };
      }
    ).lucide?.createIcons({ attrs: { "stroke-width": "2.1" } });
  }, [name]);
  return <span aria-hidden="true" ref={host} />;
}
const sorts = {
  newest: "Newest Submitted",
  oldest: "Oldest Submitted",
  reviewed: "Recently Reviewed",
} as const;
export function QueueMenu({ kind }: { kind: FilterKind }) {
  const state = useSyncExternalStore(
    subscribe,
    () => states[kind],
    () => states[kind],
  );
  const review = kind === "review";
  const invoke = (action: Action, value?: string) => {
    closeQueueMenu(kind);
    actions[kind][action]?.(value);
  };
  return (
    <TouchToolbar
      className="settingsHeaderActionBtn"
      aria-label={review ? "Review options" : "Submission options"}
    >
      <GlassMenu
        open={state.open}
        onOpenChange={(open) => updateQueueMenu(kind, { open })}
      >
        <GlassMenuTrigger
          render={<GlassToolbarButton />}
          data-renfo-control={kind + "MenuBtn"}
          aria-label={review ? "Review options" : "Submission options"}
          title={review ? "Review options" : "Submission options"}
        >
          <StockToolbarGlyph name="ellipsis" />
        </GlassMenuTrigger>
        <GlassMenuPopup
          container={
            typeof document === "undefined" ? null : document.getElementById("authDialog")
          }
          aria-label={review ? "Review options" : "Submission options"}
          data-renfo-menu={kind + "OptionsMenu"}
          width={review ? 256 : 220}
          side="auto"
          align="end"
        >
          <GlassMenuItem
            id={kind + "RefreshBtn"}
            aria-busy={state.refreshing}
            disabled={state.busy}
            icon={<Icon name="refresh-cw" />}
            onSelect={() => {
              invoke("refresh");
              focusQueueMenu(kind);
            }}
          >
            {state.refreshing ? "Refreshing…" : "Refresh"}
          </GlassMenuItem>
          <GlassMenuItem
            id={kind + "SearchToggle"}
            disabled={state.sourceDisabled}
            icon={<Icon name="search" />}
            closeOnSelect={false}
            onSelect={() => invoke("search")}
          >
            Search Festivals
          </GlassMenuItem>
          {review && (
            <>
              {!state.selectionMode && (
                <GlassMenuItem
                  id="reviewSelectMode"
                  disabled={!state.canSelect}
                  icon={<Icon name="circle-check" />}
                  closeOnSelect={false}
                  onSelect={() => invoke("select")}
                >
                  Select
                </GlassMenuItem>
              )}
              <GlassMenuSeparator />
              <GlassMenuSubmenu>
                <GlassMenuSubmenuTrigger
                  data-renfo-control="reviewSourceMenuRow"
                  icon={<Icon name="list-filter" />}
                  disabled={state.sourceDisabled}
                  detail={
                    state.sources.find((item) => item.value === state.source)?.label ??
                    "All"
                  }
                >
                  Submitted By
                </GlassMenuSubmenuTrigger>
                <GlassMenuSubmenuPopup
                  data-renfo-menu="reviewSourceChoices"
                  aria-label="Submitted By"
                >
                  {state.sources.map((item) => (
                    <GlassMenuItem
                      key={item.value}
                      data-source={item.value}
                      role="menuitemradio"
                      checked={state.source === item.value}
                      disabled={state.sourceDisabled}
                      onSelect={() => invoke("source", item.value)}
                    >
                      {item.label}
                    </GlassMenuItem>
                  ))}
                </GlassMenuSubmenuPopup>
              </GlassMenuSubmenu>
              <GlassMenuSubmenu>
                <GlassMenuSubmenuTrigger
                  data-renfo-control="reviewSortMenuRow"
                  icon={<Icon name="arrow-down-up" />}
                  detail={sorts[state.sort as keyof typeof sorts]}
                  disabled={state.sourceDisabled}
                >
                  Sort By
                </GlassMenuSubmenuTrigger>
                <GlassMenuSubmenuPopup
                  data-renfo-menu="reviewSortChoices"
                  aria-label="Sort By"
                >
                  {Object.entries(sorts).map(([value, label]) => (
                    <GlassMenuItem
                      key={value}
                      data-sort={value}
                      role="menuitemradio"
                      checked={state.sort === value}
                      onSelect={() => invoke("sort", value)}
                    >
                      {label}
                    </GlassMenuItem>
                  ))}
                </GlassMenuSubmenuPopup>
              </GlassMenuSubmenu>
            </>
          )}
        </GlassMenuPopup>
      </GlassMenu>
    </TouchToolbar>
  );
}
