import type { HTMLAttributes } from "react";

import { Panel } from "@/components/ui/Panel";
import styles from "@/components/surfaces/RailSurface.module.css";

type RailSurfacePadding = "sm" | "md" | "lg";

interface RailSurfaceProps extends HTMLAttributes<HTMLDivElement> {
  padding?: RailSurfacePadding;
  scrollable?: boolean;
}

export function RailSurface({
  children,
  className,
  padding = "md",
  scrollable = false,
  ...props
}: RailSurfaceProps) {
  const nextClassName = [styles.surface, scrollable ? styles.scrollable : "", className]
    .filter(Boolean)
    .join(" ");

  return (
    <Panel className={nextClassName} padding={padding} variant="elevated" {...props}>
      {children}
    </Panel>
  );
}
