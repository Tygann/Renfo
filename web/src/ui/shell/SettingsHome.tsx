import { PanelGlassLayer } from "../glass/PanelGlassLayer";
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
        <button
          id="authCloseBtn"
          type="button"
          className="settingsHeaderCloseBtn toolbarButton toolbarButton--icon"
          aria-label="Close settings"
          title="Close"
          data-glass-host
        >
          <PanelGlassLayer />
          <i data-lucide="x" aria-hidden="true" />
        </button>
      </header>
      <div className="settingsPageBody">
        <button
          id="settingsProfileBtn"
          type="button"
          className="settingsProfileCard"
          aria-label="Open account"
        >
          <AccountAvatar kind="settings" />
          <SettingsProfileIdentity />
          <span className="settingsChevron" aria-hidden="true">
            <i data-lucide="chevron-right" />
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
                <svg viewBox="0 0 24 24" fill="none" focusable="false">
                  <path
                    fill="currentColor"
                    d="M11 13.5V6.8L8.7 9.1 7.3 7.7 12 3l4.7 4.7-1.4 1.4L13 6.8v6.7z"
                  />
                  <path
                    d={
                      "M7.5 11.5H6l-2.8 4.4V20h17.6v-4.1L18 11.5h-1.5M3.5 16h5l1.5 1.5h4l1.5-1.5h5"
                    }
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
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
                <i data-lucide="chevron-right" />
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
                <i data-lucide="plus" />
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
                <i data-lucide="chevron-right" />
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
                <svg viewBox="0 0 24 24" fill="currentColor" focusable="false">
                  <path
                    fillRule="evenodd"
                    d={
                      "M12 2.5c1.2 0 2.05.8 2.75 1.8 1.2-.2 2.4-.1 3.25.75.85.85.95 2.05.75 3.25 1 .7 1.8 1.55 1.8 2.75s-.8 2.05-1.8 2.75c.2 1.2.1 2.4-.75 3.25-.85.85-2.05.95-3.25.75-.7 1-1.55 1.8-2.75 1.8s-2.05-.8-2.75-1.8c-1.2.2-2.4.1-3.25-.75-.85-.85-.95-2.05-.75-3.25-1-.7-1.8-1.55-1.8-2.75s.8-2.05 1.8-2.75c-.2-1.2-.1-2.4.75-3.25.85-.85 2.05-.95 3.25-.75.7-1 1.55-1.8 2.75-1.8Zm0 5.1a3.45 3.45 0 1 0 0 6.9 3.45 3.45 0 0 0 0-6.9Z"
                    }
                    transform="translate(0 0.95)"
                  />
                </svg>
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
                <i data-lucide="chevron-right" />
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
                <i data-lucide="shield-check" />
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
                <i data-lucide="chevron-right" />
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
                <i data-lucide="activity" />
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
                <i data-lucide="chevron-right" />
              </span>
            </button>
          </div>
        </section>
        <section className="settingsSection">
          <p className="panelSectionTitle settingsSectionTitle">{"General"}</p>
          <div className="panelSurface settingsGroup sectionList">
            <label
              id="settingsThemeRow"
              className={
                "settingsRow panelRow panelRow--interactive sectionRow settingsRow--select"
              }
              htmlFor="themeSelect"
            >
              <span
                className="settingsRowIcon panelRowIcon sectionRowIcon"
                data-tint="graphite"
                aria-hidden="true"
              >
                <svg viewBox="0 0 24 24" fill="currentColor" focusable="false">
                  <path d="M12 3a9 9 0 1 1 0 18z" />
                  <circle
                    cx="12"
                    cy="12"
                    r="9"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  />
                </svg>
              </span>
              <span className="settingsRowCopy panelRowCopy sectionRowBody">
                <span className="settingsRowLabel panelRowLabel sectionRowTitle">
                  {"Theme"}
                </span>
              </span>
              <span className="settingsSelectWrap" data-glass-host>
                <PanelGlassLayer />
                <select id="themeSelect" aria-label="App theme">
                  <option value="system">{"System"}</option>
                  <option value="light">{"Light"}</option>
                  <option value="dark">{"Dark"}</option>
                </select>
              </span>
            </label>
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
                <i data-lucide="message-square-more" />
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
                <i data-lucide="arrow-up-right" />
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
                <i data-lucide="info" />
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
                <i data-lucide="chevron-right" />
              </span>
            </button>
          </div>
        </section>
      </div>
    </SettingsPage>
  );
}
