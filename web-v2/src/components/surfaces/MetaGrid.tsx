import type { CSSProperties, ReactNode } from "react";

import styles from "@/components/surfaces/MetaGrid.module.css";

export interface MetaGridItem {
  label: string;
  value: ReactNode;
}

interface MetaGridProps {
  items: MetaGridItem[];
  className?: string;
}

export function MetaGrid({ items, className }: MetaGridProps) {
  const nextClassName = [styles.grid, className].filter(Boolean).join(" ");

  return (
    <div
      className={nextClassName}
      style={{ "--meta-columns": String(items.length) } as CSSProperties}
    >
      {items.map((item) => (
        <div className={styles.card} key={item.label}>
          <span className={styles.label}>{item.label}</span>
          <strong className={styles.value}>{item.value}</strong>
        </div>
      ))}
    </div>
  );
}
