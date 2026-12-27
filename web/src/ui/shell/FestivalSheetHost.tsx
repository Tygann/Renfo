import { useLayoutEffect, useRef } from "react";
import { installSheetHost } from "../map/SheetLifecycle";
// React owns this stable structural panel; stateful child hosts are migrated independently.
import { FestivalDetailPanel } from "./FestivalDetailPanel";
import { FestivalListPanel } from "./FestivalListPanel";

export function FestivalSheetHost() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (ref.current) return installSheetHost(ref.current);
  }, []);
  return (
    <div id="mobileSheetHost" ref={ref}>
      <div id="mobileSheetShell" className="glassOutline">
        <FestivalListPanel />
        <FestivalDetailPanel />
      </div>
    </div>
  );
}
