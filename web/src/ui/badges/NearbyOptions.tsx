import { useLayoutEffect, useRef } from "react";
import { publishSurface } from "../SurfaceRegistry";

export interface NearbyOption {
  id: string | number;
  name: string;
  logo: string;
  distance: string;
  select: () => void;
}

function PinIcon({ refresh }: { refresh: () => void }) {
  const slot = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const icon = document.createElement("i");
    icon.dataset.lucide = "map-pin-check";
    icon.setAttribute("aria-hidden", "true");
    slot.current?.replaceChildren(icon);
    refresh();
  }, [refresh]);
  return <span className="nearbyCheckInOptionIcon" aria-hidden="true" ref={slot} />;
}

export function NearbyOptions({
  options,
  busy,
  refresh,
}: {
  options: NearbyOption[];
  busy: boolean;
  refresh: () => void;
}) {
  return (
    <>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          className="nearbyCheckInOption"
          data-festival-id={String(option.id)}
          aria-label={`Check in to ${option.name}`}
          disabled={busy}
          onClick={option.select}
        >
          <img
            className="nearbyCheckInOptionLogo"
            src={option.logo}
            alt=""
            loading="lazy"
          />
          <span>
            <span className="nearbyCheckInOptionTitle">{option.name}</span>
            <span className="nearbyCheckInOptionSubtitle">{option.distance} away</span>
          </span>
          <PinIcon refresh={refresh} />
        </button>
      ))}
    </>
  );
}
export function renderNearbyOptions(
  host: HTMLElement,
  options: NearbyOption[],
  busy: boolean,
  refresh: () => void,
) {
  publishSurface(host, <NearbyOptions options={options} busy={busy} refresh={refresh} />);
}
