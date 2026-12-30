import { useSyncExternalStore, type ComponentPropsWithoutRef } from "react";
import { flushSync } from "react-dom";
export type SettingsRoute =
  | "settings"
  | "account"
  | "social"
  | "badge-detail"
  | "badge-gallery"
  | "about"
  | "submissions"
  | "new-festival"
  | "review"
  | "monitor"
  | "audit-details";
let route: SettingsRoute = "settings";
let activated = false;
const subscribers = new Set<() => void>();
const subscribe = (listener: () => void) => {
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
  };
};
export function publishSettingsRoute(next: SettingsRoute) {
  flushSync(() => {
    route = next;
    activated = true;
    for (const listener of subscribers) listener();
  });
}
export function useRoute() {
  return useSyncExternalStore(
    subscribe,
    () => route,
    () => "settings",
  );
}
export function SettingsPage({
  route: panelRoute,
  children,
  ...props
}: ComponentPropsWithoutRef<"section"> & { route: SettingsRoute }) {
  const selected = useRoute();
  return (
    <section {...props} hidden={selected !== panelRoute}>
      {children}
    </section>
  );
}
export function SettingsPagesHost({ children }: { children: React.ReactNode }) {
  const selected = useRoute();
  // Preserve the first-load markup and the live route attribute used by CSS.
  const active = useSyncExternalStore(
    subscribe,
    () => activated,
    () => false,
  );
  return (
    <div id="settingsPages" data-route={active ? selected : undefined}>
      {children}
    </div>
  );
}
