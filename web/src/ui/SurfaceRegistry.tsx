import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal, flushSync } from "react-dom";

type Surface = { host: HTMLElement; content: ReactNode };
let snapshot: readonly Surface[] = [];
const subscribers = new Set<() => void>();
function subscribe(listener: () => void) {
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
  };
}
const getSnapshot = () => snapshot;

/** Each surface owns all children of its stable, otherwise empty shell host. */
export function publishSurface(host: HTMLElement, content: ReactNode) {
  flushSync(() => {
    snapshot = [
      ...snapshot.filter((surface) => surface.host !== host),
      { host, content },
    ];
    for (const listener of subscribers) listener();
  });
}

export function SurfacePortals() {
  const surfaces = useSyncExternalStore(subscribe, getSnapshot);
  return <>{surfaces.map(({ host, content }) => createPortal(content, host, host.id))}</>;
}
