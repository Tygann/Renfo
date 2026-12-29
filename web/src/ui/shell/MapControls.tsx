import { IconToolbarButton, TouchToolbar } from "../shared/TouchToolbar";
import { GlassToolbarButton } from "@tygann/glasskit/react";
import { useToolbarGlyphSize } from "../shared/ControlDensity";
import { StockToolbarGlyph } from "../shared/StockToolbarGlyph";
import { invokeMapControl, useMapControlState } from "../map/MapControlState";

export function MapControls() {
  const state = useMapControlState();
  const glyphSize = useToolbarGlyphSize();
  return (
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
  );
}
