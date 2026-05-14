import type { HTMLAttributes } from "react";

import styles from "@/components/ui/Card.module.css";

type CardPadding = "sm" | "md" | "lg";
type CardVariant = "material" | "elevated" | "floating";

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  padding?: CardPadding;
  variant?: CardVariant;
}

export function Card({
  className,
  padding = "md",
  variant = "elevated",
  ...props
}: CardProps) {
  const paddingClassName =
    padding === "sm"
      ? styles.paddingSm
      : padding === "lg"
        ? styles.paddingLg
        : styles.paddingMd;
  const variantClassName =
    variant === "material"
      ? styles.material
      : variant === "floating"
        ? styles.floating
        : styles.elevated;
  const nextClassName = [styles.card, paddingClassName, variantClassName, className]
    .filter(Boolean)
    .join(" ");

  return <div className={nextClassName} {...props} />;
}
