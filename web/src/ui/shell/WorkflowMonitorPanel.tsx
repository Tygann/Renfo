import { AppIcon } from "../shared/AppIcon";
import { IconToolbarButton } from "../shared/TouchToolbar";
import { StockToolbarGlyph } from "../shared/StockToolbarGlyph";
import { MonitorActiveBody } from "../monitor/Active";
import { MonitorHistory } from "../monitor/History";
import { SettingsPage } from "../settings/SettingsRoute";
// React owns this stable structural panel; stateful child hosts are migrated independently.

export function WorkflowMonitorPanel() {
  return (
    <SettingsPage
      route="monitor"
      id="settingsMonitorView"
      className="settingsPage"
      aria-labelledby="settingsMonitorTitle"
    >
      <header className="settingsPageHeader">
        <IconToolbarButton
          id="settingsMonitorBackBtn"
          type="button"
          toolbarClassName="settingsHeaderBackBtn"
          aria-label="Back to settings"
          title="Back"
        >
          <StockToolbarGlyph name="chevron-left" />
        </IconToolbarButton>
        <p id="settingsMonitorTitle" className="settingsPageTitle">
          {"Festival Monitor"}
        </p>
      </header>
      <div className="settingsPageBody">
        <section className="settingsSection">
          <p className="panelSectionTitle settingsSectionTitle">{"Monitoring"}</p>
          <div className="panelSurface settingsGroup sectionList">
            <button
              id="reviewRunRoutine"
              type="button"
              className={
                "settingsRow panelRow panelRow--interactive sectionRow sectionRowMultiline monitorPrimaryRow"
              }
            >
              <span
                className="settingsRowIcon panelRowIcon sectionRowIcon"
                data-tint="green"
                aria-hidden="true"
              >
                <AppIcon name="activity" weight="fill" />
              </span>
              <span className="settingsRowCopy panelRowCopy sectionRowBody">
                <span className="sectionRowTitle">{"Run Routine Monitor"}</span>
                <span className="sectionRowMeta">
                  {"Check existing festivals and look for new ones"}
                </span>
              </span>
            </button>
          </div>
          <p
            id="reviewRunRoutineStatus"
            className="settingsSectionFootnote"
            role="status"
          />
          <details className="panelSurface settingsGroup sectionList monitorDisclosure">
            <summary className="panelRow panelRow--interactive sectionRow">
              <span className="panelRowCopy sectionRowBody">
                <span className="sectionRowTitle">{"Run a Specific Task"}</span>
              </span>
              <span className="panelRowTrailing sectionRowTrailing" aria-hidden="true">
                <span className="sectionDisclosureIndicator">
                  <AppIcon name="chevron-right" />
                </span>
              </span>
            </summary>
            <div className="sectionList">
              <button
                id="reviewRunMonitor"
                type="button"
                className={
                  "settingsRow panelRow panelRow--interactive sectionRow sectionRowMultiline"
                }
              >
                <span
                  className="settingsRowIcon panelRowIcon sectionRowIcon"
                  data-tint="blue"
                  aria-hidden="true"
                >
                  <AppIcon name="calendar-search" weight="fill" />
                </span>
                <span className="settingsRowCopy panelRowCopy sectionRowBody">
                  <span className="settingsRowLabel panelRowLabel sectionRowTitle">
                    {"Check Existing Festivals"}
                  </span>
                  <span className="sectionRowMeta">
                    {"Check due sources for festivals in Renfo"}
                  </span>
                </span>
              </button>
              <button
                id="reviewRunDiscovery"
                type="button"
                className={
                  "settingsRow panelRow panelRow--interactive sectionRow sectionRowMultiline"
                }
              >
                <span
                  className="settingsRowIcon panelRowIcon sectionRowIcon"
                  data-tint="blue"
                  aria-hidden="true"
                >
                  <AppIcon name="compass" weight="fill" />
                </span>
                <span className="settingsRowCopy panelRowCopy sectionRowBody">
                  <span className="settingsRowLabel panelRowLabel sectionRowTitle">
                    {"Find New Festivals"}
                  </span>
                  <span className="sectionRowMeta">
                    {"Look for festivals missing from Renfo"}
                  </span>
                </span>
              </button>
              <button
                id="reviewMonitorAuditHandoff"
                type="button"
                className={
                  "settingsRow panelRow panelRow--interactive sectionRow sectionRowMultiline"
                }
                disabled
              >
                <span className="panelRowIcon sectionRowIcon" aria-hidden="true">
                  <AppIcon name="clipboard-list" />
                </span>
                <span className="panelRowCopy sectionRowBody">
                  <span id="reviewMonitorAuditTaskTitle" className="sectionRowTitle">
                    {"Audit Full Catalog"}
                  </span>
                  <span id="reviewMonitorAuditTaskMeta" className="sectionRowMeta">
                    {"Review schedules and listing details in Codex Cloud"}
                  </span>
                </span>
                <span className="panelRowTrailing sectionRowTrailing" aria-hidden="true">
                  <AppIcon name="chevron-right" />
                </span>
              </button>
            </div>
            <div
              id="reviewMonitorAuditPromptPanel"
              className="panelSurface sectionContent"
              hidden
            >
              <label htmlFor="reviewMonitorAuditPrompt">
                {"Paste this prompt into the Renfo Cloud environment."}
              </label>
              <textarea id="reviewMonitorAuditPrompt" rows={4} readOnly />
              <button
                id="reviewMonitorAuditCopy"
                type="button"
                className="toolbarButton toolbarButton--compact"
              >
                {"\n                      Copy Prompt\n                    "}
              </button>
              <a
                href="https://chatgpt.com/codex/cloud"
                target="_blank"
                rel="noopener noreferrer"
                className="toolbarButton toolbarButton--compact toolbarButton--primary"
              >
                {"Open Codex"}
              </a>
              <span id="reviewMonitorAuditCopyStatus" role="status" />
            </div>
          </details>
        </section>
        <section id="reviewMonitorRecentRuns" className="settingsSection">
          <p className="panelSectionTitle settingsSectionTitle">{"Recent Runs"}</p>
          <MonitorHistory>
            <div id="reviewMonitorPanel" hidden>
              <MonitorActiveBody />
            </div>
          </MonitorHistory>
        </section>
        <section id="monitorScheduleSection" className="settingsSection" hidden>
          <p className="panelSectionTitle settingsSectionTitle">{"Scheduling"}</p>
          <div className="panelSurface settingsGroup sectionList">
            <label
              className="settingsRow panelRow sectionRow fieldRow--toggle"
              htmlFor="monitorScheduleToggle"
            >
              <span
                className="settingsRowIcon panelRowIcon sectionRowIcon"
                data-tint="orange"
                aria-hidden="true"
              >
                <AppIcon name="calendar-clock" weight="fill" />
              </span>
              <span className="settingsRowCopy panelRowCopy sectionRowBody">
                <span className="settingsRowLabel panelRowLabel sectionRowTitle">
                  {"Schedule Existing Festival Checks"}
                </span>
              </span>
              <input
                id="monitorScheduleToggle"
                className="fieldRowToggleInput"
                type="checkbox"
                role="switch"
                disabled
              />
            </label>
          </div>
          <p id="monitorScheduleStatus" className="monitorScheduleStatus" role="status" />
        </section>
      </div>
    </SettingsPage>
  );
}
