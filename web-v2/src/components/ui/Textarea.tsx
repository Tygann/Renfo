import { forwardRef } from "react";
import type { TextareaHTMLAttributes } from "react";

import styles from "@/components/ui/Textarea.module.css";

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>;

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, rows = 5, ...props },
  ref,
) {
  const nextClassName = [styles.textarea, className].filter(Boolean).join(" ");

  return <textarea className={nextClassName} ref={ref} rows={rows} {...props} />;
});
