import { readStatusFilter } from "../ui/submissions/StatusFilter.tsx";
import { reviewKey, findOverlappingReviews } from "./bulk-review.js";
import { reviewSubmitters, submitterId } from "./review-submitters.js";
import {
  submissionStatusCounts,
  updateSubmissionStatusPicker,
} from "./submission-status-picker.js";
import { approveReviewBatch } from "./submission-api.js";
import { initializeSearchBar } from "./search-bar.js";

export function createBulkReviewController({
  $reviewFilterButtons = {},
  $reviewBulkActions,
  $reviewSelectAll,
  $reviewSourceFilter,
  $reviewSelectMode,
  $reviewSelectionTools,
  $reviewCancelSelection,
  $reviewApprovalBar,
  $reviewEmptyState,
  $reviewList,
  $reviewApproveSelected,
  isBusy,
  isRefreshing = () => false,
  setReviewBusy,
  setReviewStatus,
  getCurrentAccessToken,
  loadReviewQueue,
  menuAdapter,
}) {
  const reviewSelections = new Set();
  const reviewEntries = new Map();
  const reviewNoteDrafts = new Map();
  const expandedNotes = new Map();
  const panel = $reviewList.closest(".settingsPage");
  const searchTools = panel.querySelector("#reviewSearchTools");
  const searchInput = panel.querySelector("#reviewFestivalSearch");
  const searchCount = panel.querySelector("#reviewSearchCount");
  const searchToggle = panel.querySelector("#reviewSearchToggle");
  const searchCancel = panel.querySelector("#reviewSearchCancel");
  const searchClear = panel.querySelector("#reviewSearchClear");
  initializeSearchBar(searchInput.parentElement, searchInput, searchClear, {
    onEscape: () => searchCancel.click(),
  });
  panel
    .querySelector(".reviewPinnedControls")
    .insertBefore(searchTools, panel.querySelector("#reviewActiveSubmitter"));
  panel.querySelector("#reviewActiveSubmitter").after(searchCount);
  const scrollBody = $reviewList.closest(".settingsPageBody");
  let previousSource = $reviewSourceFilter.value;
  function matchesVisible(submission, card) {
    const name =
      submission.festival?.name ||
      submission.proposedChanges?.name ||
      card.querySelector(".reviewCardTitle")?.textContent ||
      "";
    return (
      matchesSource(submission) &&
      name.toLocaleLowerCase().includes(searchInput.value.trim().toLocaleLowerCase())
    );
  }
  function resetScroll() {
    if (scrollBody) scrollBody.scrollTop = 0;
  }
  const openSearch = () => {
    if (isBusy() && !isRefreshing()) return;
    if (menuAdapter) menuAdapter.close();
    else panel.querySelector("#reviewMenuBtn").click();
    searchTools.hidden = false;
    syncReviewSelection();
    searchInput.focus();
  };
  if (menuAdapter) menuAdapter.bindSearch(openSearch);
  else searchToggle.addEventListener("click", openSearch);
  searchInput.addEventListener("input", () => {
    reviewSelections.clear();
    syncReviewSelection();
    resetScroll();
  });
  searchCancel.addEventListener("click", () => {
    searchInput.value = "";
    searchTools.hidden = true;
    reviewSelections.clear();
    syncReviewSelection();
    resetScroll();
    if (menuAdapter) menuAdapter.focus();
    else panel.querySelector("#reviewMenuBtn").focus();
  });
  let countSubmissions = null;
  let selectionMode = false;
  let approvalProgress = "";
  function matchesSource(submission) {
    return (
      $reviewSourceFilter.value === "all" ||
      submitterId(submission) === $reviewSourceFilter.value
    );
  }

  function syncReviewCounts() {
    const counts =
      countSubmissions == null
        ? null
        : submissionStatusCounts(countSubmissions.filter(matchesSource));
    const stock = Object.values($reviewFilterButtons).some((button) =>
      button?.closest?.("[data-lg-segmented]"),
    );
    const active = stock
      ? readStatusFilter("review").active
      : Object.entries($reviewFilterButtons).find(
          ([, button]) => button?.getAttribute("aria-selected") === "true",
        )?.[0];
    updateSubmissionStatusPicker($reviewFilterButtons, active, counts);
  }

  function syncReviewSelection() {
    syncReviewCounts();
    const all = [...reviewEntries.values()];
    const entries = all.filter(
      ({ submission, card }) =>
        submission.status === "pending" && matchesVisible(submission, card),
    );
    const count = entries.filter(({ submission }) =>
      reviewSelections.has(reviewKey(submission)),
    ).length;
    $reviewBulkActions.hidden = false;
    $reviewList?.classList.toggle("is-selecting", selectionMode);
    if (menuAdapter)
      menuAdapter.update({ selectionMode, canSelect: !isBusy() && entries.length > 0 });
    else {
      $reviewSelectMode.hidden = selectionMode;
      $reviewSelectMode.disabled = isBusy() || entries.length === 0;
    }
    $reviewSelectionTools.hidden = !selectionMode;
    $reviewApprovalBar.hidden = !selectionMode;
    $reviewSourceFilter.closest("label").hidden = selectionMode;
    $reviewSelectAll.closest("label").querySelector("span").textContent =
      $reviewSourceFilter.value === "all"
        ? "Select all"
        : `Select all from ${$reviewSourceFilter.selectedOptions[0].textContent}`;
    $reviewSelectAll.checked = count > 0 && count === entries.length;
    $reviewSelectAll.indeterminate = count > 0 && count < entries.length;
    $reviewSelectAll.disabled = isBusy() || entries.length === 0;
    $reviewSourceFilter.disabled = isBusy() && !isRefreshing();
    searchInput.disabled = $reviewSourceFilter.disabled;
    searchCancel.disabled = $reviewSourceFilter.disabled;
    if (menuAdapter) menuAdapter.update({ sourceDisabled: $reviewSourceFilter.disabled });
    else searchToggle.disabled = $reviewSourceFilter.disabled;
    searchClear.disabled = $reviewSourceFilter.disabled;
    searchClear.hidden = !searchInput.value;
    const matching = all.filter(({ submission, card }) =>
      matchesVisible(submission, card),
    ).length;
    searchCount.textContent = `${matching} matching submission${matching === 1 ? "" : "s"}`;
    searchCount.hidden = searchTools.hidden || !searchInput.value.trim();
    $reviewCancelSelection.disabled = isBusy();
    $reviewApproveSelected.disabled =
      Boolean(approvalProgress) || isBusy() || count === 0;
    $reviewApproveSelected.classList.toggle("is-approving", Boolean(approvalProgress));
    $reviewApproveSelected.setAttribute("aria-busy", String(Boolean(approvalProgress)));
    $reviewApprovalBar.setAttribute("aria-live", "polite");
    $reviewApprovalBar.setAttribute("aria-atomic", "true");
    $reviewApproveSelected.textContent =
      approvalProgress || `Approve selected (${count})`;
    for (const { submission, checkbox, card, label, header } of all) {
      card.hidden = !matchesVisible(submission, card);
      card.classList.toggle("is-selecting", selectionMode);
      if (!checkbox) continue;
      label.hidden = !selectionMode;
      header?.classList.toggle("reviewCardHeader--selectable", selectionMode);
      checkbox.checked = reviewSelections.has(reviewKey(submission));
      checkbox.disabled = isBusy();
      card.classList.toggle("is-selected", checkbox.checked);
    }
    if ($reviewEmptyState && (all.length || searchInput.value.trim())) {
      $reviewEmptyState.hidden = matching > 0;
      $reviewEmptyState.textContent = searchInput.value.trim()
        ? `No festivals match “${searchInput.value.trim()}”.`
        : "No submissions match this source filter.";
    }
  }

  function registerReviewSelection(submission, card, ready = () => true) {
    const opened = expandedNotes.get(reviewKey(submission));
    for (const details of card.querySelectorAll(".reviewNotesDisclosure")) {
      details.open =
        opened?.has(details.querySelector("summary").textContent.trim()) ?? false;
    }
    const notes = card.querySelector("textarea");
    if (notes && reviewNoteDrafts.has(reviewKey(submission))) {
      notes.value = reviewNoteDrafts.get(reviewKey(submission));
    }
    const header = card.querySelector(".reviewCardHeader");
    if (submission.status !== "pending") {
      reviewEntries.set(reviewKey(submission), { submission, card });
      return;
    }
    // React-owned standard cards provide their own selection control.
    // The schedule adapter and standalone harness still create their control here.
    const existing = header?.querySelector(".reviewSelection");
    const label = existing ?? document.createElement("label");
    label.className = "reviewSelection";
    const checkbox = existing?.querySelector("input") ?? document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.setAttribute(
      "aria-label",
      `Select ${card.querySelector(".reviewCardTitle")?.textContent || "festival"} ${submission.submissionType} submission`,
    );
    if (!existing) {
      label.append(checkbox);
      if (header) header.prepend(label);
      else card.prepend(label);
    }
    reviewEntries.set(reviewKey(submission), {
      submission,
      checkbox,
      ready,
      card,
      label,
      header,
    });
    checkbox.addEventListener("change", () => {
      const key = reviewKey(submission);
      if (checkbox.checked) reviewSelections.add(key);
      else reviewSelections.delete(key);
      syncReviewSelection();
    });
  }

  const beginSelection = () => {
    if (isBusy()) return;
    selectionMode = true;
    syncReviewSelection();
    $reviewSelectAll.focus();
  };
  if (menuAdapter) menuAdapter.bindSelect(beginSelection);
  else $reviewSelectMode.addEventListener("click", beginSelection);
  $reviewCancelSelection.addEventListener("click", () => {
    if (isBusy()) return;
    selectionMode = false;
    reviewSelections.clear();
    syncReviewSelection();
    if (menuAdapter) menuAdapter.focus();
    else $reviewSelectMode.focus();
  });
  $reviewSelectAll.addEventListener("change", () => {
    for (const { submission, card } of reviewEntries.values()) {
      if (submission.status !== "pending" || !matchesVisible(submission, card)) continue;
      if ($reviewSelectAll.checked) reviewSelections.add(reviewKey(submission));
      else reviewSelections.delete(reviewKey(submission));
    }
    syncReviewSelection();
  });
  $reviewSourceFilter.addEventListener("change", () => {
    reviewSelections.clear();
    syncReviewSelection();
    if (previousSource !== $reviewSourceFilter.value) resetScroll();
    previousSource = $reviewSourceFilter.value;
  });

  $reviewApproveSelected?.addEventListener("click", async () => {
    if (isBusy() || !selectionMode) return;
    const entries = [...reviewEntries.values()].filter(
      ({ submission }) =>
        submission.status === "pending" &&
        matchesSource(submission) &&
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
    approvalProgress = `Approving… 0 of ${snapshot.length}`;
    setReviewStatus("", "default");
    setReviewBusy(true);
    const failures = new Map();
    let approved = 0;
    try {
      for (let offset = 0; offset < snapshot.length; offset += 5) {
        const batch = snapshot.slice(offset, offset + 5);
        approvalProgress = `Approving… ${offset} of ${snapshot.length}`;
        syncReviewSelection();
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
      approvalProgress = "Refreshing submissions…";
      syncReviewSelection();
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
      approvalProgress = "";
      setReviewBusy(false);
    }
  });

  return {
    resetFilters() {
      if (isBusy() && !isRefreshing()) return;
      searchInput.value = "";
      searchTools.hidden = true;
      selectionMode = false;
      reviewSelections.clear();
      $reviewSourceFilter.value = "all";
      $reviewSourceFilter.dispatchEvent(new Event("change", { bubbles: true }));
      resetScroll();
    },
    updateCounts(submissions) {
      countSubmissions = submissions;
      if (submissions !== null) {
        const previous = $reviewSourceFilter.value;
        $reviewSourceFilter.replaceChildren(
          new Option("All", "all"),
          ...reviewSubmitters(submissions).map(({ id, name }) => new Option(name, id)),
        );
        $reviewSourceFilter.value = [...$reviewSourceFilter.options].some(
          (option) => option.value === previous,
        )
          ? previous
          : "all";
        if ($reviewSourceFilter.value !== previous) reviewSelections.clear();
        $reviewSourceFilter.dispatchEvent(new Event("change", { bubbles: true }));
      }
      syncReviewCounts();
    },
    sync: syncReviewSelection,
    register: registerReviewSelection,
    beginRender(submissions) {
      for (const { submission, card } of reviewEntries.values()) {
        expandedNotes.set(
          reviewKey(submission),
          new Set(
            [...card.querySelectorAll(".reviewNotesDisclosure[open]")].map((details) =>
              details.querySelector("summary").textContent.trim(),
            ),
          ),
        );
        const notes = card.querySelector("textarea");
        if (notes) reviewNoteDrafts.set(reviewKey(submission), notes.value);
      }
      reviewEntries.clear();
      reviewSelections.clear();
      if ($reviewEmptyState) $reviewEmptyState.hidden = submissions.length > 0;
      return submissions;
    },
  };
}
