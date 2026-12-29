import {
  GlassSelect,
  GlassSelectOption,
  GlassSelectPopup,
  GlassSelectTrigger,
} from "@tygann/glasskit/react";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";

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

/** Stock select with its original up/down chevron and menu animation. Keep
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
      <GlassSelect
        open={open}
        onOpenChange={setOpen}
        value={selected}
        onValueChange={(value) => onSelect(valid(value))}
      >
        <GlassSelectTrigger
          ref={trigger}
          aria-label="App theme"
          className="appThemeTrigger"
          style={
            {
              // Layout: fit the existing settings row at narrow widths.
              "--lg-select-width": "112px",
            } as CSSProperties
          }
          onKeyDown={(event) => {
            if (event.key === "Escape" && open) {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
              trigger.current?.focus({ preventScroll: true });
            }
          }}
        />
        <GlassSelectPopup
          container={container}
          aria-label="App theme"
          side="auto"
          align="end"
          width={184}
          onClick={(event) => event.stopPropagation()}
        >
          {choices.map(({ value, label }) => (
            <GlassSelectOption key={value} value={value}>
              {label}
            </GlassSelectOption>
          ))}
        </GlassSelectPopup>
      </GlassSelect>
    </div>
  );
}
