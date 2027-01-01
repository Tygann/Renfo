import { AppIcon } from "../shared/AppIcon";
import { GlassSwitch } from "@tygann/glasskit/react";
import { useRef, useSyncExternalStore } from "react";

let preference = false;
let onChange: (value: boolean) => void = () => {};
const subscribers = new Set<() => void>();
const subscribe = (listener: () => void) => {
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
  };
};
// The catalog controller remains the only authority for saved state and filtering.
export function bindFestivalVisibilityPreference(change: (value: boolean) => void) {
  onChange = change;
}
export function publishFestivalVisibilityPreference(value: boolean) {
  if (value === preference) return;
  preference = value;
  subscribers.forEach((listener) => listener());
}
export function FestivalVisibilityPreference() {
  const hidden = useSyncExternalStore(
    subscribe,
    () => preference,
    () => false,
  );
  const row = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={row}
      className="settingsRow panelRow panelRow--interactive sectionRow"
      onClick={(event) => {
        const control = row.current?.querySelector<HTMLElement>('[role="switch"]');
        if (control && !control.contains(event.target as Node)) control.click();
      }}
    >
      <span className="settingsRowIcon panelRowIcon sectionRowIcon" aria-hidden="true">
        <AppIcon name="circle-off" weight="regular" />
      </span>
      <span className="settingsRowCopy panelRowCopy sectionRowBody">
        <span
          id="festivalVisibilityLabel"
          className="settingsRowLabel panelRowLabel sectionRowTitle"
        >
          Hide Discontinued Festivals
        </span>
      </span>
      <GlassSwitch
        aria-labelledby="festivalVisibilityLabel"
        checked={hidden}
        onCheckedChange={(value) => onChange(value)}
      />
    </div>
  );
}
