import { forwardRef } from "react";
import type { SelectHTMLAttributes } from "react";

import styles from "@/components/ui/Select.module.css";

type SelectProps = SelectHTMLAttributes<HTMLSelectElement>;

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className, ...props },
  ref,
) {
  const nextClassName = [styles.select, className].filter(Boolean).join(" ");

  return <select className={nextClassName} ref={ref} {...props} />;
});
