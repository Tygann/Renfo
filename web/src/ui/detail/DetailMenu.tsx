import { TouchToolbar } from "../shared/TouchToolbar";
import { StockMenuGlyph, StockMenuTriggerGlyph } from "../shared/StockToolbarGlyph";
import {
  GlassMenu,
  GlassMenuTrigger,
  GlassToolbarButton,
  GlassMenuPopup,
  GlassMenuItem,
} from "@tygann/glasskit/react";
import { useSyncExternalStore } from "react";
type State = {
  open: boolean;
  editBusy: boolean;
  editLabel: string;
  checkInVisible: boolean;
  checkInBusy: boolean;
  checkInLabel: string;
  badgeVisible: boolean;
  shareUrl: string | null;
  mapsUrl: string | null;
};
let state: State = {
  open: false,
  editBusy: false,
  editLabel: "Edit Festival",
  checkInVisible: false,
  checkInBusy: false,
  checkInLabel: "Check in to festival",
  badgeVisible: false,
  shareUrl: null,
  mapsUrl: null,
};
const listeners = new Set<() => void>();
let openChanged: (open: boolean) => void = () => {};
const actions: Record<"share" | "maps" | "checkIn" | "badge" | "edit", () => void> = {
  share: () => {},
  maps: () => {},
  checkIn: () => {},
  badge: () => {},
  edit: () => {},
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export function readDetailMenu() {
  return state;
}
export function updateDetailMenu(patch: Partial<State>) {
  if (Object.entries(patch).every(([key, value]) => state[key as keyof State] === value))
    return;
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}
export function bindDetailMenuOpen(handler: (open: boolean) => void) {
  openChanged = handler;
}
export function setDetailMenuOpen(open: boolean) {
  if (open === state.open) return;
  if (open && state.editBusy) return;
  updateDetailMenu({ open });
  openChanged(open);
}
export function bindDetailMenuAction(key: keyof typeof actions, handler: () => void) {
  actions[key] = handler;
}

export function DetailMenu() {
  const current = useSyncExternalStore(subscribe, readDetailMenu, readDetailMenu);
  return (
    <TouchToolbar menuTrigger aria-label="Festival actions">
      <GlassMenu open={current.open} onOpenChange={setDetailMenuOpen}>
        <GlassMenuTrigger
          render={<GlassToolbarButton />}
          data-renfo-control="detailMoreBtn"
          aria-label="Open festival actions"
          title="Festival actions"
          disabled={current.editBusy}
        >
          <StockMenuTriggerGlyph name="ellipsis" />
        </GlassMenuTrigger>
        <GlassMenuPopup
          data-renfo-menu="detailOptionsMenu"
          aria-label="Festival actions"
          side="auto"
          align="end"
        >
          {current.checkInVisible && (
            <GlassMenuItem
              id="detailOptionsCheckInBtn"
              aria-label={current.checkInLabel}
              disabled={current.checkInBusy}
              icon={<StockMenuGlyph name="map-pin-check" />}
              onSelect={() => actions.checkIn()}
            >
              {current.checkInBusy ? "Checking In" : "Check In"}
            </GlassMenuItem>
          )}
          <GlassMenuItem
            id="detailShareBtn"
            aria-label="Share festival"
            disabled={!current.shareUrl}
            icon={<StockMenuGlyph name="share-2" />}
            onSelect={() => actions.share()}
          >
            Share
          </GlassMenuItem>
          {current.mapsUrl && (
            <GlassMenuItem
              id="detailAppleOpenBtn"
              aria-label="Open in Apple Maps"
              icon={<StockMenuGlyph name="map-pinned" />}
              onSelect={() => actions.maps()}
            >
              Open in Apple Maps
            </GlassMenuItem>
          )}
          {current.badgeVisible && (
            <GlassMenuItem
              id="detailOptionsBadgeBtn"
              icon={<StockMenuGlyph name="award" />}
              onSelect={() => actions.badge()}
            >
              View Festival Badge
            </GlassMenuItem>
          )}
          <GlassMenuItem
            id="detailOptionsEditBtn"
            aria-label="Edit festival"
            disabled={current.editBusy}
            icon={<StockMenuGlyph name="square-pen" />}
            onSelect={() => actions.edit()}
          >
            {current.editLabel}
          </GlassMenuItem>
        </GlassMenuPopup>
      </GlassMenu>
    </TouchToolbar>
  );
}
