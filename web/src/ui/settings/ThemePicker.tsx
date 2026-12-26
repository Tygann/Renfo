import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";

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

type Placement = {
  dialog: HTMLElement;
  left: number;
  top: number;
  width: number;
  maxHeight: number;
};

function measurePlacement(button: HTMLButtonElement): Placement | null {
  const dialog = button.closest<HTMLElement>("#authDialog");
  const body = button.closest<HTMLElement>(".settingsPageBody");
  if (!dialog || !body) return null;
  const rect = button.getBoundingClientRect(),
    bounds = dialog.getBoundingClientRect();
  const visible = body.getBoundingClientRect();
  // Close once the anchor actually leaves its scrolling area, not when a user
  // agent asynchronously finishes scrolling the clicked control into view.
  if (
    rect.bottom <= visible.top ||
    rect.top >= visible.bottom ||
    !rect.width ||
    !bounds.width
  )
    return null;
  const width = Math.min(184, bounds.width - 16),
    desiredHeight = 144;
  const below = bounds.bottom - rect.bottom - 14;
  const above = rect.top - bounds.top - 14;
  const useAbove = below < desiredHeight && above > below;
  const maxHeight = Math.max(48, Math.min(desiredHeight, useAbove ? above : below));
  const left = Math.max(
    8,
    Math.min(rect.right - bounds.left - width, bounds.width - width - 8),
  );
  const top = useAbove
    ? rect.top - bounds.top - maxHeight - 6
    : rect.bottom - bounds.top + 6;
  return { dialog, left, top, width, maxHeight };
}
/** A select-only combobox. The popup is in the Settings dialog's own DOM, so
 * Safari's operating-system native select popup cannot override the app theme.
 * The portal escapes the scrolling/clipping row group but stays in the modal's
 * semantic focus boundary. The controller owns the saved preference. */
export function ThemePicker() {
  const selected = useSyncExternalStore(
    subscribe,
    () => preference,
    () => "system",
  );
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const [active, setActive] = useState(0);
  const selectedIndex = choices.findIndex((choice) => choice.value === selected);
  const close = () => setPlacement(null);
  function open() {
    const button = trigger.current;
    const next = button && measurePlacement(button);
    if (!button || !next) return;
    setActive(selectedIndex);
    setPlacement(next);
    button.focus({ preventScroll: true });
  }
  function choose(index: number) {
    const value = choices[index]?.value;
    if (value) onSelect(value);
    close();
    trigger.current?.focus({ preventScroll: true });
  }
  useEffect(() => {
    if (!placement) return;
    const dismissOutside = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Node &&
        !trigger.current?.contains(target) &&
        !popup.current?.contains(target)
      )
        close();
    };
    const repositionOnScroll = (event: Event) => {
      if (event.target instanceof Node && popup.current?.contains(event.target)) return;
      const button = trigger.current;
      const next = button && measurePlacement(button);
      if (!next) {
        close();
        return;
      }
      setPlacement((old) =>
        !old ||
        (old.left === next.left &&
          old.top === next.top &&
          old.width === next.width &&
          old.maxHeight === next.maxHeight)
          ? old
          : next,
      );
    };
    const dismissHidden = () => {
      if (document.visibilityState === "hidden") close();
    };
    const modal = placement.dialog.closest("#authModal");
    const panel = trigger.current?.closest(".settingsPage");
    const observer = new MutationObserver(() => {
      if (modal?.hasAttribute("hidden") || panel?.hasAttribute("hidden")) close();
    });
    if (modal) observer.observe(modal, { attributes: true, attributeFilter: ["hidden"] });
    if (panel) observer.observe(panel, { attributes: true, attributeFilter: ["hidden"] });
    document.addEventListener("pointerdown", dismissOutside, true);
    document.addEventListener("scroll", repositionOnScroll, true);
    document.addEventListener("visibilitychange", dismissHidden);
    window.addEventListener("pagehide", close);
    window.addEventListener("resize", close);
    window.visualViewport?.addEventListener("resize", close);
    return () => {
      observer.disconnect();
      document.removeEventListener("pointerdown", dismissOutside, true);
      document.removeEventListener("scroll", repositionOnScroll, true);
      document.removeEventListener("visibilitychange", dismissHidden);
      window.removeEventListener("pagehide", close);
      window.removeEventListener("resize", close);
      window.visualViewport?.removeEventListener("resize", close);
    };
  }, [placement]);
  function keyDown(event: KeyboardEvent) {
    const { key } = event;
    if (key === "Tab") {
      close();
      return;
    }
    if (key === "Escape" && placement) {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End", "Enter", " "].includes(key)) return;
    event.preventDefault();
    if (!placement) {
      open();
      return;
    }
    if (key === "Enter" || key === " ") {
      choose(active);
      return;
    }
    setActive((index) =>
      key === "Home"
        ? 0
        : key === "End"
          ? choices.length - 1
          : Math.max(
              0,
              Math.min(choices.length - 1, index + (key === "ArrowDown" ? 1 : -1)),
            ),
    );
  }
  return (
    <div
      id="settingsThemeRow"
      className="settingsRow panelRow panelRow--interactive sectionRow settingsRow--select"
      onClick={() => (placement ? close() : open())}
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
      <button
        id="themeSelect"
        type="button"
        ref={trigger}
        className="settingsSelectWrap"
        role="combobox"
        aria-label="App theme"
        aria-haspopup="listbox"
        aria-expanded={Boolean(placement)}
        aria-controls={placement ? "themeMenu" : undefined}
        aria-activedescendant={
          placement ? `themeOption-${choices[active].value}` : undefined
        }
        onClick={(event) => {
          event.stopPropagation();
          if (placement) close();
          else open();
        }}
        onKeyDown={keyDown}
      >
        <span>{choices[selectedIndex].label}</span>
        <svg
          className="settingsSelectChevron"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M8 10l4-4 4 4M8 14l4 4 4-4" />
        </svg>
      </button>
      {placement &&
        createPortal(
          <div
            id="themeMenu"
            ref={popup}
            role="listbox"
            aria-label="App theme"
            className="themeMenu"
            style={{
              left: placement.left,
              top: placement.top,
              width: placement.width,
              maxHeight: placement.maxHeight,
            }}
            onClick={(event) => event.stopPropagation()}
          >
            {choices.map(({ value, label }, index) => (
              <button
                key={value}
                id={`themeOption-${value}`}
                type="button"
                role="option"
                aria-selected={selected === value}
                tabIndex={-1}
                className={
                  active === index ? "themeMenuOption is-active" : "themeMenuOption"
                }
                onPointerMove={() => setActive(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(index)}
                onKeyDown={keyDown}
              >
                <span className="themeMenuCheck" aria-hidden="true">
                  {selected === value ? "✓" : ""}
                </span>
                <span>{label}</span>
              </button>
            ))}
          </div>,
          placement.dialog,
        )}
    </div>
  );
}
