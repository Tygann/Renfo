import { IconToolbarButton } from "../shared/TouchToolbar";
import { StockToolbarGlyph } from "../shared/StockToolbarGlyph";
import { SettingsPage } from "../settings/SettingsRoute";
// React owns this stable structural panel; stateful child hosts are migrated independently.

export function BadgeArtworkPanel() {
  return (
    <SettingsPage
      route="badge-gallery"
      id="settingsBadgeGalleryView"
      className="settingsPage"
      data-route="badge-gallery"
      aria-labelledby="badgeGalleryTitle"
    >
      <header className="settingsPageHeader">
        <IconToolbarButton
          id="badgeGalleryBackBtn"
          type="button"
          toolbarClassName="settingsHeaderBackBtn"
          aria-label="Back to settings"
        >
          <StockToolbarGlyph name="chevron-left" />
        </IconToolbarButton>
        <p id="badgeGalleryTitle" className="settingsPageTitle">
          {"Badge Gallery"}
        </p>
        <span className="settingsHeaderSpacer" aria-hidden="true" />
      </header>
      <div className="settingsPageBody">
        <p>{"Preview available festival artwork. Viewing a badge does not earn it."}</p>
        <div id="badgeGalleryGrid" className="accountBadgesGrid" />
        <p id="badgeGalleryEmpty" role="status" hidden />
      </div>
    </SettingsPage>
  );
}
