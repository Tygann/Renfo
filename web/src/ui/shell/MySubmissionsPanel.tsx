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
        <button
          id="settingsSubmissionsBackBtn"
          type="button"
          className="settingsHeaderBackBtn toolbarButton toolbarButton--icon"
          aria-label="Back to settings"
          title="Back"
        >
          <i data-lucide="chevron-left" aria-hidden="true" />
        </button>
        <p id="settingsSubmissionsTitle" className="settingsPageTitle">
          {"\n                My Submissions\n              "}
        </p>
        <button
          id="submissionsMenuBtn"
          type="button"
          className="settingsHeaderActionBtn toolbarButton toolbarButton--icon"
          aria-label="Submission options"
          aria-expanded="false"
        >
          <i data-lucide="ellipsis" />
        </button>
        <div id="submissionsOptionsMenu" className="glassOutline" hidden>
          <button id="submissionsRefreshBtn" type="button" className="optionsRow">
            <span className="optionsIcon">
              <i data-lucide="refresh-cw" />
            </span>
            <span className="optionsText">
              <p className="optionsTitle">{"Refresh"}</p>
            </span>
          </button>
          <button id="submissionsSearchToggle" type="button" className="optionsRow">
            <span className="optionsIcon">
              <i data-lucide="search" />
            </span>
            <span className="optionsText">
              <p className="optionsTitle">{"Search Festivals"}</p>
            </span>
          </button>
        </div>
      </header>
      <div className="reviewPinnedControls">
        <div
          id="submissionsFilterTabs"
          className="segmentedControl"
          role="tablist"
          aria-label="Submission status filter"
        >
          <button
            id="submissionsFilterAllBtn"
            type="button"
            className="segmentedControlOption is-active"
            role="tab"
            aria-selected="true"
          >
            {"\n                  All\n                "}
          </button>
          <button
            id="submissionsFilterPendingBtn"
            type="button"
            className="segmentedControlOption"
            role="tab"
            aria-selected="false"
          >
            {"\n                  Pending\n                "}
          </button>
          <button
            id="submissionsFilterApprovedBtn"
            type="button"
            className="segmentedControlOption"
            role="tab"
            aria-selected="false"
          >
            {"\n                  Approved\n                "}
          </button>
          <button
            id="submissionsFilterRejectedBtn"
            type="button"
            className="segmentedControlOption"
            role="tab"
            aria-selected="false"
          >
            {"\n                  Rejected\n                "}
          </button>
        </div>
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
