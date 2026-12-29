import { IconToolbarButton } from "../shared/TouchToolbar";
import { StockToolbarGlyph } from "../shared/StockToolbarGlyph";
import { SettingsPage } from "../settings/SettingsRoute";
// React owns this stable structural panel; stateful child hosts are migrated independently.

export function BadgeDetailPanel() {
  return (
    <SettingsPage
      route="badge-detail"
      id="settingsBadgeDetailView"
      className="settingsPage"
      data-route="badge-detail"
      aria-labelledby="badgeDetailTitle"
    >
      <header className="settingsPageHeader">
        <IconToolbarButton
          id="badgeDetailBackBtn"
          type="button"
          toolbarClassName="settingsHeaderBackBtn"
          aria-label="Back to account"
          title="Back"
        >
          <StockToolbarGlyph name="chevron-left" />
        </IconToolbarButton>
        <p id="badgeDetailTitle" className="settingsPageTitle">
          {"Festival Badge"}
        </p>
        <span className="settingsHeaderSpacer" aria-hidden="true" />
      </header>
      <div className="settingsPageBody">
        <div id="badgeDetailHero" hidden>
          <button
            id="badgeDetailMedallion"
            className="festivalBadgeMedallion festivalBadgeMedallion--detail"
            type="button"
            aria-label="Rotate festival badge"
          />
          <p id="badgeDetailFestivalName" />
          <p id="badgeDetailYears" />
        </div>
        <section id="badgeDetailYearsCard" className="badgeDetailYears" hidden>
          <div
            id="badgeDetailYearsValue"
            className="badgeDetailYearGrid"
            role="group"
            aria-label="Attendance years"
          />
        </section>
      </div>
    </SettingsPage>
  );
}
