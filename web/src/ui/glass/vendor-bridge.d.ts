import type { ComponentType } from "react";
export const GlassLayer: ComponentType<{
  material?: "clear" | "tinted";
  surface?: "hybrid" | "frosted" | "liquid" | "clear";
  backdrop?: string;
  except?: string;
  pull?: boolean;
  swell?: boolean;
  live?: boolean;
}>;

export function getGlassEngine(): unknown | null;
