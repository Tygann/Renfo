import { AppIcon } from "../shared/AppIcon";
import { QueueMenu } from "../submissions/QueueMenu";
import { StatusFilter } from "../submissions/StatusFilter";
import { IconToolbarButton } from "../shared/TouchToolbar";
import { StockToolbarGlyph } from "../shared/StockToolbarGlyph";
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
        <IconToolbarButton
          id="settingsReviewBackBtn"
          type="button"
          toolbarClassName="settingsHeaderBackBtn"
          aria-label="Back to settings"
          title="Back"
        >
          <StockToolbarGlyph name="chevron-left" />
        </IconToolbarButton>
        <p id="settingsReviewTitle" className="settingsPageTitle">
          {"Review Submissions"}
        </p>
        <QueueMenu kind="review" />
      </header>
      <div className="reviewPinnedControls">
        <StatusFilter kind="review" />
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
              <AppIcon name="search" />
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
              <AppIcon name="x" />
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
