import { IconToolbarButton, TouchToolbar } from "../shared/TouchToolbar";
import { GlassToolbarButton } from "@tygann/glasskit/react";
import { useToolbarGlyphSize } from "../shared/ControlDensity";
import { StockToolbarGlyph } from "../shared/StockToolbarGlyph";
import { MeetupStopButton } from "../account/Meetups";
import { openFriends, useFriendsAvailable } from "../account/Friends";
import { invokeMapControl, useMapControlState } from "../map/MapControlState";

export function MapControls() {
  const state = useMapControlState();
  const glyphSize = useToolbarGlyphSize();
  const friendsAvailable = useFriendsAvailable();
  return (
    <>
      <MeetupStopButton />
      <div id="mobileMapControls" aria-label="Map controls" hidden={state.hidden}>
        <TouchToolbar className="mobileMapControlGroup" orientation="vertical">
          <GlassToolbarButton
            id="mobileMapStyleBtn"
            type="button"
            aria-label="Toggle standard and hybrid map style"
            title="Map style"
            onClick={() => invokeMapControl("toggleStyle")}
          >
            <StockToolbarGlyph name={state.style === "hybrid" ? "layers-3" : "map"} />
          </GlassToolbarButton>
          <GlassToolbarButton
            id="mobileUserLocationBtn"
            type="button"
            aria-label="Toggle user location tracking"
            aria-pressed={state.tracking}
            title="Location"
            onClick={() => invokeMapControl("toggleLocation")}
          >
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
              focusable="false"
              style={{ width: glyphSize, height: glyphSize }}
            >
              <path
                fill={state.tracking ? "currentColor" : "none"}
                stroke={state.tracking ? undefined : "currentColor"}
                strokeWidth={state.tracking ? undefined : 1.9}
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M3 11.5 21 3l-8.5 18-1.95-7.55z"
              />
            </svg>
          </GlassToolbarButton>
        </TouchToolbar>
        <div className="mapActionPair">
          <IconToolbarButton
            id="mapFriendsBtn"
            toolbarClassName="mapFriendsToolbar"
            hidden={!friendsAvailable}
            aria-label="Friends"
            title="Friends"
            type="button"
            onClick={() => openFriends("meetups")}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              aria-hidden="true"
              style={{ width: glyphSize, height: glyphSize }}
            >
              <circle cx="9" cy="7" r="3" />
              <path d="M3 19v-2a6 6 0 0 1 12 0v2M16 4a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 4v2" />
            </svg>
          </IconToolbarButton>
          <IconToolbarButton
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
          </IconToolbarButton>
        </div>
      </div>
    </>
  );
}
