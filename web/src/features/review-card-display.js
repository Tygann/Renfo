import { getIconMarkup } from "./app-icons";
export function enhanceReviewCardDisplay(card, submission) {
  for (const row of card.querySelectorAll(".reviewField")) {
    const label = row.querySelector(".reviewFieldLabel")?.textContent.trim();
    if (!["Website", "Tickets", "Lost & Found"].includes(label)) continue;
    const value = row.querySelector(".reviewFieldValue");
    const raw = value?.textContent.trim();
    if (!raw) continue;
    let url;
    try {
      url = new URL(raw);
    } catch {
      continue;
    }
    if (!["https:", "http:"].includes(url.protocol)) continue;
    const link = document.createElement("a");
    link.className = "reviewResourceLink";
    link.href = url.href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.title = raw;
    link.textContent = url.hostname.replace(/^www\./, "");
    link.setAttribute("aria-label", `${label}: ${raw} (opens in a new tab)`);
    value.replaceChildren(link);
  }
  if (!["approved", "rejected"].includes(submission.status)) return;
  for (const section of card.querySelectorAll(".submissionCardSection")) {
    const heading = section.querySelector(".detailEditSectionTitle, summary");
    if (
      !/^(submission|review|your|reviewer) notes$/i.test(
        heading?.textContent.trim() ?? "",
      )
    )
      continue;
    const content = section.querySelector(".sectionContent");
    if (!content) continue;
    const details = document.createElement("details");
    details.className = "reviewNotesDisclosure panelSurface detailCard";
    const summary = document.createElement("summary");
    summary.className = "fieldRow";
    const label = document.createElement("span");
    label.textContent = heading.textContent;
    const chevron = document.createElement("span");
    chevron.className = "reviewNotesChevron";
    chevron.setAttribute("aria-hidden", "true");
    chevron.innerHTML = getIconMarkup("chevron-right");
    summary.append(label, chevron);
    content.classList.remove("panelSurface", "detailCard");
    content.classList.add("reviewNotesBody");
    details.append(summary, content);
    section.replaceChildren(details);
  }
}
