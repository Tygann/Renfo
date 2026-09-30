import { initializeSearchBar } from "./search-bar.js";
import { createSubmissionsMenu } from "./submissions-menu.js";
import {
  submissionStatusCounts,
  updateSubmissionStatusPicker,
} from "./submission-status-picker.js";

// Owns the mounted personal queue and controls. Fetching, auth and status policy stay outside.
export function createSubmissionQueueView({
  list,
  emptyState,
  buttons,
  search,
  tools,
  clear,
  count,
  menuButton,
  menu,
  toggle,
  cancel,
  getItems,
  getFilter,
  festivalName,
  renderCards,
  emptyMessage,
}) {
  let renderedItems = null;
  const body = list.closest(".settingsPageBody");
  const toolbar = createSubmissionsMenu(menuButton, menu);
  initializeSearchBar(search.parentElement, search, clear, {
    onEscape: () => cancel.click(),
  });
  function syncStatus() {
    const items = getItems();
    updateSubmissionStatusPicker(
      buttons,
      getFilter(),
      items === null ? null : submissionStatusCounts(items),
    );
  }
  function render() {
    const all = getItems();
    if (all === null) return;
    syncStatus();
    const query = search.value.trim().toLocaleLowerCase();
    const items = all.filter(
      (item) =>
        (getFilter() === "all" || item.status === getFilter()) &&
        festivalName(item).toLocaleLowerCase().includes(query),
    );
    const scroll = body.scrollTop;
    if (renderedItems !== all) {
      renderCards(all);
      renderedItems = all;
    }
    const visible = new Set(items);
    [...list.children].forEach((card, index) => {
      card.hidden = !visible.has(all[index]);
    });
    emptyState.hidden = items.length > 0;
    emptyState.textContent =
      !items.length && query
        ? `No festivals match “${search.value.trim()}”.`
        : emptyMessage(getFilter());
    body.scrollTop = scroll;
    count.hidden = tools.hidden || !query;
    count.textContent = `${items.length} matching submission${items.length === 1 ? "" : "s"}`;
  }
  toggle.addEventListener("click", () => {
    toolbar.close();
    tools.hidden = false;
    search.focus();
  });
  search.addEventListener("input", () => {
    render();
    body.scrollTop = 0;
  });
  cancel.addEventListener("click", () => {
    resetSearch();
    menuButton.focus();
  });
  function resetSearch() {
    toolbar.close();
    search.value = "";
    tools.hidden = true;
    search.dispatchEvent(new Event("input", { bubbles: true }));
  }
  return { render, syncStatus, resetSearch, closeMenu: toolbar.close };
}
