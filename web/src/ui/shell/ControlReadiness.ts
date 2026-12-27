import { useSyncExternalStore } from "react";
let ready = false;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function publishShellControlsReady() {
  if (ready) return;
  ready = true;
  listeners.forEach((listener) => listener());
}
export function useShellControlsReady() {
  return useSyncExternalStore(
    subscribe,
    () => ready,
    () => false,
  );
}
