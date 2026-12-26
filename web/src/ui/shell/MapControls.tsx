import { useLayoutEffect, useRef } from "react";
import { invokeMapControl, useMapControlState } from "../map/MapControlState";

function Icon({ name }: { name: "map" | "layers-3" | "map-pin-check" }) {
  const host = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const icon = document.createElement("i");
    icon.dataset.lucide = name;
    icon.setAttribute("aria-hidden", "true");
    host.current?.replaceChildren(icon);
    const sdk = (
      window as Window & {
        lucide?: { createIcons: (options: { attrs: Record<string, string> }) => void };
      }
    ).lucide;
    sdk?.createIcons({ attrs: { "stroke-width": "2.1" } });
  }, [name]);
  return <span ref={host} style={{ display: "contents" }} />;
}
export function MapControls() {
  const state = useMapControlState();
  return (
    <div id="mobileMapControls" aria-label="Map controls" hidden={state.hidden}>
      <div className="mobileMapControlGroup" data-panel-material="">
        <button
          id="mobileMapStyleBtn"
          className="mobileMapControlBtn"
          type="button"
          aria-label="Toggle standard and hybrid map style"
          title="Map style"
          onClick={() => invokeMapControl("toggleStyle")}
        >
          <Icon name={state.style === "hybrid" ? "layers-3" : "map"} />
        </button>
        <button
          id="mobileUserLocationBtn"
          className="mobileMapControlBtn"
          type="button"
          aria-label="Toggle user location tracking"
          aria-pressed={state.tracking}
          title="Location"
          onClick={() => invokeMapControl("toggleLocation")}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path
              fill={state.tracking ? "currentColor" : "none"}
              stroke={state.tracking ? undefined : "currentColor"}
              strokeWidth={state.tracking ? undefined : 1.9}
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M3 11.5 21 3l-8.5 18-1.95-7.55z"
            />
          </svg>
        </button>
      </div>
      <button
        id="mapCheckInBtn"
        data-panel-material=""
        className={"mobileMapControlBtn" + (state.checkingIn ? " is-disabled" : "")}
        type="button"
        aria-label={state.checkingIn ? "Checking in nearby" : "Check in nearby"}
        title={state.checkingIn ? "Checking in" : "Check in nearby"}
        disabled={state.checkingIn}
        onClick={() => invokeMapControl("checkIn")}
      >
        <Icon name="map-pin-check" />
      </button>
    </div>
  );
}
