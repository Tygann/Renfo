import { ContributionRecovery } from "../submissions/ContributionRecovery";
import { AppIcon } from "../shared/AppIcon";
import { glassControlThemes } from "@tygann/glasskit/theme";
import { useTouchControls } from "../shared/ControlDensity";
import type { CSSProperties } from "react";
import { IconToolbarButton } from "../shared/TouchToolbar";
import { StockToolbarGlyph } from "../shared/StockToolbarGlyph";
import { DetailMenu } from "../detail/DetailMenu";
import { GlassButton } from "@tygann/glasskit/react";
import { PublicSchedule } from "../detail/PublicSchedule";
import { DetailAttendance } from "../detail/Attendance";
import {
  DetailLogo,
  DetailTitle,
  DetailMetadata,
  DetailScheduleValue,
  DetailActions,
  DetailAddress,
  DetailDescription,
  DetailUpdated,
} from "../detail/DetailSummary";
import { SubmissionFields } from "../submissions/SubmissionFields";
import { DetailWeatherCard } from "../detail/DetailWeather";
// React owns this stable structural panel; stateful child hosts are migrated independently.

export function FestivalDetailPanel() {
  const touch = useTouchControls();
  return (
    <div id="detailPanel" className="glassOutline" hidden>
      <div id="detailHeader">
        <div id="detailGrabber" aria-hidden="true" />
        <GlassButton
          id="detailEditCancelBtn"
          style={
            (touch
              ? glassControlThemes.bodyButton
              : glassControlThemes.desktopButton) as CSSProperties
          }
          type="button"
          className="toolbarButton toolbarButton--text toolbarButton--compact"
          hidden
        >
          {"\n              Cancel\n            "}
        </GlassButton>
        <DetailLogo header />
        <DetailTitle header />
        <p id="detailHeaderEditTitle" hidden>
          {"Edit Festival"}
        </p>
        <div id="detailHeaderActions">
          <DetailMenu />
          <IconToolbarButton
            id="detailCloseBtn"
            type="button"
            aria-label="Close festival details"
            title="Close details"
          >
            <StockToolbarGlyph name="x" />
          </IconToolbarButton>
        </div>
      </div>
      <div id="detailBody">
        <div id="detailContentView">
          <section id="detailHero">
            <div id="detailHeroLogoWrap">
              <DetailLogo />
            </div>
            <DetailTitle />
          </section>
          <DetailActions />
          <DetailMetadata />
          <section id="detailInfoCard" className="panelSurface detailCard sectionList">
            <PublicSchedule />
            <div className="detailInfoRow panelRow sectionRow">
              <span
                className="detailInfoKey panelRowIcon sectionRowIcon"
                aria-hidden="true"
                title="Hours"
              >
                <AppIcon name="clock-3" />
              </span>
              <DetailScheduleValue kind="time" />
            </div>
            <DetailAttendance />
          </section>
          <DetailWeatherCard />
          <DetailAddress />
          <div id="detailResourcesCard" hidden>
            <p className="panelSectionTitle sectionHeader detailSectionHeader">
              {"\n                  Resources\n                "}
            </p>
            <section className="panelSurface detailCard detailResourcesPanel sectionList">
              <div id="detailResources" />
            </section>
          </div>
          <div id="detailLookAroundCard" hidden>
            <section className="panelSurface detailCard detailLookAroundPanel">
              <div id="detailLookAroundViewport" />
            </section>
          </div>
          <DetailDescription />
          <section id="detailSocialCard" hidden>
            <div id="detailSocials" />
          </section>
          <DetailUpdated />
        </div>
        <section id="detailEditView" hidden>
          <ContributionRecovery prefix="detailEdit" />
          <form id="detailEditForm">
            <div id="detailEditFieldSections">
              <SubmissionFields mode="edit" />
            </div>
            <div className="detailEditSection">
              <p className="panelSectionTitle detailEditSectionTitle">{"Assets"}</p>
              <section
                className={
                  "panelSurface detailCard detailEditSectionCard detailEditSectionCard--assets"
                }
              >
                <div className="submissionAssetUploadField">
                  <label
                    className="submissionAssetUploadHeading"
                    htmlFor="detailEditLogoFile"
                  >
                    <span className="submissionAssetUploadLabel">{"Logo"}</span>
                    <span className="submissionAssetUploadHint">
                      {"PNG, JPG, or WEBP up to 5 MB"}
                    </span>
                  </label>
                  <input
                    id="detailEditLogoFile"
                    className="submissionAssetUploadInput"
                    name="logoFile"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                  />
                  <div className="submissionAssetUploadControl">
                    <button type="button" className="submissionAssetPickerBtn">
                      {
                        "\n                          Choose File\n                        "
                      }
                    </button>
                    <span className="submissionAssetUploadState" aria-live="polite">
                      {"No file selected"}
                    </span>
                  </div>
                  <div className="submissionAssetSelectionRow" hidden>
                    <button
                      type="button"
                      className="submissionAssetSelectionPreview"
                      aria-label="Preview selected logo file"
                    >
                      <span className="submissionAssetSelectionPreviewText">
                        <span className="submissionAssetSelectionPreviewLabel">
                          {"Logo"}
                        </span>
                        <span className="submissionAssetSelectionPreviewMeta">
                          {"No file selected"}
                        </span>
                      </span>
                      <span
                        className="submissionAssetSelectionPreviewChevron"
                        aria-hidden="true"
                      >
                        <AppIcon name="chevron-right" />
                      </span>
                    </button>
                    <button
                      type="button"
                      className="submissionAssetSelectionClear"
                      aria-label="Remove selected logo file"
                    >
                      <AppIcon name="x" />
                    </button>
                  </div>
                </div>
                <div className="submissionAssetUploadField">
                  <label
                    className="submissionAssetUploadHeading"
                    htmlFor="detailEditMapFile"
                  >
                    <span className="submissionAssetUploadLabel">{"Festival Map"}</span>
                    <span className="submissionAssetUploadHint">
                      {"PNG, JPG, or WEBP up to 25 MB"}
                    </span>
                  </label>
                  <input
                    id="detailEditMapFile"
                    className="submissionAssetUploadInput"
                    name="mapFile"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                  />
                  <div className="submissionAssetUploadControl">
                    <button type="button" className="submissionAssetPickerBtn">
                      {
                        "\n                          Choose File\n                        "
                      }
                    </button>
                    <span className="submissionAssetUploadState" aria-live="polite">
                      {"No file selected"}
                    </span>
                  </div>
                  <div className="submissionAssetSelectionRow" hidden>
                    <button
                      type="button"
                      className="submissionAssetSelectionPreview"
                      aria-label="Preview selected festival map file"
                    >
                      <span className="submissionAssetSelectionPreviewText">
                        <span className="submissionAssetSelectionPreviewLabel">
                          {"Festival Map"}
                        </span>
                        <span className="submissionAssetSelectionPreviewMeta">
                          {"No file selected"}
                        </span>
                      </span>
                      <span
                        className="submissionAssetSelectionPreviewChevron"
                        aria-hidden="true"
                      >
                        <AppIcon name="chevron-right" />
                      </span>
                    </button>
                    <button
                      type="button"
                      className="submissionAssetSelectionClear"
                      aria-label="Remove selected festival map file"
                    >
                      <AppIcon name="x" />
                    </button>
                  </div>
                </div>
                <div className="submissionAssetUploadField">
                  <label
                    className="submissionAssetUploadHeading"
                    htmlFor="detailEditCampFile"
                  >
                    <span className="submissionAssetUploadLabel">{"Campground Map"}</span>
                    <span className="submissionAssetUploadHint">
                      {"PNG, JPG, or WEBP up to 25 MB"}
                    </span>
                  </label>
                  <input
                    id="detailEditCampFile"
                    className="submissionAssetUploadInput"
                    name="campFile"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                  />
                  <div className="submissionAssetUploadControl">
                    <button type="button" className="submissionAssetPickerBtn">
                      {
                        "\n                          Choose File\n                        "
                      }
                    </button>
                    <span className="submissionAssetUploadState" aria-live="polite">
                      {"No file selected"}
                    </span>
                  </div>
                  <div className="submissionAssetSelectionRow" hidden>
                    <button
                      type="button"
                      className="submissionAssetSelectionPreview"
                      aria-label="Preview selected campground map file"
                    >
                      <span className="submissionAssetSelectionPreviewText">
                        <span className="submissionAssetSelectionPreviewLabel">
                          {"Campground Map"}
                        </span>
                        <span className="submissionAssetSelectionPreviewMeta">
                          {"No file selected"}
                        </span>
                      </span>
                      <span
                        className="submissionAssetSelectionPreviewChevron"
                        aria-hidden="true"
                      >
                        <AppIcon name="chevron-right" />
                      </span>
                    </button>
                    <button
                      type="button"
                      className="submissionAssetSelectionClear"
                      aria-label="Remove selected campground map file"
                    >
                      <AppIcon name="x" />
                    </button>
                  </div>
                </div>
              </section>
            </div>
            <div className="detailEditSection">
              <p className="panelSectionTitle detailEditSectionTitle">{"Review Notes"}</p>
              <section
                className={
                  "panelSurface detailCard detailEditSectionCard detailEditSectionCard--textarea"
                }
              >
                <label
                  className="detailEditStackedField"
                  htmlFor="detailEditSubmissionNotes"
                >
                  <textarea
                    id="detailEditSubmissionNotes"
                    name="submissionNotes"
                    rows={4}
                    maxLength={2000}
                    placeholder="Where did you confirm this change?"
                  />
                </label>
              </section>
            </div>
            <p
              id="detailEditStatus"
              role="status"
              aria-live="polite"
              aria-atomic="true"
              hidden
            />
            <p className="detailEditHelpText">
              Submitted changes and selected files are saved in this browser for recovery
              until confirmed or discarded.
            </p>
            <div className="detailEditActions">
              <button
                id="detailEditSubmitBtn"
                type="button"
                className="reviewApproveBtn detailEditSubmitBtn"
                hidden
              >
                {"\n                    Submit for Review\n                  "}
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
