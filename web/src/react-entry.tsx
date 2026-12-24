import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { SurfacePortals } from "./ui/SurfaceRegistry";
import { AppShell } from "./ui/AppShell";
import { renderStartupError } from "./features/startup-feedback";

const container = document.getElementById("renfoReactRoot");
if (!container) throw new Error("Renfo's application mount is missing.");
const root = createRoot(container);
// Existing platform/domain adapters bind after React's first commit. This
// avoids timing-sensitive null references and keeps one DOM owner per surface.
flushSync(() =>
  root.render(
    <>
      <AppShell />
      <SurfacePortals />
    </>,
  ),
);

void import("./main.js").catch((error: unknown) => {
  console.error("Unable to start Renfo", error);
  const list = document.getElementById("list");
  if (list) renderStartupError(list);
});
