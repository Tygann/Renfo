import type { HTMLAttributes } from "react";

import styles from "@/components/ui/Panel.module.css";

type PanelPadding = "none" | "sm" | "md" | "lg";
type PanelVariant = "material" | "elevated" | "floating";

interface PanelProps extends HTMLAttributes<HTMLDivElement> {
  padding?: PanelPadding;
  variant?: PanelVariant;
}

export function Panel({
  className,
  padding = "none",
  variant = "material",
  ...props
}: PanelProps) {
  const paddingClassName =
    padding === "sm"
      ? styles.paddingSm
      : padding === "md"
        ? styles.paddingMd
        : padding === "lg"
          ? styles.paddingLg
          : styles.paddingNone;
  const variantClassName =
    variant === "elevated"
      ? styles.elevated
      : variant === "floating"
        ? styles.floating
        : styles.material;
  const nextClassName = [styles.panel, paddingClassName, variantClassName, className]
    .filter(Boolean)
    .join(" ");

  return <div className={nextClassName} {...props} />;
}
