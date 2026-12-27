import { useLayoutEffect, useRef } from "react";
import { installMapHost } from "../map/MapLifecycle";
export function MapSurface() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (ref.current) return installMapHost(ref.current);
  }, []);
  return <div id="map" ref={ref} />;
}
