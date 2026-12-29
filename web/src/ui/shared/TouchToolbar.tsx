import { GlassToolbar, GlassToolbarButton } from "@tygann/glasskit/react";
import type { ComponentProps, CSSProperties } from "react";
import { glassControlThemes } from "@tygann/glasskit/theme";

// Contextual stock sizing; this leaves the upstream padding, gaps and material alone.
export function TouchToolbar(props: ComponentProps<typeof GlassToolbar>) {
  return (
    <GlassToolbar
      {...props}
      style={{ ...(glassControlThemes.touchToolbar as CSSProperties), ...props.style }}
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
