import type { ButtonHTMLAttributes } from "react";

import styles from "@/components/ui/Button.module.css";

type ButtonVariant = "primary" | "secondary" | "ghost";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

export function Button({
  className,
  variant = "secondary",
  type = "button",
  ...props
}: ButtonProps) {
  const variantClassName =
    variant === "primary"
      ? styles.primary
      : variant === "ghost"
        ? styles.ghost
        : styles.secondary;
  const nextClassName = className
    ? `${styles.button} ${variantClassName} ${className}`
    : `${styles.button} ${variantClassName}`;

  return <button className={nextClassName} type={type} {...props} />;
}
