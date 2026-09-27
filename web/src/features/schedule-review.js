import {
  readFestivalSeasons,
  readSeasonDates,
  seasonToForm,
  openingToForm,
  reviewSchedule,
} from "./schedule-api.js";
import { renderScheduleProposal } from "./schedule-ui.js";
import { formatReviewTimestamp } from "./review.js";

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
  comparison.innerHTML =
    "<summary>Compare with current published schedule</summary><div>Loading current schedule…</div>";
  card.append(comparison);
  let comparisonReady = false;
  readFestivalSeasons(submission.festival_id)
    .then(async (collection) => {
      const current = collection.items.find(
        (row) => row.id === submission.proposal.seasonId,
      );
      const dates = current ? (await readSeasonDates(current.id)).items : [];
      const content = comparison.querySelector("div");
      if (current) {
        content.innerHTML = renderScheduleProposal({
          festival_id: submission.festival_id,
          proposal: {
            seasonId: current.id,
            expectedVersion: collection.scheduleVersion,
            season: seasonToForm(current),
            dates: dates.map(openingToForm),
            evidence: [],
          },
        });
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
        card.append(warning);
      }
    })
    .catch(() => {
      comparison.querySelector("div").textContent =
        "Could not load the current schedule. Refresh before approving.";
    });
  const meta = document.createElement("p");
  meta.textContent = `${submission.status} · ${formatReviewTimestamp(submission.createdAt)} · submitted by ${submission.submittedBy}`;
  card.append(meta);
  for (const note of [submission.submissionNotes, submission.reviewNotes]) {
    if (!note) continue;
    const paragraph = document.createElement("p");
    paragraph.textContent = note;
    card.append(paragraph);
  }
  if (canReview && submission.status === "pending") {
    const notes = document.createElement("textarea");
    notes.maxLength = 2000;
    notes.setAttribute("aria-label", "Schedule review notes");
    card.append(notes);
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
      card.append(button);
    }
  }
  container.append(card);
}
