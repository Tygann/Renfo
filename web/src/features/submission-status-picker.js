import { publishStatusFilter } from "../ui/submissions/StatusFilter.tsx";
import { updateSegmentedSelection } from "./segmented-selection.js";
const presentations = new WeakMap();
export const submissionStatuses = ["all", "pending", "approved", "rejected"];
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
  const root = Object.values(buttons).find(Boolean)?.closest?.("[data-lg-segmented]");
  if (root?.id === "reviewFilterTabs" || root?.id === "submissionsFilterTabs") {
    publishStatusFilter(root.id === "reviewFilterTabs" ? "review" : "submissions", {
      active,
      counts,
    });
    return;
  }
  updateSegmentedSelection(buttons, active);
  for (const [status, button] of Object.entries(buttons)) {
    if (!button) continue;
    const label = status.charAt(0).toUpperCase() + status.slice(1);
    button.classList.add("submissionStatusOption");
    button.setAttribute("aria-label", counts ? `${label} (${counts[status]})` : label);
    const signature = counts ? `${label}:${counts[status]}` : label;
    if (presentations.get(button) === signature) continue;
    presentations.set(button, signature);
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
