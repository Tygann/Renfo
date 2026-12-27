// One stable React shell. Child controllers attach only after the first commit.
import { FriendsDialog } from "./account/Friends";
import { AvatarCropDialog } from "./shell/AvatarCropDialog";
import { FestivalSheetHost } from "./shell/FestivalSheetHost";
import { MapControls } from "./shell/MapControls";
import { MapSurface } from "./shell/MapSurface";
import { NearbyCheckInDialog } from "./shell/NearbyCheckInDialog";
import { SettingsDialog } from "./shell/SettingsDialog";

export function AppShell() {
  return (
    <>
      <button id="expandPill" type="button" aria-label="Expand list panel">
        <span className="icon" aria-hidden="true">
          <i data-lucide="panel-left-open" />
        </span>
      </button>
      <FestivalSheetHost />
      <MapSurface />
      <MapControls />
      <NearbyCheckInDialog />
      <SettingsDialog />
      <AvatarCropDialog />
      <FriendsDialog />
      <p id="appFeedNotice" aria-live="polite" hidden />
      <p id="appToast" aria-live="polite" hidden />
    </>
  );
}
