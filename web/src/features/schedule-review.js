import {
  readFestivalSeasons,
  readSeasonDates,
  seasonToForm,
  openingToForm,
  reviewSchedule,
} from "./schedule-api.js";
import { formatReviewTimestamp } from "./review.js";
import { escapeHtml } from "./editing.js";

const BOT_USER_ID = "d1be6ffb-c3d6-47a9-b0aa-dcb9bd90798d";
const readable = (value) => String(value ?? "").replaceAll("_", " ");
const dateLabel = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value ?? ""))) return value || "Date TBD";
  return new Date(`${value}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
};
const timeLabel = (value) => {
  if (!value) return null;
  const [hour, minute] = String(value).split(":").map(Number);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return String(value);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
};
const dateRange = (start, end) =>
  start === end || !end ? dateLabel(start) : `${dateLabel(start)} – ${dateLabel(end)}`;

function detailRow(label, value) {
  if (value === null || value === undefined || value === "") return "";
  return `<div class="reviewField fieldRow fieldRow--static"><span class="reviewFieldLabel fieldRowLabel">${escapeHtml(label)}</span><p class="reviewFieldValue fieldRowValue">${escapeHtml(String(value))}</p></div>`;
}

function openingMarkup(row) {
  const hours = [timeLabel(row.openingTime), timeLabel(row.closingTime)]
    .filter(Boolean)
    .join(" – ");
  const details = [
    row.eventType && row.eventType !== "general_admission"
      ? readable(row.eventType)
      : null,
    row.status && row.status !== "scheduled" ? readable(row.status) : null,
    row.admissionType && row.admissionType !== "unknown"
      ? readable(row.admissionType)
      : null,
    row.theme,
  ]
    .filter(Boolean)
    .join(" · ");
  const extra = [
    detailRow("Last entry", timeLabel(row.lastEntryTime)),
    detailRow("Minimum age", row.minimumAge),
    detailRow("Icon", row.icon),
    detailRow("Theme details", row.themeDescription),
    detailRow("Tickets", row.ticketUrl),
  ].join("");
  return `<div class="scheduleReviewOpening">
    <div class="scheduleReviewOpeningMain"><strong>${escapeHtml(dateRange(row.startDate, row.endDate))}</strong><span>${escapeHtml(hours || "Hours not provided")}</span></div>
    ${details ? `<p class="scheduleReviewOpeningDetail">${escapeHtml(details)}</p>` : ""}
    ${extra ? `<div class="scheduleReviewOpeningExtra">${extra}</div>` : ""}
  </div>`;
}

function evidenceMarkup(item) {
  let href = null;
  try {
    const url = new URL(item.url);
    if (["https:", "http:"].includes(url.protocol)) href = url.href;
  } catch (_) {}
  const label = readable(item.sourceType || "Source");
  return `<div class="scheduleReviewEvidenceItem">
    <p class="scheduleReviewEvidenceType">${escapeHtml(label)}${item.publishedAt ? ` · ${escapeHtml(item.publishedAt)}` : ""}</p>
    ${href ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(new URL(href).hostname)}</a>` : "<span>Source URL unavailable</span>"}
    <p class="scheduleReviewEvidenceExcerpt">${escapeHtml(item.excerpt || "No excerpt provided")}</p>
  </div>`;
}

