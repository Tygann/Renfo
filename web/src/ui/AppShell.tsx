import { GlassButton } from "@tygann/glasskit/react";
// One stable React shell. Child controllers attach only after the first commit.
import { AvatarCropDialog } from "./shell/AvatarCropDialog";
import { FestivalSheetHost } from "./shell/FestivalSheetHost";
import { MapControls } from "./shell/MapControls";
import { MapSurface } from "./shell/MapSurface";
import { NearbyCheckInDialog } from "./shell/NearbyCheckInDialog";
import { SettingsDialog } from "./shell/SettingsDialog";

export function AppShell() {
  return (
    <>
      <GlassButton id="expandPill" type="button" aria-label="Expand list panel">
        <span className="icon" aria-hidden="true">
          <i data-lucide="panel-left-open" />
        </span>
      </GlassButton>
      <FestivalSheetHost />
      <MapSurface />
      <MapControls />
      <NearbyCheckInDialog />
      <SettingsDialog />
      <AvatarCropDialog />
      <p id="appFeedNotice" aria-live="polite" hidden />
      <p id="appToast" aria-live="polite" hidden />
    </>
  );
}
