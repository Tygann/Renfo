import type { HTMLAttributes } from "react";

import styles from "@/components/ui/Panel.module.css";

type PanelPadding = "none" | "sm" | "md" | "lg";

interface PanelProps extends HTMLAttributes<HTMLDivElement> {
  padding?: PanelPadding;
}

export function Panel({
  className,
  padding = "none",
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
  const nextClassName = [styles.panel, paddingClassName, className]
    .filter(Boolean)
    .join(" ");

  return <div className={nextClassName} {...props} />;
}
