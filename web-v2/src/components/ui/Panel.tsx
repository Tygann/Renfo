import type { HTMLAttributes } from "react";

import styles from "@/components/ui/Panel.module.css";

type PanelProps = HTMLAttributes<HTMLDivElement>;

export function Panel({ className, ...props }: PanelProps) {
  const nextClassName = className ? `${styles.panel} ${className}` : styles.panel;

  return <div className={nextClassName} {...props} />;
}