export function renderScheduleProposal(submission, { comparison = false } = {}) {
  const { proposal } = submission;
  const season = proposal.season || {};
  const dates = proposal.dates || [];
  const seasonRows = [
    detailRow("Timezone", season.timezone),
    detailRow("Date status", season.dateStatus && readable(season.dateStatus)),
    detailRow("Event status", season.eventStatus && readable(season.eventStatus)),
    detailRow(
      "Opening coverage",
      season.scheduleCompleteness && readable(season.scheduleCompleteness),
    ),
    detailRow("Tickets", season.ticketUrl),
  ].join("");
  return `${comparison ? "" : `<div class="reviewCardHeader reviewCardHeader--queue submissionCardHeader"><div class="submissionCardIntro"><p class="reviewCardTitle">Festival #${escapeHtml(String(submission.festival_id))}</p><p class="reviewCardMeta">${proposal.seasonId ? "Schedule update" : "New season"} · version ${escapeHtml(String(proposal.expectedVersion))}</p></div><p class="reviewCardTimestamp">${escapeHtml(formatReviewTimestamp(submission.createdAt))}</p></div>`}
    <section class="submissionCardSection"><p class="panelSectionTitle detailEditSectionTitle">${comparison ? "Published season" : "Proposed season"}</p>
      <div class="panelSurface detailCard scheduleReviewSeason"><strong>${escapeHtml(season.label || (season.year ? String(season.year) : "Season"))}</strong><span>${escapeHtml(dateRange(season.startDate, season.endDate))}</span>${seasonRows ? `<div class="scheduleReviewSeasonRows">${seasonRows}</div>` : ""}</div></section>
    <section class="submissionCardSection"><p class="panelSectionTitle detailEditSectionTitle">Opening days (${dates.length})</p>
      <div class="panelSurface detailCard scheduleReviewOpenings">${dates.length ? dates.map(openingMarkup).join("") : '<p class="scheduleReviewEmpty">No individual opening days recorded.</p>'}</div></section>
    ${comparison || !proposal.evidence?.length ? "" : `<section class="submissionCardSection"><p class="panelSectionTitle detailEditSectionTitle">Evidence (${proposal.evidence.length})</p><div class="panelSurface detailCard scheduleReviewEvidence">${proposal.evidence.map(evidenceMarkup).join("")}</div></section>`}`;
}

export function renderScheduleCard(
  submission,
  container,
  canReview,
  { isBusy, setBusy, setStatus, getAccessToken, reload, toast },
) {
  const card = document.createElement("section");
  card.className = "reviewCard submissionCard glassOutline scheduleReview";
  card.innerHTML = renderScheduleProposal(submission);
  const comparison = document.createElement("details");
  comparison.className = "scheduleReviewComparison";
  comparison.innerHTML =
    '<summary>Compare with current published schedule</summary><div class="scheduleReviewComparisonBody">Loading current schedule…</div>';
  card.append(comparison);
  let comparisonReady = false;
  readFestivalSeasons(submission.festival_id)
    .then(async (collection) => {
      const current = collection.items.find(
        (row) => row.id === submission.proposal.seasonId,
      );
      const dates = current ? (await readSeasonDates(current.id)).items : [];
      const content = comparison.querySelector(".scheduleReviewComparisonBody");
      if (current) {
        content.innerHTML = renderScheduleProposal(
          {
            festival_id: submission.festival_id,
            proposal: {
              seasonId: current.id,
              expectedVersion: collection.scheduleVersion,
              season: seasonToForm(current),
              dates: dates.map(openingToForm),
              evidence: [],
            },
          },
          { comparison: true },
        );
      } else {
        content.textContent = `Published seasons: ${collection.items.map((row) => `${row.label}: ${row.start_date ?? "TBD"} – ${row.end_date ?? "TBD"}`).join("; ") || "None"}`;
      }
      comparisonReady =
        collection.scheduleVersion === submission.proposal.expectedVersion &&
        (!submission.proposal.seasonId || Boolean(current));
      if (!comparisonReady && submission.status === "pending") {
        const warning = document.createElement("p");
        warning.textContent =
          "This proposal is stale. Reject it and request a new proposal based on the current schedule.";
        warning.className = "scheduleReviewWarning";
        comparison.after(warning);
      }
    })
    .catch(() => {
      comparison.querySelector(".scheduleReviewComparisonBody").textContent =
        "Could not load the current schedule. Refresh before approving.";
    });
  for (const [title, note] of [
    ["Submission notes", submission.submissionNotes],
    ["Review notes", submission.reviewNotes],
  ]) {
    if (!note) continue;
    const section = document.createElement("section");
    section.className = "submissionCardSection";
    section.innerHTML = `<p class="panelSectionTitle detailEditSectionTitle">${title}</p><div class="panelSurface detailCard sectionContent"><p class="sectionContentText">${escapeHtml(note)}</p></div>`;
    comparison.before(section);
  }
  const footer = document.createElement("div");
  footer.className = "submissionCardFooter submissionCardFooter--queue";
  const submitter =
    submission.submittedBy === BOT_USER_ID
      ? "Renfo Bot"
      : submission.submittedBy || "Unknown";
  footer.innerHTML = `<div class="submissionCardFooterGroup"><p class="submissionCardMetaNote">Submitted by ${escapeHtml(submitter)}</p><span class="badge badge--brand">Schedule</span></div>`;
  card.append(footer);
  if (canReview && submission.status === "pending") {
    const notes = document.createElement("textarea");
    notes.maxLength = 2000;
    notes.setAttribute("aria-label", "Schedule review notes");
    notes.placeholder = "Add a note for the submitter (optional)";
    const composer = document.createElement("div");
    composer.className = "submissionCardComposer";
    composer.innerHTML =
      '<section class="panelSurface detailCard reviewComposerSurface"></section>';
    composer.querySelector("section").append(notes);
    footer.before(composer);
    const actions = document.createElement("div");
    actions.className = "reviewActionRow reviewActionRow--queue";
    for (const decision of ["reject", "approve"]) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = decision === "approve" ? "reviewApproveBtn" : "reviewRejectBtn";
      button.textContent =
        decision === "approve" ? "Approve schedule" : "Reject schedule";
      button.addEventListener("click", async () => {
        if (isBusy()) return;
        if (decision === "approve" && !comparisonReady) {
          setStatus(
            "Current schedule is loading, unavailable, or changed. Refresh and review the comparison before approving.",
            "error",
          );
          return;
        }
        setBusy(true);
        try {
          await reviewSchedule(getAccessToken, submission.id, decision, notes.value);
          await reload();
          toast(
            `Schedule ${decision === "approve" ? "approved" : "rejected"}.`,
            "success",
          );
        } catch (error) {
          setStatus(error.message, "error");
        } finally {
          setBusy(false);
        }
      });
      actions.append(button);
    }
    footer.append(actions);
  } else {
    const status = document.createElement("span");
    status.className = `badge badge--${submission.status === "approved" ? "success" : submission.status === "rejected" ? "danger" : "warning"}`;
    status.textContent = readable(submission.status);
    footer.append(status);
  }
  container.append(card);
}
