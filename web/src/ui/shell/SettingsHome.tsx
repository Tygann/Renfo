import { AppIcon } from "../shared/AppIcon";
import { IconToolbarButton } from "../shared/TouchToolbar";
import { StockToolbarGlyph } from "../shared/StockToolbarGlyph";
import { ThemePicker } from "../settings/ThemePicker";
import { SettingsPage } from "../settings/SettingsRoute";
import { AccountAvatar, SettingsProfileIdentity } from "../account/AccountPresentation";
// React owns this stable structural panel; stateful child hosts are migrated independently.

export function SettingsHome() {
  return (
    <SettingsPage
      route="settings"
      id="settingsRootView"
      className="settingsPage"
      data-route="settings"
    >
      <header className="settingsPageHeader settingsPageHeader--root">
        <p className="settingsPageTitle">{"Settings"}</p>
        <IconToolbarButton
          id="authCloseBtn"
          type="button"
          toolbarClassName="settingsHeaderCloseBtn"
          aria-label="Close settings"
          title="Close"
        >
          <StockToolbarGlyph name="x" />
        </IconToolbarButton>
      </header>
      <div className="settingsPageBody">
        <button
          id="settingsProfileBtn"
          type="button"
          className="settingsProfileCard"
          data-lg-ignore
          aria-label="Open account"
        >
          <AccountAvatar kind="settings" />
          <SettingsProfileIdentity />
          <span className="settingsChevron panelRowTrailing" aria-hidden="true">
            <AppIcon name="chevron-right" />
          </span>
        </button>
        <section id="settingsContributeSection" className="settingsSection" hidden>
          <p className="panelSectionTitle settingsSectionTitle">{"Contribute"}</p>
          <div className="panelSurface settingsGroup sectionList">
            <button
              id="settingsSubmissionsOpenBtn"
              type="button"
              className="settingsRow panelRow panelRow--interactive sectionRow"
              aria-label="Open my submissions"
            >
              <span
                className="settingsRowIcon panelRowIcon sectionRowIcon"
                data-tint="blue"
                aria-hidden="true"
              >
                <AppIcon name="submissions" weight="fill" />
              </span>
              <span className="settingsRowCopy panelRowCopy sectionRowBody">
                <span
                  id="settingsSubmissionsLabel"
                  className="settingsRowLabel panelRowLabel sectionRowTitle"
                >
                  {"My Submissions"}
                </span>
              </span>
              <span
                className="settingsChevron panelRowTrailing sectionRowTrailing"
                aria-hidden="true"
              >
                <AppIcon name="chevron-right" />
              </span>
            </button>
            <button
              id="settingsNewFestivalOpenBtn"
              type="button"
              className="settingsRow panelRow panelRow--interactive sectionRow"
              aria-label="Add new festival"
            >
              <span
                className="settingsRowIcon panelRowIcon sectionRowIcon"
                data-tint="blue"
                aria-hidden="true"
              >
                <AppIcon name="plus" weight="regular" />
              </span>
              <span className="settingsRowCopy panelRowCopy sectionRowBody">
                <span
                  id="settingsNewFestivalLabel"
                  className="settingsRowLabel panelRowLabel sectionRowTitle"
                >
                  {"Add New Festival"}
                </span>
              </span>
              <span
                className="settingsChevron panelRowTrailing sectionRowTrailing"
                aria-hidden="true"
              >
                <AppIcon name="chevron-right" />
              </span>
            </button>
          </div>
        </section>
        <section id="settingsBadgeGallerySection" className="settingsSection" hidden>
          <p className="panelSectionTitle settingsSectionTitle">{"Development"}</p>
          <div className="panelSurface settingsGroup sectionList">
            <button
              id="settingsBadgeGalleryBtn"
              type="button"
              className="settingsRow panelRow panelRow--interactive sectionRow"
            >
              <span
                className="settingsRowIcon panelRowIcon sectionRowIcon"
                aria-hidden="true"
              >
                <AppIcon name="badge-gallery" weight="fill" />
              </span>
              <span className="settingsRowCopy panelRowCopy sectionRowBody">
                <span className="settingsRowLabel panelRowLabel sectionRowTitle">
                  {"Badge Gallery"}
                </span>
              </span>
              <span
                className="settingsChevron panelRowTrailing sectionRowTrailing"
                aria-hidden="true"
              >
                <AppIcon name="chevron-right" />
              </span>
            </button>
          </div>
        </section>
        <section id="settingsReviewSection" className="settingsSection" hidden>
          <p className="panelSectionTitle settingsSectionTitle">{"Moderation"}</p>
          <div className="panelSurface settingsGroup sectionList">
            <button
              id="settingsReviewOpenBtn"
              type="button"
              className="settingsRow panelRow panelRow--interactive sectionRow"
              aria-label="Review submissions"
            >
              <span
                className="settingsRowIcon panelRowIcon sectionRowIcon"
                data-tint="green"
                aria-hidden="true"
              >
                <AppIcon name="shield-check" weight="fill" />
              </span>
              <span className="settingsRowCopy panelRowCopy sectionRowBody">
                <span className="settingsRowLabel panelRowLabel sectionRowTitle">
                  {"Review Submissions"}
                </span>
              </span>
              <span id="settingsReviewPendingCount" className="settingsRowCount">
                {"0"}
              </span>
              <span
                className="settingsChevron panelRowTrailing sectionRowTrailing"
                aria-hidden="true"
              >
                <AppIcon name="chevron-right" />
              </span>
            </button>
            <button
              id="settingsMonitorOpenBtn"
              type="button"
              className="settingsRow panelRow panelRow--interactive sectionRow"
            >
              <span
                className="settingsRowIcon panelRowIcon sectionRowIcon"
                data-tint="green"
                aria-hidden="true"
              >
                <AppIcon name="activity" weight="regular" />
              </span>
              <span className="settingsRowCopy panelRowCopy sectionRowBody">
                <span className="settingsRowLabel panelRowLabel sectionRowTitle">
                  {"Festival Monitor"}
                </span>
              </span>
              <span
                className="settingsChevron panelRowTrailing sectionRowTrailing"
                aria-hidden="true"
              >
                <AppIcon name="chevron-right" />
              </span>
            </button>
          </div>
        </section>
        <section className="settingsSection">
          <p className="panelSectionTitle settingsSectionTitle">{"General"}</p>
          <div className="panelSurface settingsGroup sectionList">
            <ThemePicker />
            <a
              id="settingsSupportBtn"
              href="mailto:support@renfo.app"
              target="_blank"
              rel="noopener noreferrer"
              className="settingsRow panelRow panelRow--interactive sectionRow"
              aria-label="Contact support by email"
            >
              <span
                className="settingsRowIcon panelRowIcon sectionRowIcon"
                data-tint="purple"
                aria-hidden="true"
              >
                <AppIcon name="message-square-more" weight="fill" />
              </span>
              <span className="settingsRowCopy panelRowCopy sectionRowBody">
                <span className="settingsRowLabel panelRowLabel sectionRowTitle">
                  {"Contact Support"}
                </span>
              </span>
              <span
                className="settingsChevron panelRowTrailing sectionRowTrailing"
                aria-hidden="true"
              >
                <AppIcon name="arrow-up-right" />
              </span>
            </a>
            <button
              id="settingsAboutBtn"
              type="button"
              className="settingsRow panelRow panelRow--interactive sectionRow"
              aria-label="Open about"
            >
              <span
                className="settingsRowIcon panelRowIcon sectionRowIcon"
                aria-hidden="true"
              >
                <AppIcon name="info" weight="fill" />
              </span>
              <span className="settingsRowCopy panelRowCopy sectionRowBody">
                <span className="settingsRowLabel panelRowLabel sectionRowTitle">
                  {"About"}
                </span>
              </span>
              <span
                className="settingsChevron panelRowTrailing sectionRowTrailing"
                aria-hidden="true"
              >
                <AppIcon name="chevron-right" />
              </span>
            </button>
          </div>
        </section>
      </div>
    </SettingsPage>
  );
}
