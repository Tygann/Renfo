import { AppIcon } from "../shared/AppIcon";
import { publishSurface } from "../SurfaceRegistry";

export interface NearbyOption {
  id: string | number;
  name: string;
  logo: string;
  distance: string;
  select: () => void;
}

function PinIcon() {
  return (
    <span className="nearbyCheckInOptionIcon" aria-hidden="true">
      <AppIcon name="map-pin-check" />
    </span>
  );
}

export function NearbyOptions({
  options,
  busy,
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
          <PinIcon />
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
