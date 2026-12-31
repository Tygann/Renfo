import { TouchToolbar } from "../shared/TouchToolbar";
import { StockMenuGlyph, StockMenuTriggerGlyph } from "../shared/StockToolbarGlyph";
import {
  GlassMenu,
  GlassMenuTrigger,
  GlassToolbarButton,
  GlassMenuPopup,
  GlassMenuSubmenu,
  GlassMenuSubmenuTrigger,
  GlassMenuSubmenuPopup,
  GlassMenuItem,
  GlassMenuSeparator,
} from "@tygann/glasskit/react";
import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
type Group = "none" | "state" | "status" | "favorite";
type Sort = "name" | "startDate" | "distance";
type State = {
  group: Group;
  sort: Sort;
  hideDiscontinued: boolean;
  showStatus: boolean;
};
const defaults: State = {
  group: "none",
  sort: "name",
  hideDiscontinued: false,
  showStatus: false,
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
export const setCatalogOptions = (patch: Partial<State>) => update(patch);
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

const groups: Record<Group, string> = {
  none: "None",
  state: "State",
  status: "Status",
  favorite: "Favorite",
};
const sorts: Record<Sort, string> = {
  name: "Name",
  startDate: "Start Date",
  distance: "Distance",
};
let opened = false;
let folded = false;
let onMenuChange: (open: boolean) => void = () => {};
const openListeners = new Set<() => void>();
const foldListeners = new Set<() => void>();
const subscribeOpen = (listener: () => void) => {
  openListeners.add(listener);
  return () => {
    openListeners.delete(listener);
  };
};
const subscribeFold = (listener: () => void) => {
  foldListeners.add(listener);
  return () => {
    foldListeners.delete(listener);
  };
};
export function bindCatalogMenu(handler: (open: boolean) => void) {
  onMenuChange = handler;
}
export function setCatalogMenuOpen(next: boolean) {
  if (opened === next) return;
  opened = next;
  openListeners.forEach((listener) => listener());
  onMenuChange(next);
}
export function catalogMenuOpen() {
  return opened;
}
export function setCatalogFolded(next: boolean) {
  if (folded === next) return;
  folded = next;
  foldListeners.forEach((listener) => listener());
}
export function useCatalogFolded() {
  return useSyncExternalStore(
    subscribeFold,
    () => folded,
    () => false,
  );
}
export function CatalogMenu({ disabled }: { disabled: boolean }) {
  const current = useSyncExternalStore(
    subscribe,
    () => state,
    () => defaults,
  );
  const open = useSyncExternalStore(
    subscribeOpen,
    () => opened,
    () => false,
  );
  return (
    <TouchToolbar aria-label="Catalog options">
      <GlassMenu open={open} onOpenChange={setCatalogMenuOpen}>
        <GlassMenuTrigger
          render={<GlassToolbarButton />}
          data-renfo-control="optionsBtn"
          aria-label="Display grouping and sorting options"
          title="Options"
          disabled={disabled}
        >
          <StockMenuTriggerGlyph name="ellipsis" />
        </GlassMenuTrigger>
        <GlassMenuPopup
          data-renfo-menu="optionsMenu"
          side="auto"
          align="end"
          aria-label="Display grouping and sorting options"
        >
          <GlassMenuSubmenu>
            <GlassMenuSubmenuTrigger
              data-renfo-control="groupMenuRow"
              aria-label="Group by setting"
              icon={<StockMenuGlyph name="layout-list" />}
              detail={groups[current.group]}
            >
              Group By
            </GlassMenuSubmenuTrigger>
            <GlassMenuSubmenuPopup
              data-renfo-menu="groupChoices"
              aria-label="Group By"
              width={220}
            >
              {Object.entries(groups).map(([value, label]) => (
                <GlassMenuItem
                  key={value}
                  data-select="group"
                  data-value={value}
                  role="menuitemradio"
                  checked={current.group === value}
                  onSelect={() => actions.group(value as Group)}
                >
                  {label}
                </GlassMenuItem>
              ))}
            </GlassMenuSubmenuPopup>
          </GlassMenuSubmenu>
          <GlassMenuSubmenu>
            <GlassMenuSubmenuTrigger
              data-renfo-control="sortMenuRow"
              aria-label="Sort by setting"
              icon={<StockMenuGlyph name="arrow-up-down" />}
              detail={sorts[current.sort]}
            >
              Sort By
            </GlassMenuSubmenuTrigger>
            <GlassMenuSubmenuPopup
              data-renfo-menu="sortChoices"
              aria-label="Sort By"
              width={220}
            >
              {Object.entries(sorts).map(([value, label]) => (
                <GlassMenuItem
                  key={value}
                  data-select="sort"
                  data-value={value}
                  role="menuitemradio"
                  checked={current.sort === value}
                  onSelect={() => actions.sort(value as Sort)}
                >
                  {label}
                </GlassMenuItem>
              ))}
            </GlassMenuSubmenuPopup>
          </GlassMenuSubmenu>
          <GlassMenuSeparator />
          <GlassMenuItem
            id="daysUntilToggleRow"
            aria-label="Toggle status badges"
            icon={<StockMenuGlyph name="badge-info" />}
            onSelect={() => actions.toggleStatus()}
          >
            {current.showStatus ? "Hide Status Badges" : "Show Status Badges"}
          </GlassMenuItem>
          <GlassMenuItem
            id="discontinuedToggleRow"
            aria-label="Toggle discontinued festivals"
            icon={<StockMenuGlyph name="circle-off" />}
            onSelect={() => actions.toggleDiscontinued()}
          >
            {current.hideDiscontinued ? "Show Discontinued" : "Hide Discontinued"}
          </GlassMenuItem>
        </GlassMenuPopup>
      </GlassMenu>
    </TouchToolbar>
  );
}
