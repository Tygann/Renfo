import { GlassInlineSettingsPicker } from "@tygann/glasskit/settings";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

type ThemePreference = "system" | "light" | "dark";
const choices: { value: ThemePreference; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];
const valid = (value: string | undefined): ThemePreference =>
  value === "light" || value === "dark" ? value : "system";
let preference = valid(
  typeof document === "undefined" ? undefined : document.documentElement.dataset.theme,
);
let onSelect: (value: ThemePreference) => void = () => {};
const subscribers = new Set<() => void>();
const subscribe = (listener: () => void) => {
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
  };
};
// The existing settings controller remains the only persistence/theme authority.
export function bindThemePicker(select: (value: ThemePreference) => void) {
  onSelect = select;
}
export function publishThemePickerPreference(value: string) {
  const next = valid(value);
  if (next === preference) return;
  preference = next;
  subscribers.forEach((listener) => listener());
}

/** Plain inline settings value with stock glass radio menu and chevrons. Keep
 * the popup within the settings modal's focus boundary; its controller owns
 * saved appearance. Close on actual page/viewport interruption, not scroll
 * events from revealing the selected row. */
export function ThemePicker() {
  const selected = useSyncExternalStore(
    subscribe,
    () => preference,
    () => "system",
  );
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setContainer(trigger.current?.closest<HTMLElement>("#authDialog") ?? null);
  }, []);
  useEffect(() => {
    if (!open) return;
    const button = trigger.current;
    const modal = button?.closest("#authModal");
    const panel = button?.closest(".settingsPage");
    const body = button?.closest(".settingsPageBody");
    const close = () => setOpen(false);
    const dismissHidden = () => {
      if (document.visibilityState === "hidden") close();
    };
    const onScroll = () => {
      if (!button || !body) return;
      const rect = button.getBoundingClientRect(),
        visible = body.getBoundingClientRect();
      if (rect.bottom <= visible.top || rect.top >= visible.bottom) close();
    };
    const observer = new MutationObserver(() => {
      if (modal?.hasAttribute("hidden") || panel?.hasAttribute("hidden")) close();
    });
    if (modal) observer.observe(modal, { attributes: true, attributeFilter: ["hidden"] });
    if (panel) observer.observe(panel, { attributes: true, attributeFilter: ["hidden"] });
    document.addEventListener("scroll", onScroll, true);
    document.addEventListener("visibilitychange", dismissHidden);
    window.addEventListener("pagehide", close);
    window.addEventListener("resize", close);
    window.visualViewport?.addEventListener("resize", close);
    return () => {
      observer.disconnect();
      document.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("visibilitychange", dismissHidden);
      window.removeEventListener("pagehide", close);
      window.removeEventListener("resize", close);
      window.visualViewport?.removeEventListener("resize", close);
    };
  }, [open]);
  return (
    <div
      id="settingsThemeRow"
      className="settingsRow panelRow panelRow--interactive sectionRow settingsRow--select"
      onClick={(event) => {
        if (!trigger.current?.contains(event.target as Node)) trigger.current?.click();
      }}
    >
      <span
        className="settingsRowIcon panelRowIcon sectionRowIcon"
        data-tint="graphite"
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" fill="currentColor" focusable="false">
          <path d="M12 3a9 9 0 1 1 0 18z" />
          <circle
            cx="12"
            cy="12"
            r="9"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
          />
        </svg>
      </span>
      <span className="settingsRowCopy panelRowCopy sectionRowBody">
        <span className="settingsRowLabel panelRowLabel sectionRowTitle">Theme</span>
      </span>
      <GlassInlineSettingsPicker
        label="App theme"
        ref={trigger}
        open={open}
        onOpenChange={setOpen}
        value={selected}
        options={choices}
        onValueChange={(value) => onSelect(valid(value))}
        container={container}
        triggerProps={{
          className: "appThemeTrigger",
          style: { color: "var(--subtext)" },
          onKeyDown: (event) => {
            if (event.key === "Escape" && open) {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
              trigger.current?.focus({ preventScroll: true });
            }
          },
        }}
        popupProps={{
          width: 184,
          onClick: (event) => event.stopPropagation(),
        }}
      />
    </div>
  );
}
