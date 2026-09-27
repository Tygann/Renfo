import { scheduleIcons } from "./schedule-icons.js";
// @ts-check
import { escapeHtml } from "./editing.js";
import {
  readFestivalSeasons,
  readSeasonDates,
  seasonToForm,
  openingToForm,
  submitSchedule,
} from "./schedule-api.js";

const seasonFields = [
  ["label", "Season name", "text", true],
  ["year", "Year (optional)", "number"],
  ["startDate", "First date", "date"],
  ["endDate", "Last date", "date"],
  ["dateStatus", "Dates", ["tbd", "partial", "confirmed"]],
  ["eventStatus", "Event status", ["scheduled", "postponed", "cancelled"]],
  ["scheduleCompleteness", "Opening-day coverage", ["unknown", "partial", "complete"]],
  ["timezone", "Festival timezone (e.g. America/Chicago)", "text", true],
  ["ticketUrl", "Tickets URL (optional)", "url"],
];
export const openingFields = [
  ["startDate", "Opening date", "date", true],
  ["endDate", "Closing date", "date", true],
  ["openingTime", "Opens (optional)", "time"],
  ["closingTime", "Closes (optional)", "time"],
  ["lastEntryTime", "Last entry (optional)", "time"],
  [
    "eventType",
    "Event type",
    ["general_admission", "after_hours", "school_day", "camping", "special_event"],
  ],
  ["theme", "Theme (optional)", "text"],
  ["icon", "Icon (optional)", ["", ...scheduleIcons]],
  ["themeDescription", "Theme description (optional)", "text"],
  ["status", "Status", ["scheduled", "postponed", "cancelled"]],
  ["minimumAge", "Minimum age (optional)", "number"],
  ["admissionType", "Admission", ["unknown", "free", "included", "separate_ticket"]],
  ["ticketUrl", "Tickets URL (optional)", "url"],
];
export function fieldsMarkup(fields, values) {
  return fields
    .map(([name, label, type, required]) => {
      const value = values[name] ?? "";
      const control = Array.isArray(type)
        ? `<select data-field="${name}">${type.map((option) => `<option value="${option}" ${value === option ? "selected" : ""}>${option ? option.replaceAll("_", " ").replaceAll("-", " ") : "Default (calendar)"}</option>`).join("")}</select>`
        : `<input data-field="${name}" type="${type}" value="${escapeHtml(String(value))}" ${required ? "required" : ""} ${type === "time" ? 'step="1"' : ""}>`;
      return `<label class="scheduleField"><span>${label}</span>${control}</label>`;
    })
    .join("");
}
export function readFields(container) {
  return Object.fromEntries(
    [...container.querySelectorAll("[data-field]")].map((input) => [
      input.dataset.field,
      input.value === ""
        ? null
        : input.type === "number"
          ? Number(input.value)
          : input.value,
    ]),
  );
}

