import { AppIcon } from "../shared/AppIcon";
import { GlassButton } from "@tygann/glasskit/react";
import { glassControlThemes } from "@tygann/glasskit/theme";
import {
  useEffect,
  useRef,
  useSyncExternalStore,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { IconToolbarButton } from "../shared/TouchToolbar";
import { useTouchControls } from "../shared/ControlDensity";
import { StockToolbarGlyph } from "../shared/StockToolbarGlyph";
// Use the stock neutral body role: text remains readable during both genuine
// worker readiness and upstream fallback, without adding a separate face.
export function SocialAction(props: ComponentProps<typeof GlassButton>) {
  return (
    <GlassButton
      {...props}
      style={{ ...(glassControlThemes.bodyButton as CSSProperties), ...props.style }}
    />
  );
}
export function SocialEmpty({
  icon,
  title,
  description,
  children,
}: {
  icon: string;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="socialEmpty">
      <span className="socialEmptyIcon" aria-hidden="true">
        <AppIcon
          name={icon === "shield" || icon === "map-pin" ? icon : "users"}
          width={44}
          height={44}
        />
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
      {children && <div className="socialEmptyActions">{children}</div>}
    </div>
  );
}

let currentBack: (() => void) | null = null;
let currentTitle: string | null = null;
const titleSubscribers = new Set<() => void>();
const subscribeTitle = (listener: () => void) => {
  titleSubscribers.add(listener);
  return () => {
    titleSubscribers.delete(listener);
  };
};
function publishTitle(title: string | null) {
  if (currentTitle === title) return;
  currentTitle = title;
  titleSubscribers.forEach((listener) => listener());
}
export function useSocialSubpageTitle() {
  return useSyncExternalStore(
    subscribeTitle,
    () => currentTitle,
    () => null,
  );
}
export function useSocialBackAction(
  active: boolean,
  back: () => void,
  title: string | null = null,
  focusTitle = true,
) {
  const latest = useRef(back);
  latest.current = back;
  useEffect(() => {
    if (!active) return;
    const action = () => latest.current();
    currentBack = action;
    publishTitle(title);
    const focusFrame =
      title && focusTitle
        ? requestAnimationFrame(() => {
            const field = document.querySelector<HTMLElement>(
              "#friendsModal .socialEditor input:not(:disabled), #friendsModal .friendsSearch input:not(:disabled)",
            );
            (field ?? document.getElementById("socialBackBtn"))?.focus();
          })
        : null;
    return () => {
      if (focusFrame !== null) cancelAnimationFrame(focusFrame);
      if (currentBack === action) {
        currentBack = null;
        publishTitle(null);
      }
    };
  }, [active, title, focusTitle]);
}
export function backSocialSubpage(): boolean {
  if (!currentBack) return false;
  currentBack();
  return true;
}

export function SocialRefresh({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  const host =
    typeof document === "undefined"
      ? null
      : document.getElementById("socialHeaderAction");
  return host
    ? createPortal(
        <IconToolbarButton
          type="button"
          aria-label={label}
          title={label}
          disabled={disabled}
          onClick={onClick}
        >
          <StockToolbarGlyph name="refresh-cw" />
        </IconToolbarButton>,
        host,
      )
    : null;
}

// Native form association is preserved even though the stock primary button is
// portaled into the existing sheet header, outside the scrolling form.
export function SocialPrimary({
  label,
  children,
  form,
  disabled,
  busy,
}: {
  label: string;
  children: ReactNode;
  form: string;
  disabled: boolean;
  busy: boolean;
}) {
  const touch = useTouchControls();
  const host =
    typeof document === "undefined"
      ? null
      : document.getElementById("socialHeaderAction");
  return host
    ? createPortal(
        <GlassButton
          data-social-primary=""
          data-renfo-live-native-preserve=""
          type="submit"
          form={form}
          aria-label={label}
          disabled={disabled}
          aria-busy={busy || undefined}
          // The stock tint renders lighter in light glass; this accessible blue retains the native primary role.
          tint="#0059b8"
          style={
            (touch
              ? glassControlThemes.touchHeaderButton
              : glassControlThemes.headerButton) as CSSProperties
          }
        >
          {children}
        </GlassButton>,
        host,
      )
    : null;
}
