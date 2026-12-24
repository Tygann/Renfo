import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
type State = {
  hidden: boolean;
  style: "standard" | "hybrid" | "satellite";
  tracking: boolean;
  checkingIn: boolean;
};
const initial: State = {
  hidden: true,
  style: "standard",
  tracking: false,
  checkingIn: false,
};
let state = initial;
const subscribers = new Set<() => void>();
const subscribe = (listener: () => void) => {
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
  };
};
export const useMapControlState = () =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => initial,
  );
export function updateMapControls(patch: Partial<State>) {
  if (Object.entries(patch).every(([key, value]) => state[key as keyof State] === value))
    return;
  flushSync(() => {
    state = { ...state, ...patch };
    for (const listener of subscribers) listener();
  });
}
type Actions = {
  checkIn: () => void;
  toggleStyle: () => void;
  toggleLocation: () => void;
};
const noop = () => {};
let actions: Actions = { checkIn: noop, toggleStyle: noop, toggleLocation: noop };
export function bindMapControls(next: Actions) {
  actions = next;
}
export function invokeMapControl(action: keyof Actions) {
  actions[action]();
}
