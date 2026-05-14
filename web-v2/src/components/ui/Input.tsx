import { forwardRef } from "react";
import type { InputHTMLAttributes } from "react";

import styles from "@/components/ui/Input.module.css";

type InputProps = InputHTMLAttributes<HTMLInputElement>;

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, type = "text", ...props },
  ref,
) {
  const nextClassName = [styles.input, className].filter(Boolean).join(" ");

  return <input className={nextClassName} ref={ref} type={type} {...props} />;
});
