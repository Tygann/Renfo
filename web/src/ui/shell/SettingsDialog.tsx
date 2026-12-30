import { FriendsDialog, useSocialTitle } from "../account/Friends";
import { SettingsPagesHost, useRoute } from "../settings/SettingsRoute";
// React owns this stable structural panel; stateful child hosts are migrated independently.
import { AboutPanel } from "./AboutPanel";
import { AccountPanel } from "./AccountPanel";
import { AuditDetailsPanel } from "./AuditDetailsPanel";
import { BadgeArtworkPanel } from "./BadgeArtworkPanel";
import { BadgeDetailPanel } from "./BadgeDetailPanel";
import { MySubmissionsPanel } from "./MySubmissionsPanel";
import { NewFestivalPanel } from "./NewFestivalPanel";
import { ReviewPanel } from "./ReviewPanel";
import { SettingsHome } from "./SettingsHome";
import { WorkflowMonitorPanel } from "./WorkflowMonitorPanel";

export function SettingsDialog() {
  const route = useRoute();
  const socialTitle = useSocialTitle();
  return (
    <div id="authModal" hidden>
      <button id="authBackdrop" type="button" aria-label="Close settings" />
      <section
        id="authDialog"
        className="glassOutline"
        role="dialog"
        aria-modal="true"
        aria-label={route === "social" ? socialTitle : "Settings"}
      >
        <SettingsPagesHost>
          <SettingsHome />
          <AccountPanel />
          <FriendsDialog />
          <BadgeArtworkPanel />
          <BadgeDetailPanel />
          <AboutPanel />
          <MySubmissionsPanel />
          <NewFestivalPanel />
          <WorkflowMonitorPanel />
          <AuditDetailsPanel />
          <ReviewPanel />
        </SettingsPagesHost>
      </section>
    </div>
  );
}
