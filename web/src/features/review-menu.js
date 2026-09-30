export function createReviewMenu({
  button,
  menu,
  source,
  filterRow,
  choices,
  summary,
  select,
  refresh,
  activeSubmitter,
}) {
  function sync() {
    summary.textContent = source.selectedOptions[0].textContent;
    activeSubmitter.hidden = source.value === "all";
    activeSubmitter.disabled = source.disabled;
    activeSubmitter.querySelector(".reviewSubmitterName").textContent =
      summary.textContent;
    activeSubmitter.setAttribute(
      "aria-label",
      `Clear submitted by filter: ${summary.textContent}`,
    );
    filterRow.disabled = source.disabled;
    choices.replaceChildren(
      ...[...source.options].map((item) => {
        const option = document.createElement("button");
        option.type = "button";
        option.className = "optionChoice";
        option.dataset.source = item.value;
        option.textContent = item.textContent;
        return option;
      }),
    );
    for (const option of choices.querySelectorAll("[data-source]")) {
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
  choices.addEventListener("click", (event) => {
    const option = event.target.closest("[data-source]");
    if (!option || option.disabled) return;
    source.value = option.dataset.source;
    source.dispatchEvent(new Event("change", { bubbles: true }));
    close(true);
  });
  source.addEventListener("change", sync);
  activeSubmitter.addEventListener("click", () => {
    if (source.disabled) return;
    source.value = "all";
    source.dispatchEvent(new Event("change", { bubbles: true }));
    button.focus();
  });
  select.addEventListener("click", () => close());
  refresh.addEventListener("click", () => close(true));
  document.addEventListener(
    "click",
    (event) => {
      if (!menu.contains(event.target) && !button.contains(event.target)) close();
    },
    { capture: true },
  );
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !menu.hidden) {
      event.preventDefault();
      close(true);
    }
  });
  return { close, sync };
}
