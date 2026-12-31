import { ContributionRecovery } from "../submissions/ContributionRecovery";
import { AppIcon } from "../shared/AppIcon";
import { NewFestivalBack } from "../account/HeaderActions";
import { SubmissionFields } from "../submissions/SubmissionFields";
import { SettingsPage } from "../settings/SettingsRoute";
// React owns this stable structural panel; stateful child hosts are migrated independently.

export function NewFestivalPanel() {
  return (
    <SettingsPage
      route="new-festival"
      id="settingsNewFestivalView"
      className="settingsPage"
      data-route="new-festival"
      aria-labelledby="settingsNewFestivalTitle"
    >
      <header className="settingsPageHeader">
        <NewFestivalBack />
        <p id="settingsNewFestivalTitle" className="settingsPageTitle">
          {"\n                Add New Festival\n              "}
        </p>
        <span className="settingsHeaderSpacer" aria-hidden="true" />
      </header>
      <div className="settingsPageBody">
        <ContributionRecovery prefix="newFestival" />
        <form
          id="newFestivalForm"
          className="detailEditPanel detailEditPanel--newFestival"
        >
          <p className="detailEditIntro">
            {
              "\n                  Submit a new festival for moderator review. Provide links or place\n                  details so reviewers can verify quickly.\n                "
            }
          </p>
          <div id="newFestivalPrimaryFieldSections">
            <SubmissionFields mode="create" placement="basic" />
          </div>
          <div className="detailEditSection">
            <button
              id="newFestivalAdvancedToggleBtn"
              type="button"
              className="newFestivalAdvancedToggleBtn"
              aria-expanded="false"
              aria-controls="newFestivalAdvancedSection"
            >
              {"\n                    Add More Details\n                  "}
            </button>
          </div>
          <div
            id="newFestivalAdvancedSection"
            className="newFestivalAdvancedSection"
            hidden
          >
            <div id="newFestivalAdvancedFieldSections">
              <SubmissionFields mode="create" placement="advanced" />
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
                    htmlFor="newFestivalLogoFile"
                  >
                    <span className="submissionAssetUploadLabel">{"Logo"}</span>
                    <span className="submissionAssetUploadHint">
                      {"PNG, JPG, or WEBP up to 5 MB"}
                    </span>
                  </label>
                  <input
                    id="newFestivalLogoFile"
                    className="submissionAssetUploadInput"
                    name="logoFile"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                  />
                  <div className="submissionAssetUploadControl">
                    <button type="button" className="submissionAssetPickerBtn">
                      {
                        "\n                            Choose File\n                          "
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
                    htmlFor="newFestivalMapFile"
                  >
                    <span className="submissionAssetUploadLabel">{"Festival Map"}</span>
                    <span className="submissionAssetUploadHint">
                      {"PNG, JPG, or WEBP up to 25 MB"}
                    </span>
                  </label>
                  <input
                    id="newFestivalMapFile"
                    className="submissionAssetUploadInput"
                    name="mapFile"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                  />
                  <div className="submissionAssetUploadControl">
                    <button type="button" className="submissionAssetPickerBtn">
                      {
                        "\n                            Choose File\n                          "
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
                    htmlFor="newFestivalCampFile"
                  >
                    <span className="submissionAssetUploadLabel">{"Campground Map"}</span>
                    <span className="submissionAssetUploadHint">
                      {"PNG, JPG, or WEBP up to 25 MB"}
                    </span>
                  </label>
                  <input
                    id="newFestivalCampFile"
                    className="submissionAssetUploadInput"
                    name="campFile"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                  />
                  <div className="submissionAssetUploadControl">
                    <button type="button" className="submissionAssetPickerBtn">
                      {
                        "\n                            Choose File\n                          "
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
                  htmlFor="newFestivalSubmissionNotes"
                >
                  <textarea
                    id="newFestivalSubmissionNotes"
                    name="submissionNotes"
                    rows={5}
                    maxLength={2000}
                    placeholder="Add verification links or notes for reviewers"
                  />
                </label>
              </section>
            </div>
          </div>
          <p className="detailEditHelpText">
            Submitted changes and selected files are saved in this browser for recovery
            until confirmed or discarded.
          </p>
          <div className="detailEditActions">
            <button
              id="newFestivalSubmitBtn"
              type="submit"
              className="reviewApproveBtn newFestivalSubmitBtn"
            >
              {"\n                    Submit for Review\n                  "}
            </button>
          </div>
        </form>
        <p
          id="newFestivalStatus"
          role="status"
          aria-live="polite"
          aria-atomic="true"
          hidden
        />
      </div>
    </SettingsPage>
  );
}
