import type { HTMLAttributes, ReactNode } from "react";

import styles from "@/components/surfaces/SurfaceSection.module.css";

interface SurfaceSectionProps extends HTMLAttributes<HTMLElement> {
  title?: string;
  description?: ReactNode;
  action?: ReactNode;
  bodyClassName?: string;
  children: ReactNode;
  separated?: boolean;
}

export function SurfaceSection({
  action,
  bodyClassName,
  children,
  className,
  description,
  separated = true,
  title,
  ...props
}: SurfaceSectionProps) {
  const nextClassName = [styles.section, separated ? styles.separated : "", className]
    .filter(Boolean)
    .join(" ");
  const nextBodyClassName = [styles.body, bodyClassName].filter(Boolean).join(" ");
  const hasHeader = Boolean(title || description || action);

  return (
    <section className={nextClassName} {...props}>
      {hasHeader ? (
        <div className={styles.header}>
          <div className={styles.copy}>
            {title ? <h2 className={styles.title}>{title}</h2> : null}
            {description ? <p className={styles.description}>{description}</p> : null}
          </div>
          {action ? <div className={styles.action}>{action}</div> : null}
        </div>
      ) : null}
      <div className={nextBodyClassName}>{children}</div>
    </section>
  );
}