export async function openScheduleEditor(festival, getAccessToken, onSubmitted) {
  const dialog = document.createElement("dialog");
  dialog.className = "scheduleDialog glassOutline";
  dialog.setAttribute("aria-label", `Schedule for ${festival.name}`);
  dialog.innerHTML = `<h2>${escapeHtml(festival.name)} — Seasons & dates</h2>
    <button type="button" data-close>Close</button><p role="status">Loading schedules…</p><div data-body></div>`;
  document.body.append(dialog);
  dialog.addEventListener("close", () => dialog.remove());
  dialog.querySelector("[data-close]").onclick = () => dialog.close();
  dialog.showModal();
  const status = dialog.querySelector('[role="status"]');
  try {
    const collection = await readFestivalSeasons(festival.id);
    if (!dialog.isConnected) return;
    const body = dialog.querySelector("[data-body]");
    body.innerHTML = `<label class="scheduleField">Season<select data-season><option value="">Add a new season</option>${collection.items.map((row) => `<option value="${escapeHtml(row.id)}">${escapeHtml(row.label)} · ${escapeHtml(row.start_date ?? "TBD")} – ${escapeHtml(row.end_date ?? "TBD")}${row.needs_review ? " · imported, needs review" : ""}</option>`).join("")}</select></label>
      <p>Changes are submitted for review. Use a separate opening for each day when the gates close overnight. Leave unknown hours blank. “Complete” means every general-admission opening is included.</p>
      <form><fieldset data-edit-fields><div data-season-fields class="scheduleGrid"></div><h3>Opening days & special events</h3>
      <div data-openings></div><button type="button" data-add>Add opening</button>
      <h3>Source evidence</h3><label class="scheduleField">Official announcement URL<input data-source type="url" required></label>
      <label class="scheduleField">Source type<select data-source-type><option value="festival_website">Festival website</option><option value="official_social">Official social account</option><option value="organizer">Organizer</option><option value="ticketing">Official ticketing</option><option value="other">Other</option></select></label>
      <label class="scheduleField">Announcement excerpt<textarea data-excerpt required maxlength="2000"></textarea></label>
      <label class="scheduleField">Notes for reviewer<textarea data-notes maxlength="2000"></textarea></label></fieldset>
      <button type="submit">Submit for review</button></form>`;
    const select = body.querySelector("[data-season]");
    const form = body.querySelector("form");
    const openings = body.querySelector("[data-openings]");
    let target = null;
    let generation = 0;
    let retry = null;
    const retryStorageKey = `renfo.schedule.retry.${festival.id}`;
    let busy = false;
    function addOpening(value = {}) {
      const row = document.createElement("fieldset");
      row.className = "scheduleOpening";
      if (value.id != null) row.dataset.id = String(value.id);
      row.innerHTML = `<legend>${value.id != null ? `Existing opening #${escapeHtml(String(value.id))}` : "New opening"}</legend><div class="scheduleGrid">${fieldsMarkup(openingFields, value)}</div>${value.id != null ? "<p>To cancel this opening, change its status; its history will be retained.</p>" : '<button type="button" data-remove>Remove opening</button>'}`;
      row.querySelector("[data-remove]")?.addEventListener("click", () => row.remove());
      openings.append(row);
    }
    async function loadSeason() {
      const sequence = ++generation;
      form.querySelector("[data-edit-fields]").disabled = true;
      form.querySelector('[type="submit"]').disabled = true;
      status.textContent = "Loading season…";
      try {
        const season = collection.items.find((row) => row.id === select.value);
        const dates = season ? (await readSeasonDates(season.id)).items : [];
        if (sequence !== generation || !dialog.isConnected) return;
        target = season?.id ?? null;
        body.querySelector("[data-season-fields]").innerHTML = fieldsMarkup(
          seasonFields,
          seasonToForm(season),
        );
        openings.replaceChildren();
        dates.map(openingToForm).forEach(addOpening);
        retry = null;
        status.textContent = "";
        form.querySelector("[data-edit-fields]").disabled = false;
        form.querySelector('[type="submit"]').disabled = false;
      } catch (error) {
        status.textContent = error.message;
      }
    }
    select.addEventListener("change", loadSeason);
    body.querySelector("[data-add]").onclick = () => addOpening();
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (busy || !form.reportValidity()) return;
      const proposal = {
        festivalId: Number(festival.id),
        seasonId: target,
        expectedVersion: collection.scheduleVersion,
        season: readFields(body.querySelector("[data-season-fields]")),
        dates: [...openings.children].map((row) => ({
          id: row.dataset.id ? Number(row.dataset.id) : null,
          ...readFields(row),
        })),
        evidence: [
          {
            url: body.querySelector("[data-source]").value,
            sourceType: body.querySelector("[data-source-type]").value,
            excerpt: body.querySelector("[data-excerpt]").value,
            publishedAt: null,
          },
        ],
        submissionNotes: body.querySelector("[data-notes]").value || null,
      };
      const serialized = JSON.stringify(proposal);
      try {
        const saved = JSON.parse(sessionStorage.getItem(retryStorageKey) || "null");
        if (saved?.serialized === serialized && typeof saved.key === "string")
          retry = saved;
      } catch (_) {}
      if (!retry || retry.serialized !== serialized)
        retry = { serialized, key: crypto.randomUUID() };
      try {
        sessionStorage.setItem(retryStorageKey, JSON.stringify(retry));
      } catch (_) {}
      busy = true;
      [...dialog.querySelectorAll("button, input, select, textarea")].forEach(
        (control) => {
          control.disabled = true;
        },
      );
      status.textContent = "Submitting…";
      try {
        await submitSchedule(getAccessToken, proposal, retry.key);
        try {
          sessionStorage.removeItem(retryStorageKey);
        } catch (_) {}
        dialog.close();
        onSubmitted?.();
      } catch (error) {
        status.textContent =
          error.message === "stale_schedule_version"
            ? "This festival changed while you were editing. Copy your notes, close this editor, and reopen the latest schedule before submitting again."
            : `Submission failed: ${error.message}. Your entries are retained; retrying unchanged uses the same request key.`;
      } finally {
        busy = false;
        [...dialog.querySelectorAll("button, input, select, textarea")].forEach(
          (control) => {
            control.disabled = false;
          },
        );
      }
    });
    dialog.addEventListener("cancel", (event) => {
      if (busy) event.preventDefault();
    });
    await loadSeason();
  } catch (error) {
    status.textContent = error.message;
  }
}

export function renderScheduleProposal(submission) {
  const proposal = submission.proposal;
  const fieldList = (fields, value) =>
    `<dl>${fields.map(([key, label]) => `<dt>${escapeHtml(label)}</dt><dd>${escapeHtml(String(value?.[key] ?? "Unknown"))}</dd>`).join("")}</dl>`;
  return `<h3>Schedule proposal · festival #${escapeHtml(String(submission.festival_id))}</h3>
    <p>${proposal.seasonId ? "Update existing season" : "New season"} · based on schedule version ${escapeHtml(String(proposal.expectedVersion))}</p>
    ${fieldList(seasonFields, proposal.season)}
    <details><summary>Opening days (${proposal.dates.length})</summary>${proposal.dates.map((row) => `<h4>${row.id ? `Opening #${escapeHtml(String(row.id))}` : "New opening"}</h4>${fieldList(openingFields, row)}`).join("")}</details>
    <h4>Evidence</h4>${proposal.evidence
      .map((item) => {
        let href = "";
        try {
          const url = new URL(item.url);
          if (["https:", "http:"].includes(url.protocol)) href = url.href;
        } catch (_) {}
        return `<p>${escapeHtml(item.sourceType)}${item.publishedAt ? ` · ${escapeHtml(item.publishedAt)}` : ""}</p><p>${href ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(href)}</a>` : "Invalid source URL"}</p><blockquote>${escapeHtml(item.excerpt)}</blockquote>`;
      })
      .join("")}`;
}
