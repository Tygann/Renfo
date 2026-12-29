import { TouchToolbar } from "../shared/TouchToolbar";
import { StockMenuGlyph, StockMenuTriggerGlyph } from "../shared/StockToolbarGlyph";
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
import { glassMenuProfiles } from "@tygann/glasskit/theme";
import { useSyncExternalStore, type CSSProperties } from "react";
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
  // Review includes radio submenus and retains its native stack width/check lane.
  const actionProfile = review ? undefined : glassMenuProfiles.actions;
  const refreshText = state.refreshing ? "Refreshing…" : "Refresh";
  const invoke = (action: Action, value?: string) => {
    closeQueueMenu(kind);
    actions[kind][action]?.(value);
  };
  return (
    <TouchToolbar
      menuTrigger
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
          <StockMenuTriggerGlyph name="ellipsis" />
        </GlassMenuTrigger>
        <GlassMenuPopup
          container={
            typeof document === "undefined" ? null : document.getElementById("authDialog")
          }
          aria-label={review ? "Review options" : "Submission options"}
          data-renfo-menu={kind + "OptionsMenu"}
          width={review ? 256 : undefined}
          style={actionProfile?.popup as CSSProperties | undefined}
          side="auto"
          align="end"
        >
          <GlassMenuItem
            id={kind + "RefreshBtn"}
            style={actionProfile?.row}
            label={actionProfile ? refreshText : undefined}
            aria-busy={state.refreshing}
            disabled={state.busy}
            icon={<StockMenuGlyph name="refresh-cw" />}
            onSelect={() => {
              invoke("refresh");
              focusQueueMenu(kind);
            }}
          >
            {actionProfile ? (
              <span style={actionProfile.label}>{refreshText}</span>
            ) : (
              refreshText
            )}
          </GlassMenuItem>
          <GlassMenuItem
            id={kind + "SearchToggle"}
            style={actionProfile?.row}
            label={actionProfile ? "Search Festivals" : undefined}
            disabled={state.sourceDisabled}
            icon={<StockMenuGlyph name="search" />}
            closeOnSelect={false}
            onSelect={() => invoke("search")}
          >
            {actionProfile ? (
              <span style={actionProfile.label}>Search Festivals</span>
            ) : (
              "Search Festivals"
            )}
          </GlassMenuItem>
          {review && (
            <>
              {!state.selectionMode && (
                <GlassMenuItem
                  id="reviewSelectMode"
                  disabled={!state.canSelect}
                  icon={<StockMenuGlyph name="circle-check" />}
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
                  icon={<StockMenuGlyph name="list-filter" />}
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
                  icon={<StockMenuGlyph name="arrow-down-up" />}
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
