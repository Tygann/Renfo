export const submissionStatuses = ["all", "pending", "approved", "rejected"];
const initialized = new WeakSet();
export function submissionStatusCounts(items) {
  return Object.fromEntries(
    submissionStatuses.map((status) => [
      status,
      status === "all"
        ? items.length
        : items.filter((item) => item.status === status).length,
    ]),
  );
}
export function updateSubmissionStatusPicker(buttons, active, counts = null) {
  for (const [status, button] of Object.entries(buttons)) {
    if (!button) continue;
    const label = status.charAt(0).toUpperCase() + status.slice(1);
    button.classList.add("submissionStatusOption");
    button.classList.toggle("is-active", active === status);
    button.setAttribute("aria-selected", String(active === status));
    button.tabIndex = active === status ? 0 : -1;
    if (!initialized.has(button)) {
      initialized.add(button);
      button.addEventListener("keydown", (event) => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        const tabs = [...button.parentElement.querySelectorAll('[role="tab"]')].filter(
          (tab) => !tab.disabled,
        );
        if (!tabs.length) return;
        const index = tabs.indexOf(button);
        const next =
          event.key === "Home"
            ? 0
            : event.key === "End"
              ? tabs.length - 1
              : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) %
                tabs.length;
        event.preventDefault();
        tabs[next].focus();
        tabs[next].click();
      });
    }
    button.setAttribute("aria-label", counts ? `${label} (${counts[status]})` : label);
    button.replaceChildren();
    const title = document.createElement("span");
    title.textContent = label;
    button.append(title);
    if (counts) {
      const count = document.createElement("span");
      count.className = "submissionStatusCount";
      count.textContent = String(counts[status]);
      count.setAttribute("aria-hidden", "true");
      button.append(count);
    }
  }
}
