import type { CSSProperties } from "react";

import styles from "@/components/ui/SegmentedControl.module.css";

export interface SegmentedControlOption<T extends string = string> {
  label: string;
  value: T;
}

interface SegmentedControlProps<T extends string = string> {
  ariaLabel: string;
  className?: string;
  onChange: (value: T) => void;
  options: readonly SegmentedControlOption<T>[];
  value: T;
}

export function SegmentedControl<T extends string>({
  ariaLabel,
  className,
  onChange,
  options,
  value,
}: SegmentedControlProps<T>) {
  const nextClassName = [styles.control, className].filter(Boolean).join(" ");

  return (
    <div
      aria-label={ariaLabel}
      className={nextClassName}
      role="group"
      style={{ "--segment-count": options.length } as CSSProperties}
    >
      {options.map((option) => {
        const isActive = option.value === value;

        return (
          <button
            aria-pressed={isActive}
            className={
              isActive ? `${styles.option} ${styles.optionActive}` : styles.option
            }
            key={option.value}
            onClick={() => onChange(option.value)}
            type="button"
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
