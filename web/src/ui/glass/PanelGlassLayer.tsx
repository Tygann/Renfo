import { useShellControlsReady } from "../shell/ControlReadiness";
import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

// Original renderer, using one context with the standard WebGL major-caveat
// refusal. The visual layers sample their local toolbar, never the map or
// other glass/menu surfaces. No device probing, fingerprint or telemetry.
let rendererAllowed = true;
let rendererReady = false;
const rendererListeners = new Set<() => void>();
function disableRenderer(
  reason: "unavailable" | "slow-start" | "slow-frame" | "load-error",
) {
  if (!rendererAllowed) return;
  rendererAllowed = false;
  document.documentElement.dataset.renfoGlass = reason;
  rendererListeners.forEach((listener) => listener());
}
function subscribeRenderer(listener: () => void) {
  rendererListeners.add(listener);
  return () => {
    rendererListeners.delete(listener);
  };
}
const NoGlass = () => null;
const OriginalLayer = lazy<typeof import("./vendor-bridge.js").GlassLayer>(async () => {
  const module = await import("./vendor-bridge.js");
  const start = performance.now();
  // This is the actual shared engine, not an extra probe/context. A slow or
  // unavailable context must leave normal host drawing immediately available.
  const engine = module.getGlassEngine();
  if (!engine || performance.now() - start > 500) {
    disableRenderer(engine ? "slow-start" : "unavailable");
    return { default: NoGlass };
  }
  rendererReady = true;
  document.documentElement.dataset.renfoGlass = "supported";
  return { default: module.GlassLayer };
});
const localBackdrop =
  "#headerActions, #detailHeaderActions, .settingsPageHeader, .settingsRow--select";
const excludedSurfaces = "[data-glass-host], #optionsMenu, #detailOptionsMenu";
// Sample a bounded number of frames when the original renderer starts or
// resumes. Repeated severe frame gaps are a single-document fallback, not a
// preference or a continuous performance monitor.
let sampledEpoch = -1;
function guardFrameBudget(epoch: number) {
  if (!rendererReady || !rendererAllowed || sampledEpoch === epoch) return;
  sampledEpoch = epoch;
  let previous = performance.now(),
    count = 0,
    slow = 0;
  const frame = (now: number) => {
    if (
      !rendererAllowed ||
      document.visibilityState === "hidden" ||
      !foreground.active ||
      foreground.epoch !== epoch
    )
      return;
    const delta = now - previous;
    previous = now;
    count++;
    if (delta > 80) slow++;
    if (delta > 500 || slow >= 3) {
      disableRenderer("slow-frame");
      return;
    }
    if (count < 15) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
const quietQueries = [
  "(prefers-reduced-motion: reduce)",
  "(prefers-reduced-transparency: reduce)",
  "(forced-colors: active)",
];
function isQuiet() {
  return (
    typeof window === "undefined" ||
    quietQueries.some((query) => window.matchMedia(query).matches)
  );
}
function subscribeQuiet(listener: () => void) {
  const media = quietQueries.map((query) => window.matchMedia(query));
  media.forEach((query) => query.addEventListener("change", listener));
  return () => media.forEach((query) => query.removeEventListener("change", listener));
}
type Foreground = { active: boolean; epoch: number };
const serverForeground: Foreground = { active: false, epoch: 0 };
let foreground: Foreground =
  typeof document === "undefined"
    ? serverForeground
    : { active: document.visibilityState !== "hidden", epoch: 0 };
let pageSuspended = false;
const foregroundListeners = new Set<() => void>();
function updateForeground(active: boolean, refreshed = false) {
  if (active === foreground.active && !refreshed) return;
  foreground = { active, epoch: foreground.epoch + (active ? 1 : 0) };
  foregroundListeners.forEach((listener) => listener());
}
function onVisibility() {
  updateForeground(!pageSuspended && document.visibilityState !== "hidden");
}
function onPageHide() {
  pageSuspended = true;
  updateForeground(false);
}
function onPageShow() {
  pageSuspended = false;
  updateForeground(document.visibilityState !== "hidden", true);
}
function subscribeForeground(listener: () => void) {
  if (foregroundListeners.size === 0) {
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    onVisibility();
  }
  foregroundListeners.add(listener);
  return () => {
    foregroundListeners.delete(listener);
    if (foregroundListeners.size === 0) {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
    }
  };
}

// An optional renderer must never take the actual application down, including
// a missing lazy chunk during an old installed shell's update or unsupported GL.
class GlassBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    disableRenderer("load-error");
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Native accessible host retains every interaction. Canvas is decorative,
 * noninteractive, never live-rendered, and dropped on suspension so Safari
 * cannot restore a canvas in a different theme from the underlying panel.
 */
export function PanelGlassLayer() {
  const controlsReady = useShellControlsReady();
  const anchor = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const quiet = useSyncExternalStore(subscribeQuiet, isQuiet, () => true);
  const permitted = useSyncExternalStore(
    subscribeRenderer,
    () => rendererAllowed,
    () => false,
  );
  const page = useSyncExternalStore(
    subscribeForeground,
    () => foreground,
    () => serverForeground,
  );
  useEffect(() => {
    const host = anchor.current?.parentElement;
    if (!host?.closest(localBackdrop)) return;
    let intersects = !("IntersectionObserver" in window);
    const sync = () => setVisible(intersects && !host.closest("[hidden], [inert]"));
    const observer =
      "IntersectionObserver" in window
        ? new IntersectionObserver((entries) => {
            intersects = entries.some((entry) => entry.isIntersecting);
            sync();
          })
        : null;
    observer?.observe(host);
    // Do not keep glass rendering behind inactive/hidden panels. Observe only
    // the host's ancestor chain, not every changing festival or map DOM node.
    const visibilityObserver = new MutationObserver(sync);
    for (
      let ancestor: Element | null = host;
      ancestor;
      ancestor = ancestor.parentElement
    ) {
      visibilityObserver.observe(ancestor, {
        attributes: true,
        attributeFilter: ["hidden", "inert"],
      });
    }
    sync();
    return () => {
      observer?.disconnect();
      visibilityObserver.disconnect();
    };
  }, []);
  useEffect(() => {
    if (controlsReady && visible && page.active && !quiet && permitted) {
      // Lazy engine may not be initialized until the suspense boundary settles.
      let tries = 0;
      let handle = 0;
      const schedule = () => {
        if (rendererReady) {
          guardFrameBudget(page.epoch);
          return;
        }
        if (rendererAllowed && ++tries < 10) handle = window.setTimeout(schedule, 100);
      };
      schedule();
      return () => window.clearTimeout(handle);
    }
  }, [controlsReady, visible, page.active, page.epoch, quiet, permitted]);
  return (
    <>
      {controlsReady && visible && page.active && !quiet && permitted && (
        <GlassBoundary>
          <Suspense fallback={null}>
            <OriginalLayer
              key={page.epoch}
              material="clear"
              surface="frosted"
              backdrop={localBackdrop}
              except={excludedSurfaces}
              pull={false}
              swell={false}
              live={false}
            />
          </Suspense>
        </GlassBoundary>
      )}
      <span ref={anchor} aria-hidden="true" hidden />
    </>
  );
}
