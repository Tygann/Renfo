import { TouchToolbar } from "../shared/TouchToolbar";
import { StockToolbarGlyph } from "../shared/StockToolbarGlyph";
import {
  GlassMenu,
  GlassMenuTrigger,
  GlassToolbarButton,
  GlassMenuPopup,
  GlassMenuItem,
} from "@tygann/glasskit/react";
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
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
function Icon({ name }: { name: string }) {
  const host = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = document.createElement("i");
    el.dataset.lucide = name;
    el.setAttribute("aria-hidden", "true");
    host.current?.replaceChildren(el);
    (
      window as Window & {
        lucide?: { createIcons: (options: { attrs: Record<string, string> }) => void };
      }
    ).lucide?.createIcons({ attrs: { "stroke-width": "2.1" } });
  }, [name]);
  return <span aria-hidden="true" ref={host} />;
}
export function DetailMenu() {
  const current = useSyncExternalStore(subscribe, readDetailMenu, readDetailMenu);
  return (
    <TouchToolbar aria-label="Festival actions">
      <GlassMenu open={current.open} onOpenChange={setDetailMenuOpen}>
        <GlassMenuTrigger
          render={<GlassToolbarButton />}
          data-renfo-control="detailMoreBtn"
          aria-label="Open festival actions"
          title="Festival actions"
          disabled={current.editBusy}
        >
          <StockToolbarGlyph name="ellipsis" />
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
              icon={<Icon name="map-pin-check" />}
              onSelect={() => actions.checkIn()}
            >
              {current.checkInBusy ? "Checking In" : "Check In"}
            </GlassMenuItem>
          )}
          <GlassMenuItem
            id="detailShareBtn"
            aria-label="Share festival"
            disabled={!current.shareUrl}
            icon={<Icon name="share-2" />}
            onSelect={() => actions.share()}
          >
            Share
          </GlassMenuItem>
          {current.mapsUrl && (
            <GlassMenuItem
              id="detailAppleOpenBtn"
              aria-label="Open in Apple Maps"
              icon={<Icon name="map-pinned" />}
              onSelect={() => actions.maps()}
            >
              Open in Apple Maps
            </GlassMenuItem>
          )}
          {current.badgeVisible && (
            <GlassMenuItem
              id="detailOptionsBadgeBtn"
              icon={<Icon name="award" />}
              onSelect={() => actions.badge()}
            >
              View Festival Badge
            </GlassMenuItem>
          )}
          <GlassMenuItem
            id="detailOptionsEditBtn"
            aria-label="Edit festival"
            disabled={current.editBusy}
            icon={<Icon name="square-pen" />}
            onSelect={() => actions.edit()}
          >
            {current.editLabel}
          </GlassMenuItem>
        </GlassMenuPopup>
      </GlassMenu>
    </TouchToolbar>
  );
}
