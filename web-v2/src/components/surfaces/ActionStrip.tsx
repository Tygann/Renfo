import styles from "@/components/surfaces/ActionStrip.module.css";

export interface ActionStripItem {
  label: string;
  href?: string;
  onClick?: () => void;
  tone?: "primary" | "secondary";
}

interface ActionStripProps {
  actions: ActionStripItem[];
  className?: string;
}

export function ActionStrip({ actions, className }: ActionStripProps) {
  if (actions.length === 0) {
    return null;
  }

  const nextClassName = [styles.strip, className].filter(Boolean).join(" ");

  return (
    <div className={nextClassName}>
      {actions.map((action) => {
        const actionClassName =
          action.tone === "primary"
            ? `${styles.action} ${styles.primary}`
            : `${styles.action} ${styles.secondary}`;

        if (action.href) {
          return (
            <a
              className={actionClassName}
              href={action.href}
              key={`${action.label}-${action.href}`}
              rel="noreferrer"
              target="_blank"
            >
              {action.label}
            </a>
          );
        }

        return (
          <button
            className={actionClassName}
            key={action.label}
            onClick={action.onClick}
            type="button"
          >
            {action.label}
          </button>
        );
      })}
    </div>
  );
}
