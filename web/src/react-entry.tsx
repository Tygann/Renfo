import { GlassScene, preloadGlassEngine } from "@tygann/glasskit/react";
import "@tygann/glasskit/search-font.css";
import "@tygann/glasskit/live.css";
import "../styles/live-native-preview.css";
import { useLayoutEffect, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { SurfacePortals } from "./ui/SurfaceRegistry";
import { AppShell } from "./ui/AppShell";
import { renderStartupError } from "./features/startup-feedback";

const container = document.getElementById("renfoReactRoot");
if (!container) throw new Error("Renfo's application mount is missing.");
const root = createRoot(container);
// Dev-only material scope also covers native menus mounted through portals.
document.documentElement.dataset.gkLiveNative = appearance();
preloadGlassEngine();
function subscribeAppearance(listener: () => void) {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-effective-theme"],
  });
  return () => observer.disconnect();
}
function appearance() {
  return document.documentElement.dataset.effectiveTheme === "dark" ? "dark" : "light";
}
function RenfoGlassScene() {
  const theme = useSyncExternalStore(subscribeAppearance, appearance, appearance);
  useLayoutEffect(() => {
    document.documentElement.dataset.gkLiveNative = theme;
  }, [theme]);
  return (
    <GlassScene className="renfoGlassScene" appearance={theme}>
      <AppShell />
      <SurfacePortals />
    </GlassScene>
  );
}
// Existing platform/domain adapters bind after React's first commit. This
// avoids timing-sensitive null references and keeps one DOM owner per surface.
flushSync(() => root.render(<RenfoGlassScene />));

void import("./main.js").catch((error: unknown) => {
  console.error("Unable to start Renfo", error);
  const list = document.getElementById("list");
  if (list) renderStartupError(list);
});
