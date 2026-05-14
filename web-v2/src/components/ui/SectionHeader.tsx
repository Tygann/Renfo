import type { HTMLAttributes, ReactNode } from "react";

import styles from "@/components/ui/SectionHeader.module.css";

type SectionHeaderTitleTag = "h1" | "h2" | "h3";
type SectionHeaderSize = "default" | "hero";

interface SectionHeaderProps extends HTMLAttributes<HTMLDivElement> {
  title: string;
  description?: ReactNode;
  eyebrow?: string;
  action?: ReactNode;
  titleAs?: SectionHeaderTitleTag;
  size?: SectionHeaderSize;
}

export function SectionHeader({
  action,
  className,
  description,
  eyebrow,
  size = "default",
  title,
  titleAs = "h2",
  ...props
}: SectionHeaderProps) {
  const TitleTag = titleAs;
  const nextClassName = [
    styles.header,
    size === "hero" ? styles.hero : styles.default,
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={nextClassName} {...props}>
      <div className={styles.copy}>
        {eyebrow ? <span className={styles.eyebrow}>{eyebrow}</span> : null}
        <TitleTag className={styles.title}>{title}</TitleTag>
        {description ? <p className={styles.description}>{description}</p> : null}
      </div>
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  );
}
