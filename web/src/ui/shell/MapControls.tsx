import { GlassLiveToolbar, GlassLiveToolbarButton } from "@tygann/glasskit/live";
import "@tygann/glasskit/live.css";
import { glassControlThemes } from "@tygann/glasskit/theme";
import { useSyncExternalStore, type ComponentProps, type CSSProperties } from "react";
import { useTouchControls } from "../shared/ControlDensity";
import { StockToolbarGlyph, StockMapLocationGlyph } from "../shared/StockToolbarGlyph";
import { PeopleStopButton } from "../account/People";
import {
  openFriends,
  openPeople,
  useFriendsAvailable,
  usePeopleAvailable,
} from "../account/Friends";
import { invokeMapControl, useMapControlState } from "../map/MapControlState";

function subscribeAppearance(listener: () => void) {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-effective-theme"],
  });
  return () => observer.disconnect();
}

function appearance() {
  return typeof document !== "undefined" &&
    document.documentElement.dataset.effectiveTheme === "dark"
    ? "dark"
    : "light";
}

// The shell already resolves actual mobile layout (including standalone Duo).
// Subscribe to that single source rather than guessing from touch capability.
function subscribeMapLayout(listener: () => void) {
  const observer = new MutationObserver(listener);
  observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}
function mobileMapLayout() {
  return (
    typeof document !== "undefined" && document.body.classList.contains("mobile-mode")
  );
}

// MapKit's live canvas is composited by the browser, not the glass renderer.
function MapControlToolbar(props: ComponentProps<typeof GlassLiveToolbar>) {
  const touch = useTouchControls();
  const mobile = useSyncExternalStore(subscribeMapLayout, mobileMapLayout, () => false);
  const theme = mobile
    ? glassControlThemes.touchIconToolbar
    : touch
      ? props.orientation === "vertical"
        ? glassControlThemes.touchToolbar
        : glassControlThemes.touchIconToolbar
      : glassControlThemes.desktopToolbar;
  const currentAppearance = useSyncExternalStore(
    subscribeAppearance,
    appearance,
    appearance,
  );
  return (
    <GlassLiveToolbar
      {...props}
      appearance={currentAppearance}
      style={{ ...(theme as CSSProperties), ...props.style }}
    />
  );
}

function MapIconToolbarButton({
  toolbarClassName,
  ...props
}: ComponentProps<typeof GlassLiveToolbarButton> & { toolbarClassName?: string }) {
  return (
    <MapControlToolbar
      className={toolbarClassName}
      aria-label={props["aria-label"]}
      hidden={props.hidden}
    >
      <GlassLiveToolbarButton {...props} />
    </MapControlToolbar>
  );
}

export function MapControls() {
  const state = useMapControlState();
  const friendsAvailable = useFriendsAvailable();
  const peopleAvailable = usePeopleAvailable();
  return (
    <>
      <PeopleStopButton />
      <div id="mobileMapControls" aria-label="Map controls" hidden={state.hidden}>
        <MapControlToolbar className="mobileMapControlGroup" orientation="vertical">
          <GlassLiveToolbarButton
            id="mobileMapStyleBtn"
            type="button"
            aria-label="Toggle standard and hybrid map style"
            title="Map style"
            onClick={() => invokeMapControl("toggleStyle")}
          >
            <StockToolbarGlyph
              name={state.style === "hybrid" ? "layers-3" : "map"}
              weight="fill"
            />
          </GlassLiveToolbarButton>
          <GlassLiveToolbarButton
            id="mobileUserLocationBtn"
            type="button"
            aria-label="Toggle user location tracking"
            aria-pressed={state.tracking}
            title="Location"
            onClick={() => invokeMapControl("toggleLocation")}
          >
            <StockMapLocationGlyph tracking={state.tracking} />
          </GlassLiveToolbarButton>
        </MapControlToolbar>
        <div className="mapActionPair">
          <MapIconToolbarButton
            id="mapFriendsBtn"
            toolbarClassName="mapFriendsToolbar"
            hidden={!friendsAvailable}
            aria-label={peopleAvailable ? "People" : "Friends"}
            title={peopleAvailable ? "People" : "Friends"}
            type="button"
            onClick={() => (peopleAvailable ? openPeople() : openFriends("meetups"))}
          >
            <StockToolbarGlyph name="users" />
          </MapIconToolbarButton>
          <MapIconToolbarButton
            id="mapCheckInBtn"
            toolbarClassName="mapCheckInToolbar"
            className={state.checkingIn ? "is-disabled" : undefined}
            type="button"
            aria-label={state.checkingIn ? "Checking in nearby" : "Check in nearby"}
            title={state.checkingIn ? "Checking in" : "Check in nearby"}
            disabled={state.checkingIn}
            onClick={() => invokeMapControl("checkIn")}
          >
            <StockToolbarGlyph name="map-pin-check" />
          </MapIconToolbarButton>
        </div>
      </div>
    </>
  );
}
