import type { ReactNode } from "react";

import styles from "@/components/ui/Badge.module.css";

type BadgeTone = "default" | "success" | "warning" | "muted";

interface BadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
}

export function Badge({ tone = "default", children }: BadgeProps) {
  const toneClassName =
    tone === "success"
      ? styles.success
      : tone === "warning"
        ? styles.warning
        : tone === "muted"
          ? styles.muted
          : styles.default;

  return <span className={`${styles.badge} ${toneClassName}`}>{children}</span>;
}
