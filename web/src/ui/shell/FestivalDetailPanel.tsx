import { PanelGlassLayer } from "../glass/PanelGlassLayer";
import { PublicSchedule } from "../detail/PublicSchedule";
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
  return (
    <div id="detailPanel" className="glassOutline" hidden>
      <div id="detailHeader">
        <div id="detailGrabber" aria-hidden="true" />
        <button
          id="detailEditCancelBtn"
          type="button"
          className="toolbarButton toolbarButton--text toolbarButton--compact"
          hidden
        >
          {"\n              Cancel\n            "}
        </button>
        <DetailLogo header />
        <DetailTitle header />
        <p id="detailHeaderEditTitle" hidden>
          {"Edit Festival"}
        </p>
        <div id="detailHeaderActions">
          <button
            id="detailMoreBtn"
            type="button"
            className="toolbarButton toolbarButton--icon"
            aria-label="Open festival actions"
            title="Festival actions"
            data-glass-host
          >
            <PanelGlassLayer />
            <span className="icon" aria-hidden="true">
              <i data-lucide="ellipsis" />
            </span>
          </button>
          <button
            id="detailCloseBtn"
            type="button"
            className="toolbarButton toolbarButton--icon"
            aria-label="Close festival details"
            title="Close details"
            data-glass-host
          >
            <PanelGlassLayer />
            <span className="icon" aria-hidden="true">
              <i data-lucide="x" />
            </span>
          </button>
        </div>
        <div id="detailOptionsMenu" className="glassOutline" hidden>
          <button
            id="detailOptionsCheckInBtn"
            type="button"
            className="optionsRow detailOptionsCheckInBtn"
            aria-label="Check in to festival"
          >
            <span className="optionsIcon" aria-hidden="true">
              <i data-lucide="badge-check" />
            </span>
            <span className="optionsText">
              <p className="optionsTitle">{"Check In"}</p>
            </span>
          </button>
          <button
            id="detailShareBtn"
            type="button"
            className="optionsRow"
            aria-label="Share festival"
          >
            <span className="optionsIcon" aria-hidden="true">
              <i data-lucide="share-2" />
            </span>
            <span className="optionsText">
              <p className="optionsTitle">{"Share"}</p>
            </span>
          </button>
          <button
            id="detailAppleOpenBtn"
            type="button"
            className="optionsRow detailAppleOpenBtn"
            aria-label="Open in Apple Maps"
            hidden
          >
            <span className="optionsIcon" aria-hidden="true">
              <i data-lucide="map-pinned" />
            </span>
            <span className="optionsText">
              <p className="optionsTitle">{"Open in Apple Maps"}</p>
            </span>
          </button>
          <button id="detailOptionsBadgeBtn" type="button" className="optionsRow" hidden>
            <span className="optionsIcon" aria-hidden="true">
              <i data-lucide="award" />
            </span>
            <span className="optionsTitle">{"View Festival Badge"}</span>
          </button>
          <button
            id="detailOptionsEditBtn"
            type="button"
            className="optionsRow"
            aria-label="Edit festival"
          >
            <span className="optionsIcon" aria-hidden="true">
              <i data-lucide="square-pen" />
            </span>
            <span className="optionsText">
              <p className="optionsTitle">{"Edit Festival"}</p>
            </span>
          </button>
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
                <i data-lucide="clock-3" />
              </span>
              <DetailScheduleValue kind="time" />
            </div>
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
                        <i data-lucide="chevron-right" />
                      </span>
                    </button>
                    <button
                      type="button"
                      className="submissionAssetSelectionClear"
                      aria-label="Remove selected logo file"
                    >
                      <i data-lucide="x" aria-hidden="true" />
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
                        <i data-lucide="chevron-right" />
                      </span>
                    </button>
                    <button
                      type="button"
                      className="submissionAssetSelectionClear"
                      aria-label="Remove selected festival map file"
                    >
                      <i data-lucide="x" aria-hidden="true" />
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
                        <i data-lucide="chevron-right" />
                      </span>
                    </button>
                    <button
                      type="button"
                      className="submissionAssetSelectionClear"
                      aria-label="Remove selected campground map file"
                    >
                      <i data-lucide="x" aria-hidden="true" />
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
