import { SettingsPage } from "../settings/SettingsRoute";
// React owns this stable structural panel; stateful child hosts are migrated independently.

export function ReviewPanel() {
  return (
    <SettingsPage
      route="review"
      id="settingsReviewView"
      className="settingsPage"
      data-route="review"
      aria-labelledby="settingsReviewTitle"
    >
      <header className="settingsPageHeader">
        <button
          id="settingsReviewBackBtn"
          type="button"
          className="settingsHeaderBackBtn toolbarButton toolbarButton--icon"
          aria-label="Back to settings"
          title="Back"
        >
          <i data-lucide="chevron-left" aria-hidden="true" />
        </button>
        <p id="settingsReviewTitle" className="settingsPageTitle">
          {"Review Submissions"}
        </p>
        <button
          id="reviewMenuBtn"
          type="button"
          className="settingsHeaderActionBtn toolbarButton toolbarButton--icon"
          aria-label="Review options"
          aria-expanded="false"
          aria-controls="reviewOptionsMenu"
          title="Review options"
        >
          <span className="icon" aria-hidden="true">
            <i data-lucide="ellipsis" />
          </span>
        </button>
        <div
          id="reviewOptionsMenu"
          className="glassOutline"
          hidden
          aria-label="Review options"
        >
          <button id="reviewRefreshBtn" type="button" className="optionsRow">
            <span className="optionsIcon" aria-hidden="true">
              <i data-lucide="refresh-cw" />
            </span>
            <span className="optionsText">
              <p className="optionsTitle">{"Refresh"}</p>
            </span>
          </button>
          <button id="reviewSearchToggle" type="button" className="optionsRow">
            <span className="optionsIcon" aria-hidden="true">
              <i data-lucide="search" />
            </span>
            <span className="optionsText">
              <p className="optionsTitle">{"Search Festivals"}</p>
            </span>
          </button>
          <button id="reviewSelectMode" type="button" className="optionsRow">
            <span className="optionsIcon" aria-hidden="true">
              <i data-lucide="circle-check" />
            </span>
            <span className="optionsText">
              <p className="optionsTitle">{"Select"}</p>
            </span>
          </button>
          <button
            id="reviewSourceMenuRow"
            type="button"
            className="optionsRow"
            aria-expanded="false"
            aria-controls="reviewSourceChoices"
          >
            <span className="optionsIcon" aria-hidden="true">
              <i data-lucide="list-filter" />
            </span>
            <span className="optionsText">
              <p className="optionsTitle">{"Submitted By"}</p>
              <p id="reviewSourceSummary" className="optionsValue">
                {"All"}
              </p>
            </span>
            <span className="optionsChevron" aria-hidden="true">
              <i data-lucide="chevron-right" />
            </span>
          </button>
          <div id="reviewSourceChoices" className="optionsChoices" hidden>
            <button
              type="button"
              className="optionChoice is-active"
              data-source="everyone"
              aria-pressed="true"
            >
              {"\n                    Everyone\n                  "}
            </button>
            <button
              type="button"
              className="optionChoice"
              data-source="bot"
              aria-pressed="false"
            >
              {"\n                    Renfo Bot\n                  "}
            </button>
            <button
              type="button"
              className="optionChoice"
              data-source="community"
              aria-pressed="false"
            >
              {"\n                    Community\n                  "}
            </button>
          </div>
          <button
            id="reviewSortMenuRow"
            type="button"
            className="optionsRow"
            aria-expanded="false"
          >
            <span className="optionsIcon">
              <i data-lucide="arrow-down-up" />
            </span>
            <span className="optionsText">
              <p className="optionsTitle">{"Sort By"}</p>
              <p id="reviewSortSummary" className="optionsValue">
                {"\n                      Newest Submitted\n                    "}
              </p>
            </span>
            <span className="optionsChevron">
              <i data-lucide="chevron-right" />
            </span>
          </button>
          <div id="reviewSortChoices" className="optionsChoices" hidden>
            <button type="button" className="optionChoice" data-sort="newest">
              {"\n                    Newest Submitted"}
            </button>
            <button type="button" className="optionChoice" data-sort="oldest">
              {"\n                    Oldest Submitted"}
            </button>
            <button type="button" className="optionChoice" data-sort="reviewed">
              {"\n                    Recently Reviewed\n                  "}
            </button>
          </div>
        </div>
      </header>
      <div className="reviewPinnedControls">
        <div
          id="reviewFilterTabs"
          className="segmentedControl"
          role="tablist"
          aria-label="Review submission filter"
        >
          <button
            id="reviewFilterAllBtn"
            type="button"
            className="segmentedControlOption"
            role="tab"
            aria-selected="false"
          >
            {"\n                  all"}
          </button>
          <button
            id="reviewFilterPendingBtn"
            type="button"
            className="segmentedControlOption is-active"
            role="tab"
            aria-selected="true"
          >
            {"\n                  pending"}
          </button>
          <button
            id="reviewFilterApprovedBtn"
            type="button"
            className="segmentedControlOption"
            role="tab"
            aria-selected="false"
          >
            {"\n                  approved"}
          </button>
          <button
            id="reviewFilterRejectedBtn"
            type="button"
            className="segmentedControlOption"
            role="tab"
            aria-selected="false"
          >
            {"\n                  rejected\n                "}
          </button>
        </div>
        <button
          id="reviewActiveSubmitter"
          type="button"
          className="reviewModeBtn reviewSubmitterChip"
          hidden
        >
          <span className="reviewSubmitterName" />
          <span aria-hidden="true">{"×"}</span>
        </button>
        <div id="reviewSearchTools" className="reviewSearchTools" hidden>
          <div className="reviewSearchField">
            <span className="reviewSearchIcon" aria-hidden="true">
              <i data-lucide="search" />
            </span>
            <input
              id="reviewFestivalSearch"
              type="search"
              aria-label="Search festival names"
              placeholder="Search festival names…"
            />
            <button
              id="reviewSearchClear"
              type="button"
              aria-label="Clear festival search"
              title="Clear search"
              hidden
            >
              <i data-lucide="x" aria-hidden="true" />
            </button>
          </div>
          <button id="reviewSearchCancel" type="button" className="reviewModeBtn">
            {"\n                  Cancel\n                "}
          </button>
          <p
            id="reviewSearchCount"
            className="submissionCardMetaNote"
            aria-live="polite"
          />
        </div>
        <div id="reviewBulkActions" className="reviewBulkActions">
          <label className="reviewSourceState">
            <select id="reviewSourceFilter" aria-label="Submission source">
              <option value="all">{"All"}</option>
            </select>
          </label>
          <div id="reviewSelectionTools" className="reviewSelectionTools" hidden>
            <label>
              <input id="reviewSelectAll" type="checkbox" />
              <span>{"Select all"}</span>
            </label>
            <button id="reviewCancelSelection" type="button" className="reviewModeBtn">
              {"\n                    Cancel\n                  "}
            </button>
          </div>
        </div>
      </div>
      <div className="settingsPageBody">
        <p id="reviewStatus" role="status" aria-live="polite" aria-atomic="true" hidden />
        <div id="reviewEmptyState" hidden>
          {"No submissions are awaiting review."}
        </div>
        <div id="reviewList" />
      </div>
      <div id="reviewApprovalBar" className="reviewApprovalBar" hidden>
        <button
          id="reviewApproveSelected"
          type="button"
          className="reviewApproveBtn"
          disabled
        >
          {"\n                Approve selected (0)\n              "}
        </button>
      </div>
    </SettingsPage>
  );
}
