import type { ButtonHTMLAttributes } from "react";

import styles from "@/components/ui/Button.module.css";

type ButtonVariant = "primary" | "secondary" | "subtle" | "ghost";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

export function Button({
  className,
  variant = "secondary",
  type = "button",
  ...props
}: ButtonProps) {
  const nextClassName = [styles.button, styles[variant], className]
    .filter(Boolean)
    .join(" ");

  return <button className={nextClassName} type={type} {...props} />;
}
