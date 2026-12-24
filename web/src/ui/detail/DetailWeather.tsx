import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

export interface WeatherDay {
  dayLabel: string;
  dateLabel?: string;
  iconMarkup: string;
  tempHigh: string;
  tempLow: string;
  precipChancePercent?: number | null;
}
type WeatherState =
  | { kind: "hidden" }
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "forecast"; revision: number; days: WeatherDay[]; refreshIcons: () => void };
const hidden: WeatherState = { kind: "hidden" };
let state: WeatherState = hidden;
const subscribers = new Set<() => void>();
const subscribe = (listener: () => void) => {
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
  };
};
export function setWeatherState(next: WeatherState) {
  flushSync(() => {
    state = next;
    for (const listener of subscribers) listener();
  });
}
export function DetailWeatherCard() {
  const value = useSyncExternalStore(
    subscribe,
    () => state,
    () => hidden,
  );
  return (
    <div id="detailWeatherCard" hidden={value.kind === "hidden"}>
      <section className="panelSurface detailCard detailWeatherPanel sectionList">
        <p
          id="detailWeatherStatus"
          hidden={value.kind !== "loading" && value.kind !== "error"}
        >
          {value.kind === "loading"
            ? "Loading forecast..."
            : value.kind === "error"
              ? value.message
              : ""}
        </p>
        {value.kind === "forecast" ? (
          <Forecast
            key={value.revision}
            days={value.days}
            refreshIcons={value.refreshIcons}
          />
        ) : (
          <div
            id="detailWeatherRows"
            data-loading-state={value.kind === "loading" ? "skeleton" : undefined}
          >
            {value.kind === "loading" && <WeatherSkeleton />}
          </div>
        )}
      </section>
    </div>
  );
}
function WeatherSkeleton() {
  return (
    <>
      {["54%", "47%", "61%"].map((width) => (
        <div
          key={width}
          className="detailWeatherRow panelRow sectionRow loadingSkeletonWeatherRow"
          aria-hidden="true"
        >
          <span className="detailWeatherIconWrap loadingSkeletonWeatherIconWrap">
            <span className="loadingSkeletonBlock loadingSkeletonWeatherIcon" />
          </span>
          <div className="detailWeatherMain">
            <p className="detailWeatherDay">
              <span
                className="loadingSkeletonBlock loadingSkeletonLine loadingSkeletonLine--title"
                style={{ width }}
              />
            </p>
          </div>
          <p className="detailWeatherTemps">
            <span
              className="loadingSkeletonBlock loadingSkeletonLine loadingSkeletonLine--weatherTemp"
              style={{ width: "64px" }}
            />
          </p>
        </div>
      ))}
    </>
  );
}
/** Dedicated immutable icon slot: only existing trusted icon generator markup. */
function WeatherIcon({
  markup,
  refreshIcons,
}: {
  markup: string;
  refreshIcons: () => void;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (ref.current) ref.current.innerHTML = markup;
    refreshIcons();
  }, [markup, refreshIcons]);
  return <span className="detailWeatherIcon" aria-hidden="true" ref={ref} />;
}
function Chevron({ refreshIcons }: { refreshIcons: () => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const icon = document.createElement("i");
    icon.dataset.lucide = "chevron-right";
    icon.setAttribute("aria-hidden", "true");
    ref.current?.replaceChildren(icon);
    refreshIcons();
  }, [refreshIcons]);
  return (
    <span
      className="detailWeatherToggle panelRowTrailing sectionRowTrailing"
      aria-hidden="true"
    >
      <span className="sectionDisclosureIndicator" aria-hidden="true" ref={ref} />
    </span>
  );
}
export function Forecast({
  days,
  refreshIcons,
}: {
  days: WeatherDay[];
  refreshIcons: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div
      id="detailWeatherRows"
      className={days.length > 1 && !expanded ? "is-collapsed" : undefined}
    >
      {days.map((day, index) => {
        const expandable = index === 0 && days.length > 1;
        const label = expanded ? "Collapse forecast" : "Expand forecast";
        const precip =
          typeof day.precipChancePercent === "number" &&
          Number.isFinite(day.precipChancePercent) &&
          day.precipChancePercent > 0;
        const toggle = () => setExpanded((current) => !current);
        return (
          <div
            key={index}
            className={`detailWeatherRow panelRow sectionRow${expandable ? " is-expandable panelRow--interactive" : ""}${precip ? " has-precip" : ""}`}
            role={expandable ? "button" : undefined}
            tabIndex={expandable ? 0 : undefined}
            aria-controls={expandable ? "detailWeatherRows" : undefined}
            aria-expanded={expandable ? expanded : undefined}
            aria-label={expandable ? label : undefined}
            title={expandable ? label : undefined}
            onClick={expandable ? toggle : undefined}
            onKeyDown={
              expandable
                ? (e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      toggle();
                    }
                  }
                : undefined
            }
          >
            <span className="detailWeatherIconWrap panelRowIcon sectionRowIcon">
              <WeatherIcon markup={day.iconMarkup} refreshIcons={refreshIcons} />
              {precip && (
                <span className="detailWeatherPrecip">
                  {Math.round(day.precipChancePercent!)}%
                </span>
              )}
            </span>
            <div className="detailWeatherMain">
              <p className="detailWeatherDay">
                <span className="detailWeatherDayText sectionRowTitle">
                  {day.dayLabel}
                </span>
                {day.dateLabel && (
                  <>
                    <span className="detailWeatherDayDivider">·</span>
                    <span className="detailWeatherDate sectionRowMeta">
                      {day.dateLabel}
                    </span>
                  </>
                )}
              </p>
            </div>
            <p className="detailWeatherTemps sectionRowTitle">
              <span className="detailWeatherTempHigh">{day.tempHigh}</span>
              <span className="detailWeatherTempDivider"> / </span>
              <span className="detailWeatherTempLow">{day.tempLow}</span>
            </p>
            {expandable && <Chevron refreshIcons={refreshIcons} />}
          </div>
        );
      })}
    </div>
  );
}
