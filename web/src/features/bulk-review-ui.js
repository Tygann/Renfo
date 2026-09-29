import { BOT_USER_ID, reviewKey, findOverlappingReviews } from "./bulk-review.js";
import { approveReviewBatch } from "./submission-api.js";

export function createBulkReviewController({
  $reviewBulkActions,
  $reviewSelectAll,
  $reviewBotOnly,
  $reviewApproveSelected,
  isBusy,
  setReviewBusy,
  setReviewStatus,
  getCurrentAccessToken,
  loadReviewQueue,
}) {
  const reviewSelections = new Set();
  const reviewEntries = new Map();
  let reviewQueue = [];

  function syncReviewSelection() {
    const entries = [...reviewEntries.values()];
    const count = entries.filter(({ submission }) =>
      reviewSelections.has(reviewKey(submission)),
    ).length;
    $reviewBulkActions.hidden = !reviewQueue.some((item) => item.status === "pending");
    $reviewSelectAll.checked = count > 0 && count === entries.length;
    $reviewSelectAll.indeterminate = count > 0 && count < entries.length;
    $reviewSelectAll.disabled = isBusy() || entries.length === 0;
    const bots = entries.filter(
      ({ submission }) => submission.submittedBy === BOT_USER_ID,
    );
    const selectedBots = bots.filter(({ submission }) =>
      reviewSelections.has(reviewKey(submission)),
    ).length;
    $reviewBotOnly.checked =
      bots.length > 0 && selectedBots === bots.length && count === selectedBots;
    $reviewBotOnly.indeterminate = selectedBots > 0 && !$reviewBotOnly.checked;
    $reviewBotOnly.disabled = isBusy() || bots.length === 0;
    $reviewApproveSelected.disabled = isBusy() || count === 0;
    $reviewApproveSelected.textContent = `Approve selected (${count})`;
    for (const { submission, checkbox, card } of entries) {
      checkbox.checked = reviewSelections.has(reviewKey(submission));
      checkbox.disabled = isBusy();
      card.classList.toggle("is-selected", checkbox.checked);
    }
  }

  function registerReviewSelection(submission, card, ready = () => true) {
    if (submission.status !== "pending") return;
    const label = document.createElement("label");
    label.className = "reviewSelection";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.setAttribute("aria-label", "Select submission");
    label.append(checkbox);
    const header = card.querySelector(".reviewCardHeader");
    if (header) {
      header.classList.add("reviewCardHeader--selectable");
      header.prepend(label);
    } else card.prepend(label);
    reviewEntries.set(reviewKey(submission), { submission, checkbox, ready, card });
    checkbox.addEventListener("change", () => {
      const key = reviewKey(submission);
      if (checkbox.checked) reviewSelections.add(key);
      else reviewSelections.delete(key);
      syncReviewSelection();
    });
  }

  $reviewSelectAll?.addEventListener("change", () => {
    for (const { submission } of reviewEntries.values()) {
      if ($reviewSelectAll.checked) reviewSelections.add(reviewKey(submission));
      else reviewSelections.delete(reviewKey(submission));
    }
    syncReviewSelection();
  });
  $reviewBotOnly?.addEventListener("change", () => {
    reviewSelections.clear();
    if ($reviewBotOnly.checked) {
      for (const { submission } of reviewEntries.values()) {
        if (submission.submittedBy === BOT_USER_ID)
          reviewSelections.add(reviewKey(submission));
      }
    }
    syncReviewSelection();
  });

  $reviewApproveSelected?.addEventListener("click", async () => {
    if (isBusy()) return;
    const entries = [...reviewEntries.values()].filter(({ submission }) =>
      reviewSelections.has(reviewKey(submission)),
    );
    if (!entries.length) return;
    if (findOverlappingReviews(entries.map(({ submission }) => submission)).length) {
      setReviewStatus(
        "Multiple selected proposals target the same festival. Select one per festival and review the others after approval.",
        "error",
      );
      return;
    }
    if (entries.some(({ ready }) => !ready())) {
      setReviewStatus(
        "A selected schedule is loading, unavailable, or changed. Refresh and review its comparison before approving.",
        "error",
      );
      return;
    }
    if (
      !window.confirm(
        `Approve and publish ${entries.length} selected submissions? This publishes their changes immediately.`,
      )
    )
      return;
    const snapshot = entries.map(({ submission, card }) => ({
      id: submission.id,
      type: submission.submissionType,
      reviewNotes: card.querySelector("textarea")?.value ?? "",
    }));
    setReviewBusy(true);
    const failures = new Map();
    let approved = 0;
    try {
      for (let offset = 0; offset < snapshot.length; offset += 5) {
        const batch = snapshot.slice(offset, offset + 5);
        setReviewStatus(
          `Approving selected submissions: ${offset} of ${snapshot.length} processed…`,
        );
        try {
          const { results } = await approveReviewBatch(getCurrentAccessToken, batch);
          if (
            !Array.isArray(results) ||
            results.length !== batch.length ||
            results.some(
              (result, index) =>
                result.type !== batch[index].type ||
                result.id !== batch[index].id ||
                typeof result.approved !== "boolean",
            )
          )
            throw new Error("Invalid bulk approval response. Refresh to verify results.");
          for (const result of results) {
            const key = `${result.type}:${result.id}`;
            if (result.approved) {
              approved++;
              reviewSelections.delete(key);
            } else failures.set(key, result.message);
          }
        } catch (error) {
          for (const item of snapshot.slice(offset))
            failures.set(`${item.type}:${item.id}`, String(error.message));
          break;
        }
      }
      const refreshed = await loadReviewQueue();
      for (const item of snapshot) {
        const key = `${item.type}:${item.id}`;
        const entry = reviewEntries.get(key);
        if (!entry || !failures.has(key)) continue;
        reviewSelections.add(key);
        const notes = entry.card.querySelector("textarea");
        if (notes) notes.value = item.reviewNotes;
        const error = document.createElement("p");
        error.className = "scheduleReviewWarning";
        error.textContent = failures.get(key);
        entry.card.append(error);
      }
      setReviewStatus(
        `${approved} approved; ${failures.size} need attention.${refreshed === false ? " Queue refresh failed. Refresh to verify the remaining submissions." : ""}`,
        failures.size || refreshed === false ? "error" : "success",
      );
    } finally {
      setReviewBusy(false);
    }
  });

  return {
    sync: syncReviewSelection,
    register: registerReviewSelection,
    beginRender(submissions) {
      reviewQueue = submissions;
      reviewEntries.clear();
      reviewSelections.clear();
      return submissions;
    },
  };
}
