import { escapeHtml } from "./editing.js";
import { getSubmissionSections, SUBMISSION_MODES } from "./festival-submission-schema.js";
import {
  formatReviewFieldLabel,
  formatReviewFieldValue,
  getOrderedReviewEntries,
} from "./review.js";
import {
  formatSubmissionAssetBytes,
  formatSubmissionAssetStatusLabel,
  getSubmissionAssetLabel,
} from "./submission-assets.js";

const SUBMISSION_CARD_SECTION_DEFINITIONS = getSubmissionSections(
  SUBMISSION_MODES.review,
);

const SUBMISSION_CARD_SECTION_BY_FIELD = new Map(
  SUBMISSION_CARD_SECTION_DEFINITIONS.flatMap((section) =>
    section.fields.map((fieldName) => [fieldName, section.id]),
  ),
);

function formatSubmissionCardFieldLabel(fieldName) {
  const labels = {
    name: "Name",
    abbreviation: "Abbreviation",
    dateBegin: "Start Date",
    dateEnd: "End Date",
    timeBegin: "Start Time",
    timeEnd: "End Time",
    attendance: "Attendance",
    established: "Established",
    discontinued: "Discontinued",
    address: "Street",
    city: "City",
    state: "State",
    zip: "ZIP",
    tickets: "Tickets",
    lostAndFound: "Lost & Found",
    placeId: "Apple Place ID",
    latitude: "Latitude",
    longitude: "Longitude",
  };

  return labels[fieldName] ?? formatReviewFieldLabel(fieldName);
}

function getSubmissionCardSections(proposedChanges) {
  const sections = SUBMISSION_CARD_SECTION_DEFINITIONS.map((section) => ({
    ...section,
    entries: [],
  }));
  const sectionMap = new Map(sections.map((section) => [section.id, section]));
  const additionalSection = {
    id: "additional",
    title: "Additional Details",
    kind: "fields",
    entries: [],
  };

  for (const [fieldName, value] of getOrderedReviewEntries(proposedChanges)) {
    const sectionId = SUBMISSION_CARD_SECTION_BY_FIELD.get(fieldName);
    if (!sectionId) {
      additionalSection.entries.push([fieldName, value]);
      continue;
    }
    sectionMap.get(sectionId)?.entries.push([fieldName, value]);
  }

  return [
    ...sections.filter((section) => section.entries.length > 0),
    ...(additionalSection.entries.length ? [additionalSection] : []),
  ];
}

function buildSubmissionFieldSectionMarkup(title, entries) {
  if (!Array.isArray(entries) || entries.length === 0) return "";

  const rowsMarkup = entries
    .map(
      ([fieldName, value]) => `
        <div class="reviewField fieldRow fieldRow--static">
          <span class="reviewFieldLabel fieldRowLabel">${escapeHtml(formatSubmissionCardFieldLabel(fieldName))}</span>
          <p class="reviewFieldValue fieldRowValue">${escapeHtml(formatReviewFieldValue(value))}</p>
        </div>
      `,
    )
    .join("");

  return `
    <section class="detailEditSection submissionCardSection">
      <p class="panelSectionTitle detailEditSectionTitle">${escapeHtml(title)}</p>
      <section class="panelSurface detailCard detailEditSectionCard sectionList">
        ${rowsMarkup}
      </section>
    </section>
  `;
}

function buildSubmissionContentSectionMarkup(title, text, extraClass = "") {
  const normalizedText = String(text ?? "").trim();
  if (!normalizedText) return "";

  const className = ["detailEditSection", "submissionCardSection", extraClass]
    .filter(Boolean)
    .join(" ");

  return `
    <section class="${className}">
      <p class="panelSectionTitle detailEditSectionTitle">${escapeHtml(title)}</p>
      <section class="panelSurface detailCard sectionContent">
        <p class="sectionContentText submissionCardTextBody">${escapeHtml(normalizedText)}</p>
      </section>
    </section>
  `;
}

function formatSubmissionAssetPreviewKind(asset) {
  const contentType = String(asset?.contentType ?? "")
    .trim()
    .toLowerCase();
  if (contentType === "image/png") return "PNG";
  if (contentType === "image/jpeg") return "JPG";
  if (contentType === "image/webp") return "WEBP";

  const filename = String(asset?.originalFilename ?? "")
    .trim()
    .toLowerCase();
  const extensionMatch = filename.match(/\.([a-z0-9]+)$/);
  if (!extensionMatch) return "";

  const normalizedExtension = extensionMatch[1];
  if (normalizedExtension === "jpeg") return "JPG";
  return normalizedExtension.toUpperCase();
}

function formatSubmissionAssetPreviewMeta(asset) {
  const parts = [
    formatSubmissionAssetStatusLabel(asset?.status),
    formatSubmissionAssetBytes(asset?.byteSize),
    formatSubmissionAssetPreviewKind(asset),
  ].filter(Boolean);

  return parts.join(" - ") || "Preview";
}

function getSubmissionStatusBadgeVariant(status) {
  switch (
    String(status ?? "")
      .trim()
      .toLowerCase()
  ) {
    case "pending":
      return "badge--warning";
    case "approved":
      return "badge--success";
    case "rejected":
      return "badge--danger";
    case "withdrawn":
      return "badge--info";
    default:
      return "badge--neutral";
  }
}

function buildSubmissionAssetSectionMarkup(submission) {
  const assets = Array.isArray(submission?.assets) ? submission.assets : [];
  if (!assets.length) return "";

  const rowsMarkup = assets
    .map((asset, index) => {
      const assetLabel = getSubmissionAssetLabel(asset?.assetType);
      const assetMeta = formatSubmissionAssetPreviewMeta(asset);

      return `
        <button
          type="button"
          class="submissionAssetRow fieldRow fieldRow--static fieldRowButton"
          data-asset-index="${escapeHtml(String(index))}"
          aria-label="Open ${escapeHtml(assetLabel)}"
        >
          <span class="fieldRowLabel">${escapeHtml(assetLabel)}</span>
          <span class="submissionAssetRowMeta fieldRowValue">${escapeHtml(assetMeta)}</span>
        </button>
      `;
    })
    .join("");

  return `
    <section class="detailEditSection submissionCardSection">
      <p class="panelSectionTitle detailEditSectionTitle">Assets</p>
      <section class="panelSurface detailCard detailEditSectionCard sectionList">
        ${rowsMarkup}
      </section>
    </section>
    `;
}

export {
  getSubmissionCardSections,
  formatSubmissionCardFieldLabel,
  formatSubmissionAssetPreviewMeta,
  buildSubmissionFieldSectionMarkup,
  buildSubmissionContentSectionMarkup,
  buildSubmissionAssetSectionMarkup,
  getSubmissionStatusBadgeVariant,
};
