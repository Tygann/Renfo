export function createReviewMenu({
  button,
  menu,
  source,
  filterRow,
  choices,
  summary,
  select,
  refresh,
}) {
  const options = [...choices.querySelectorAll("[data-source]")];
  function sync() {
    summary.textContent = source.selectedOptions[0].textContent;
    filterRow.disabled = source.disabled;
    for (const option of options) {
      const active = option.dataset.source === source.value;
      option.classList.toggle("is-active", active);
      option.setAttribute("aria-pressed", String(active));
      option.disabled = source.disabled;
    }
  }
  function close(focus = false) {
    menu.hidden = true;
    choices.hidden = true;
    filterRow.classList.remove("is-open");
    filterRow.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-expanded", "false");
    button.classList.remove("is-menu-open");
    if (focus) button.focus();
  }
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    if (!menu.hidden) {
      close();
      return;
    }
    sync();
    menu.hidden = false;
    button.setAttribute("aria-expanded", "true");
    button.classList.add("is-menu-open");
  });
  menu.addEventListener("click", (event) => event.stopPropagation());
  filterRow.addEventListener("click", () => {
    choices.hidden = !choices.hidden;
    filterRow.classList.toggle("is-open", !choices.hidden);
    filterRow.setAttribute("aria-expanded", String(!choices.hidden));
  });
  for (const option of options)
    option.addEventListener("click", () => {
      source.value = option.dataset.source;
      source.dispatchEvent(new Event("change", { bubbles: true }));
      sync();
      close(true);
    });
  source.addEventListener("change", sync);
  select.addEventListener("click", () => close());
  refresh.addEventListener("click", () => close(true));
  document.addEventListener("click", () => close());
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !menu.hidden) {
      event.preventDefault();
      close(true);
    }
  });
  return { close, sync };
}
