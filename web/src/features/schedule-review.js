import {
  readFestivalSeasons,
  readSeasonDates,
  seasonToForm,
  openingToForm,
  reviewSchedule,
} from "./schedule-api.js";
import { formatReviewTimestamp } from "./review.js";
import { escapeHtml } from "./editing.js";
import { enhanceReviewCardDisplay } from "./review-card-display.js";

import { BOT_USER_ID } from "./bulk-review.js";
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
  let linkLabel = "Source link";
  try {
    const url = new URL(item.url);
    if (["https:", "http:"].includes(url.protocol)) {
      href = url.href;
      const year = url.pathname.match(/(?:^|\D)(20\d{2})(?:\D|$)/)?.[1];
      linkLabel = /timezone|coordinate/i.test(url.pathname)
        ? "Timezone lookup"
        : item.sourceType === "ticketing"
          ? `${year ? `${year} ` : ""}Ticket page`
          : item.sourceType === "festival_website"
            ? "Festival announcement"
            : item.sourceType === "official_social"
              ? "Official social post"
              : item.sourceType === "organizer"
                ? "Organizer source"
                : "Supporting source";
    }
  } catch (_) {}
  const label = readable(item.sourceType || "Source");
  return `<div class="scheduleReviewEvidenceItem">
    <p class="scheduleReviewEvidenceType">${escapeHtml(label)}${item.publishedAt ? ` · ${escapeHtml(item.publishedAt)}` : ""}</p>
    ${href ? `<a href="${escapeHtml(href)}" title="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(linkLabel)}</a><span class="scheduleReviewEvidenceHost">${escapeHtml(new URL(href).hostname)}</span>` : "<span>Source URL unavailable</span>"}
    <p class="scheduleReviewEvidenceExcerpt">${escapeHtml(item.excerpt || "No excerpt provided")}</p>
  </div>`;
}

function changeSummaryMarkup(proposal, current, currentDates) {
  const season = proposal.season || {};
  const previous = current ? seasonToForm(current) : null;
  const changes = [];
  if (previous) {
    for (const [key, label, format] of [
      ["startDate", "First date", dateLabel],
      ["endDate", "Last date", dateLabel],
      ["timezone", "Timezone", (value) => value || "Not set"],
      ["scheduleCompleteness", "Opening coverage", readable],
      ["dateStatus", "Date status", readable],
      ["eventStatus", "Event status", readable],
      ["ticketUrl", "Tickets", (value) => value || "Not set"],
    ]) {
      if ((season[key] ?? null) === (previous[key] ?? null)) continue;
      changes.push(
        `<li><span>${escapeHtml(label)}</span><span><s>${escapeHtml(String(format(previous[key])))}</s><strong>${escapeHtml(String(format(season[key])))}</strong></span></li>`,
      );
    }
  } else if (proposal.seasonId) {
    changes.push(
      "<li><span>Season</span><strong>Published season unavailable</strong></li>",
    );
  } else {
    changes.push(
      `<li><span>Season</span><strong>New ${escapeHtml(season.label || "season")}</strong></li>`,
    );
  }
  const proposedDates = proposal.dates || [];
  const added = proposedDates.filter((row) => !row.id).length;
  if (added)
    changes.push(`<li><span>Opening days</span><strong>${added} added</strong></li>`);
  const updated = proposedDates.length - added;
  if (updated && currentDates?.length) {
    changes.push(
      `<li><span>Opening days</span><strong>${updated} retained or updated</strong></li>`,
    );
  }
  return changes.length
    ? `<ul class="scheduleReviewChangeList">${changes.join("")}</ul>`
    : '<p class="scheduleReviewEmpty">No visible schedule changes found.</p>';
}

export function renderScheduleProposal(
  submission,
  { comparison = false, festivalName = null, embedded = false } = {},
) {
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
  return `${comparison || embedded ? "" : `<div class="reviewCardHeader reviewCardHeader--queue submissionCardHeader"><div class="submissionCardIntro"><p class="reviewCardTitle">${escapeHtml(festivalName || `Festival #${submission.festival_id}`)}</p><p class="reviewCardMeta">${festivalName ? `Festival #${escapeHtml(String(submission.festival_id))} · ` : ""}${proposal.seasonId ? "Schedule update" : "New season"} · version ${escapeHtml(String(proposal.expectedVersion))}</p></div><p class="reviewCardTimestamp">${escapeHtml(formatReviewTimestamp(submission.createdAt))}</p></div>`}
    <section class="submissionCardSection"><p class="panelSectionTitle detailEditSectionTitle">${comparison ? "Published season" : "Proposed season"}</p>
      <div class="panelSurface detailCard scheduleReviewSeason"><strong>${escapeHtml(season.label || (season.year ? String(season.year) : "Season"))}</strong><span>${escapeHtml(dateRange(season.startDate, season.endDate))}</span>${seasonRows ? `<div class="scheduleReviewSeasonRows">${seasonRows}</div>` : ""}</div></section>
    <section class="submissionCardSection"><p class="panelSectionTitle detailEditSectionTitle">Opening days (${dates.length})</p>
      <div class="panelSurface detailCard scheduleReviewOpenings">${dates.length ? dates.map(openingMarkup).join("") : '<p class="scheduleReviewEmpty">No individual opening days recorded.</p>'}</div></section>
    ${comparison || !proposal.evidence?.length ? "" : `<section class="submissionCardSection"><p class="panelSectionTitle detailEditSectionTitle">Evidence (${proposal.evidence.length})</p><div class="panelSurface detailCard scheduleReviewEvidence">${proposal.evidence.map(evidenceMarkup).join("")}</div></section>`}`;
}

// A render-scoped snapshot shares reads without keeping approval versions across refreshes.
export function createScheduleComparisonReader() {
  const seasons = new Map();
  const dates = new Map();
  const read = (cache, key, request) => {
    if (!cache.has(key)) cache.set(key, request(key));
    return cache.get(key);
  };
  return {
    readFestivalSeasons: (id) => read(seasons, id, readFestivalSeasons),
    readSeasonDates: (id) => read(dates, id, readSeasonDates),
  };
}

export function mountScheduleComparison(
  card,
  submission,
  reader = { readFestivalSeasons, readSeasonDates },
) {
  const changes = document.createElement("section");
  changes.className = "submissionCardSection";
  changes.innerHTML =
    '<p class="panelSectionTitle detailEditSectionTitle">What changes</p><div class="panelSurface detailCard scheduleReviewChanges">Loading published schedule…</div>';
  card
    .querySelector(".scheduleReviewSeason")
    .closest(".submissionCardSection")
    .before(changes);
  const comparison = document.createElement("details");
  comparison.className = "scheduleReviewComparison";
  comparison.innerHTML =
    '<summary>Compare with current published schedule</summary><div class="scheduleReviewComparisonBody">Loading current schedule…</div>';
  (
    card.querySelector(".scheduleReviewEvidence") ||
    card.querySelector(".scheduleReviewOpenings")
  )
    .closest(".submissionCardSection")
    .after(comparison);
  let comparisonReady = false;
  reader
    .readFestivalSeasons(submission.festival_id)
    .then(async (collection) => {
      const current = collection.items.find(
        (row) => row.id === submission.proposal.seasonId,
      );
      const dates = current ? (await reader.readSeasonDates(current.id)).items : [];
      changes.querySelector(".scheduleReviewChanges").innerHTML = changeSummaryMarkup(
        submission.proposal,
        current,
        dates,
      );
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
      changes.querySelector(".scheduleReviewChanges").textContent =
        "Changes unavailable until the published schedule loads.";
      comparison.querySelector(".scheduleReviewComparisonBody").textContent =
        "Could not load the current schedule. Refresh before approving.";
    });
  return () => comparisonReady;
}

export function renderScheduleCard(
  submission,
  container,
  canReview,
  {
    festivalName,
    isBusy,
    setBusy,
    setStatus,
    getAccessToken,
    reload,
    toast,
    registerSelection,
    comparisonReader,
    existingCard = null,
  },
) {
  const card = existingCard ?? document.createElement("section");
  card.className = "reviewCard submissionCard glassOutline scheduleReview";
  card.innerHTML = renderScheduleProposal(submission, { festivalName });
  const comparisonReady = mountScheduleComparison(card, submission, comparisonReader);
  const comparison = card.querySelector(".scheduleReviewComparison");
  for (const [title, note] of [
    ["Submission notes", submission.submissionNotes],
    ["Review notes", submission.reviewNotes],
  ]) {
    if (!note) continue;
    const section = document.createElement("section");
    section.className = "submissionCardSection";
    const normalized = String(note).trim();
    if (title === "Submission notes" && normalized.length > 180) {
      const preview = normalized
        .slice(0, 140)
        .replace(/\s+\S*$/, "")
        .trimEnd();
      section.innerHTML = `<details class="scheduleReviewNotes"><summary>${title}</summary><p class="scheduleReviewNotesPreview">${escapeHtml(preview)}…</p><div class="panelSurface detailCard sectionContent"><p class="sectionContentText">${escapeHtml(normalized)}</p></div></details>`;
    } else {
      section.innerHTML = `<p class="panelSectionTitle detailEditSectionTitle">${title}</p><div class="panelSurface detailCard sectionContent"><p class="sectionContentText">${escapeHtml(normalized)}</p></div>`;
    }
    if (canReview && submission.status === "pending") {
      section.querySelector("details")?.setAttribute("open", "");
    }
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
        if (decision === "approve" && !comparisonReady()) {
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
  if (canReview) enhanceReviewCardDisplay(card, submission);
  if (canReview) registerSelection?.(submission, card, comparisonReady);
  if (!existingCard) container.append(card);
}
