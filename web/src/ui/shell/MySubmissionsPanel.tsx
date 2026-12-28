import { QueueMenu } from "../submissions/QueueMenu";
import { StatusFilter } from "../submissions/StatusFilter";
import { GlassButton } from "@tygann/glasskit/react";
import { SettingsPage } from "../settings/SettingsRoute";
// React owns this stable structural panel; stateful child hosts are migrated independently.

export function MySubmissionsPanel() {
  return (
    <SettingsPage
      route="submissions"
      id="settingsSubmissionsView"
      className="settingsPage"
      data-route="submissions"
      aria-labelledby="settingsSubmissionsTitle"
    >
      <header className="settingsPageHeader">
        <GlassButton
          id="settingsSubmissionsBackBtn"
          type="button"
          className="settingsHeaderBackBtn toolbarButton toolbarButton--icon"
          aria-label="Back to settings"
          title="Back"
        >
          <i data-lucide="chevron-left" aria-hidden="true" />
        </GlassButton>
        <p id="settingsSubmissionsTitle" className="settingsPageTitle">
          {"\n                My Submissions\n              "}
        </p>
        <QueueMenu kind="submissions" />
      </header>
      <div className="reviewPinnedControls">
        <StatusFilter kind="submissions" />
        <div id="submissionsSearchTools" className="reviewSearchTools" hidden>
          <div className="searchBar">
            <input
              id="submissionsFestivalSearch"
              type="search"
              aria-label="Search festival names"
              placeholder="Search festival names…"
            />
            <button
              id="submissionsSearchClear"
              type="button"
              aria-label="Clear festival search"
              hidden
            />
          </div>
          <button id="submissionsSearchCancel" className="reviewModeBtn" type="button">
            {"\n                  Cancel\n                "}
          </button>
        </div>
        <p id="submissionsSearchCount" className="submissionCardMetaNote" hidden />
      </div>
      <div className="settingsPageBody">
        <p
          id="submissionsStatus"
          role="status"
          aria-live="polite"
          aria-atomic="true"
          hidden
        />
        <div id="submissionsEmptyState" hidden>
          {"No submissions yet."}
        </div>
        <div id="submissionsList" />
      </div>
    </SettingsPage>
  );
}
