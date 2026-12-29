import { GlassButton } from "@tygann/glasskit/react";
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
        <GlassButton
          id="settingsAuditDetailsBackBtn"
          type="button"
          className="settingsHeaderBackBtn toolbarButton toolbarButton--icon"
          aria-label="Back to Festival Monitor"
          title="Back"
        >
          <i data-lucide="chevron-left" aria-hidden="true" />
        </GlassButton>
        <p id="settingsAuditDetailsTitle" className="settingsPageTitle">
          {"Run Details"}
        </p>
      </header>
      <div className="settingsPageBody" id="settingsAuditDetailsBody" />
    </SettingsPage>
  );
}
