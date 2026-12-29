import { GlassToolbar, GlassToolbarButton } from "@tygann/glasskit/react";
import type { ComponentProps, CSSProperties } from "react";
import { glassControlThemes } from "@tygann/glasskit/theme";
import { useTouchControls } from "./ControlDensity";

// One central context role: a standalone touch circle is the 44px face;
// grouped map tools retain their upstream inset and shared material.
export function TouchToolbar({
  menuTrigger,
  ...props
}: ComponentProps<typeof GlassToolbar> & { menuTrigger?: boolean }) {
  const touch = useTouchControls();
  const theme = menuTrigger
    ? glassControlThemes.touchIconToolbar
    : touch
      ? props.orientation === "vertical"
        ? glassControlThemes.touchToolbar
        : glassControlThemes.touchIconToolbar
      : glassControlThemes.desktopToolbar;
  return (
    <GlassToolbar
      {...props}
      data-renfo-menu-trigger-toolbar={menuTrigger ? "" : undefined}
      style={{ ...(theme as CSSProperties), ...props.style }}
    />
  );
}
export function IconToolbarButton({
  toolbarClassName,
  ...props
}: ComponentProps<typeof GlassToolbarButton> & { toolbarClassName?: string }) {
  return (
    <TouchToolbar
      className={toolbarClassName}
      aria-label={props["aria-label"]}
      hidden={props.hidden}
    >
      <GlassToolbarButton {...props} />
    </TouchToolbar>
  );
}
