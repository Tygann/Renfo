import { useSyncExternalStore } from "react";
import { glassControlGlyphSizes } from "@tygann/glasskit/theme";

// Narrow layouts (including desktop zoom) and coarse touch input keep
// the larger stock targets. Unfolded Duo is covered by the coarse pointer.
const query = "(pointer: coarse), (max-width: 640px)";
const read = () => typeof window === "undefined" || window.matchMedia(query).matches;
const subscribe = (listener: () => void) => {
  const media = window.matchMedia(query);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
};
export function useTouchControls() {
  return useSyncExternalStore(subscribe, read, () => true);
}
export function useToolbarGlyphSize() {
  return useTouchControls()
    ? glassControlGlyphSizes.touchToolbar
    : glassControlGlyphSizes.compactToolbar;
}
