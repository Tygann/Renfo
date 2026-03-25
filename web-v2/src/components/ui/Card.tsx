import type { HTMLAttributes } from "react";

import styles from "@/components/ui/Card.module.css";

type CardPadding = "sm" | "md" | "lg";

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  padding?: CardPadding;
}

export function Card({
  className,
  padding = "md",
  ...props
}: CardProps) {
  const paddingClassName =
    padding === "sm" ? styles.paddingSm : padding === "lg" ? styles.paddingLg : styles.paddingMd;
  const nextClassName = [styles.card, paddingClassName, className]
    .filter(Boolean)
    .join(" ");

  return <div className={nextClassName} {...props} />;
}
