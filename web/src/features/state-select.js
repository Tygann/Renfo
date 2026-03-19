function syncStateSelectDisplay(selectEl) {
  if (!(selectEl instanceof HTMLSelectElement)) return;

  const displayEl = selectEl
    .closest(".detailEditRow--state")
    ?.querySelector("[data-state-select-value]");
  if (!(displayEl instanceof HTMLElement)) return;

  displayEl.textContent = String(selectEl.value ?? "")
    .trim()
    .toUpperCase();
  displayEl.hidden = !displayEl.textContent;
}

function initializeStateSelects(root = document) {
  const selectElements = root.querySelectorAll("select[data-state-code-select]");
  for (const selectEl of selectElements) {
    if (!(selectEl instanceof HTMLSelectElement)) continue;
    if (!selectEl.dataset.stateCodeSelectInitialized) {
      selectEl.addEventListener("change", () => {
        syncStateSelectDisplay(selectEl);
      });
      selectEl.dataset.stateCodeSelectInitialized = "true";
    }

    syncStateSelectDisplay(selectEl);
  }
}

export { initializeStateSelects, syncStateSelectDisplay };
