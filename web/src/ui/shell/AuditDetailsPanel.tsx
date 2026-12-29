import { IconToolbarButton } from "../shared/TouchToolbar";
import { StockToolbarGlyph } from "../shared/StockToolbarGlyph";
import { SettingsPage } from "../settings/SettingsRoute";
// React owns this stable structural panel; stateful child hosts are migrated independently.

export function AuditDetailsPanel() {
  return (
    <SettingsPage
      route="audit-details"
      id="settingsAuditDetailsView"
      className="settingsPage"
      aria-labelledby="settingsAuditDetailsTitle"
    >
      <header className="settingsPageHeader">
        <IconToolbarButton
          id="settingsAuditDetailsBackBtn"
          type="button"
          toolbarClassName="settingsHeaderBackBtn"
          aria-label="Back to Festival Monitor"
          title="Back"
        >
          <StockToolbarGlyph name="chevron-left" />
        </IconToolbarButton>
        <p id="settingsAuditDetailsTitle" className="settingsPageTitle">
          {"Run Details"}
        </p>
      </header>
      <div className="settingsPageBody" id="settingsAuditDetailsBody" />
    </SettingsPage>
  );
}
