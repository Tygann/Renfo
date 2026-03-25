import styles from "@/components/surfaces/LinkRowList.module.css";

export interface LinkRowItem {
  label: string;
  href: string;
  trailingLabel?: string;
}

interface LinkRowListProps {
  items: LinkRowItem[];
  className?: string;
}

export function LinkRowList({ items, className }: LinkRowListProps) {
  if (items.length === 0) {
    return null;
  }

  const nextClassName = [styles.list, className].filter(Boolean).join(" ");

  return (
    <div className={nextClassName}>
      {items.map((item) => (
        <a
          className={styles.row}
          href={item.href}
          key={`${item.label}-${item.href}`}
          rel="noreferrer"
          target="_blank"
        >
          <span className={styles.label}>{item.label}</span>
          <strong className={styles.trailing}>{item.trailingLabel ?? "Open"}</strong>
        </a>
      ))}
    </div>
  );
}
