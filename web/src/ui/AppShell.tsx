import { IconToolbarButton } from "./shared/TouchToolbar";
import { StockToolbarGlyph } from "./shared/StockToolbarGlyph";
// One stable React shell. Child controllers attach only after the first commit.
import { AvatarCropDialog } from "./shell/AvatarCropDialog";
import { FestivalCardDialog } from "./detail/FestivalCardDialog";
import { FestivalSheetHost } from "./shell/FestivalSheetHost";
import { MapControls } from "./shell/MapControls";
import { MapSurface } from "./shell/MapSurface";
import { NearbyCheckInDialog } from "./shell/NearbyCheckInDialog";
import { SettingsDialog } from "./shell/SettingsDialog";

export function AppShell() {
  return (
    <>
      <IconToolbarButton
        toolbarClassName="expandToolbar"
        id="expandPill"
        type="button"
        aria-label="Expand list panel"
      >
        <StockToolbarGlyph name="panel-left-open" />
      </IconToolbarButton>
      <FestivalSheetHost />
      <FestivalCardDialog />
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
