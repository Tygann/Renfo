import { TouchToolbar } from "../shared/TouchToolbar";
import { StockMenuGlyph, StockMenuTriggerGlyph } from "../shared/StockToolbarGlyph";
import {
  GlassMenu,
  GlassMenuTrigger,
  GlassToolbarButton,
  GlassMenuPopup,
  GlassMenuItem,
} from "@tygann/glasskit/react";
import { glassMenuProfiles } from "@tygann/glasskit/theme";
import { useSyncExternalStore, type CSSProperties } from "react";
const actionProfile = glassMenuProfiles.actions;
type State = {
  open: boolean;
  editBusy: boolean;
  editLabel: string;
  checkInVisible: boolean;
  checkInBusy: boolean;
  checkInLabel: string;
  badgeVisible: boolean;
  favoriteAvailable: boolean;
  favorite: boolean;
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
  favoriteAvailable: false,
  favorite: false,
  shareUrl: null,
  mapsUrl: null,
};
const listeners = new Set<() => void>();
let openChanged: (open: boolean) => void = () => {};
const actions: Record<
  "share" | "maps" | "checkIn" | "badge" | "edit" | "favorite" | "card",
  () => void
> = {
  share: () => {},
  maps: () => {},
  checkIn: () => {},
  badge: () => {},
  edit: () => {},
  favorite: () => {},
  card: () => {},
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
  const checkInText = current.checkInBusy ? "Checking In" : "Check In";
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
          style={actionProfile.popup as CSSProperties}
          data-renfo-menu="detailOptionsMenu"
          aria-label="Festival actions"
          side="auto"
          align="end"
        >
          {current.checkInVisible && (
            <GlassMenuItem
              id="detailOptionsCheckInBtn"
              style={actionProfile.row}
              label={checkInText}
              aria-label={current.checkInLabel}
              disabled={current.checkInBusy}
              icon={<StockMenuGlyph name="map-pin-check" />}
              onSelect={() => actions.checkIn()}
            >
              <span style={actionProfile.label}>{checkInText}</span>
            </GlassMenuItem>
          )}
          <GlassMenuItem
            id="detailShareBtn"
            style={actionProfile.row}
            label="Share"
            aria-label="Share festival"
            disabled={!current.shareUrl}
            icon={<StockMenuGlyph name="share-2" />}
            onSelect={() => actions.share()}
          >
            <span style={actionProfile.label}>Share</span>
          </GlassMenuItem>
          {current.favoriteAvailable && (
            <GlassMenuItem
              style={actionProfile.row}
              label={current.favorite ? "Unfavorite" : "Favorite"}
              aria-label={current.favorite ? "Unfavorite festival" : "Favorite festival"}
              icon={
                <StockMenuGlyph
                  name="star"
                  weight={current.favorite ? "fill" : "regular"}
                />
              }
              onSelect={() => actions.favorite()}
            >
              <span style={actionProfile.label}>
                {current.favorite ? "Unfavorite" : "Favorite"}
              </span>
            </GlassMenuItem>
          )}
          {current.mapsUrl && (
            <GlassMenuItem
              id="detailAppleOpenBtn"
              style={actionProfile.row}
              label="Open in Apple Maps"
              aria-label="Open in Apple Maps"
              icon={<StockMenuGlyph name="map-pinned" />}
              onSelect={() => actions.maps()}
            >
              <span style={actionProfile.label}>Open in Apple Maps</span>
            </GlassMenuItem>
          )}
          {current.favoriteAvailable && (
            <GlassMenuItem
              id="detailFestivalCardBtn"
              style={actionProfile.row}
              label="Festival Card"
              icon={<StockMenuGlyph name="festival-card" />}
              onSelect={() => actions.card()}
            >
              <span style={actionProfile.label}>Festival Card</span>
            </GlassMenuItem>
          )}
          {current.badgeVisible && (
            <GlassMenuItem
              id="detailOptionsBadgeBtn"
              style={actionProfile.row}
              label="View Festival Badge"
              icon={<StockMenuGlyph name="award" />}
              onSelect={() => actions.badge()}
            >
              <span style={actionProfile.label}>View Festival Badge</span>
            </GlassMenuItem>
          )}
          <GlassMenuItem
            id="detailOptionsEditBtn"
            style={actionProfile.row}
            label={current.editLabel}
            aria-label="Edit festival"
            disabled={current.editBusy}
            icon={<StockMenuGlyph name="square-pen" />}
            onSelect={() => actions.edit()}
          >
            <span style={actionProfile.label}>{current.editLabel}</span>
          </GlassMenuItem>
        </GlassMenuPopup>
      </GlassMenu>
    </TouchToolbar>
  );
}
