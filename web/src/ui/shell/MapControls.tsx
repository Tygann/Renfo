import { IconToolbarButton, TouchToolbar } from "../shared/TouchToolbar";
import { GlassToolbarButton } from "@tygann/glasskit/react";
import { StockToolbarGlyph } from "../shared/StockToolbarGlyph";
import { MeetupStopButton } from "../account/Meetups";
import { openFriends, useFriendsAvailable } from "../account/Friends";
import { invokeMapControl, useMapControlState } from "../map/MapControlState";

export function MapControls() {
  const state = useMapControlState();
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
            <StockToolbarGlyph
              name={state.style === "hybrid" ? "layers-3" : "map"}
              weight="fill"
            />
          </GlassToolbarButton>
          <GlassToolbarButton
            id="mobileUserLocationBtn"
            type="button"
            aria-label="Toggle user location tracking"
            aria-pressed={state.tracking}
            title="Location"
            onClick={() => invokeMapControl("toggleLocation")}
          >
            <StockToolbarGlyph
              name="navigation"
              weight={state.tracking ? "fill" : "regular"}
            />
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
            <StockToolbarGlyph name="users" />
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
