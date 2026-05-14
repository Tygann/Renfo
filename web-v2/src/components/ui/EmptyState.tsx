import type { ReactNode } from "react";

import { Panel } from "@/components/ui/Panel";
import styles from "@/components/ui/EmptyState.module.css";

interface EmptyStateProps {
  title: string;
  description: ReactNode;
  action?: ReactNode;
  variant?: "panel" | "inline";
}

export function EmptyState({
  title,
  description,
  action,
  variant = "panel",
}: EmptyStateProps) {
  const content = (
    <div
      className={variant === "inline" ? `${styles.state} ${styles.inline}` : styles.state}
    >
      <h2 className={styles.title}>{title}</h2>
      <p className={styles.description}>{description}</p>
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  );

  if (variant === "inline") {
    return content;
  }

  return (
    <Panel className={styles.panel} padding="lg">
      {content}
    </Panel>
  );
}
