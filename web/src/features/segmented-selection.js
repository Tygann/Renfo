const initialized = new WeakSet();

// Selection behavior only; labels, counts, and filtering belong to the consumer.
export function updateSegmentedSelection(buttons, active) {
  for (const [value, button] of Object.entries(buttons)) {
    if (!button) continue;
    button.classList.toggle("is-active", value === active);
    button.setAttribute("aria-selected", String(value === active));
    button.tabIndex = value === active ? 0 : -1;
    if (initialized.has(button)) continue;
    initialized.add(button);
    button.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      const tabs = [...button.parentElement.querySelectorAll('[role="tab"]')].filter(
        (tab) => !tab.disabled,
      );
      const index = tabs.indexOf(button);
      if (index < 0) return;
      const next =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? tabs.length - 1
            : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
      event.preventDefault();
      tabs[next].focus();
      tabs[next].click();
    });
  }
}
