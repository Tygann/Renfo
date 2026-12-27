import {
  readFestivalSeasons,
  readSeasonDates,
  seasonToForm,
  openingToForm,
} from "./schedule-api.js";
import { openingFields, fieldsMarkup, readFields } from "./schedule-ui.js";
import { selectVisibleSeason, rangeLabel } from "./schedule-display.js";

const cleanTime = (value) => (value ? value.slice(0, 5) : null);
const el = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
};

// A single draft, mounted inside Edit Festival; no nested form or modal.
export async function createInlineSchedule(
  root,
  festival,
  inputs,
  _getToken,
  isCurrent = () => true,
  userId = "",
  notesInput = null,
) {
  const generation = crypto.randomUUID();
  root.dataset.generation = generation;
  const dateRows = Object.values(inputs).map((input) =>
    input.closest(".detailEditRow, .sectionRow"),
  );
  // The React shell owns the four native date inputs. Its host supplies
  // disjoint slots for the remaining legacy schedule controls, never moving
  // or removing React-owned date rows. Standalone legacy test harnesses can
  // continue to use the original fully imperative host.
  const reactManaged = root.hasAttribute("data-react-inline-schedule");
  const dateSection = root.querySelector("[data-react-schedule-date-section]");
  const contentRoot = reactManaged ? root.querySelector("[data-schedule-content]") : root;
  const extraControls = reactManaged
    ? root.querySelector("[data-schedule-extra-controls]")
    : null;
  const restoreRoot = reactManaged ? root.querySelector("[data-schedule-restore]") : root;
  if (!reactManaged) {
    const originalSection = dateRows[0]?.closest(".detailEditSection");
    if (originalSection && !root.contains(originalSection)) originalSection.before(root);
  } else {
    dateSection.hidden = true;
    restoreRoot.replaceChildren();
    extraControls.replaceChildren();
  }
  contentRoot.replaceChildren(el("p", "Loading dates and schedule…", "sectionRowMeta"));
  const collection = await readFestivalSeasons(festival.id);
  const selected =
    selectVisibleSeason(collection.items) ??
    collection.items.find(
      (season) =>
        season.event_status === "scheduled" &&
        season.date_status === "tbd" &&
        (season.year == null || season.year >= new Date().getFullYear()),
    );
  const existing = selected
    ? (await readSeasonDates(selected.id)).items.map(openingToForm)
    : [];
  if (root.dataset.generation !== generation || !isCurrent()) return null;
  const baseline = seasonToForm(selected ?? {});
  if (!selected) Object.assign(baseline, { label: "New season", year: null });
  const usual = {
    openingTime: cleanTime(festival.timeBegin),
    closingTime: cleanTime(festival.timeEnd),
  };
  inputs.start.value = baseline.startDate || "";
  inputs.end.value = baseline.endDate || "";
  inputs.open.value = usual.openingTime || "";
  inputs.close.value = usual.closingTime || "";
  contentRoot.innerHTML = `${
    reactManaged
      ? ""
      : `<div class="detailEditSection">
    <p class="panelSectionTitle detailEditSectionTitle">Dates &amp; Hours</p>
    <section class="panelSurface detailCard sectionList" data-season-extra></section>
    <p class="sectionRowMeta">Usual hours apply to matching general-admission days. Different daily hours are preserved.</p>
    </div>`
  }
    <div class="detailEditSection"><div class="scheduleInlineHeading"><p class="panelSectionTitle detailEditSectionTitle">Schedule</p><button type="button" data-add aria-label="Add schedule entry">+</button></div>
    <section class="panelSurface detailCard sectionList" data-openings></section>
    <div data-composer hidden></div></div>
    <div class="detailEditSection" data-evidence hidden><p class="panelSectionTitle detailEditSectionTitle">Schedule source</p>
    <section class="panelSurface detailCard sectionList">
    <label class="detailEditRow scheduleInlineField"><span>Official source URL</span><input type="url" data-source></label>
    <label class="detailEditRow scheduleInlineField"><span>Source type</span><select data-source-type><option value="festival_website">Festival website</option><option value="official_social">Official social account</option><option value="organizer">Organizer</option><option value="ticketing">Official ticketing</option></select></label>
    <label class="detailEditRow scheduleInlineField"><span>Announcement details</span><textarea data-excerpt maxlength="2000"></textarea></label>
    </section></div>`;
  const extras = reactManaged ? extraControls : root.querySelector("[data-season-extra]");
  extras.innerHTML = fieldsMarkup(
    [
      ["timezone", "Festival timezone", "text"],
      ["eventStatus", "Event status", ["scheduled", "postponed", "cancelled"]],
    ],
    baseline,
  );
  extras.querySelectorAll(".scheduleField").forEach((node) => {
    node.className = "detailEditRow scheduleInlineField";
  });
  // Move the existing controls, retaining their references and native row styles.
  if (!reactManaged) {
    for (const row of dateRows.reverse()) if (row) extras.prepend(row);
  } else dateSection.hidden = false;
  for (const input of Object.values(inputs)) {
    input.disabled = false;
    input.title = "";
  }
  const rows = root.querySelector("[data-openings]");
  const composer = root.querySelector("[data-composer]");
  let dates = structuredClone(existing);
  const storageKey = `renfo.inlineSchedule.${userId}.${festival.id}`;
  const baselineDates = JSON.stringify(existing);
  const initial = () => ({
    start: baseline.startDate,
    end: baseline.endDate,
    open: usual.openingTime,
    close: usual.closingTime,
  });
  function changed() {
    const old = initial();
    return (
      Object.entries(inputs).some(([key, input]) => (input.value || null) !== old[key]) ||
      JSON.stringify(dates) !== baselineDates ||
      JSON.stringify(readFields(extras)) !==
        JSON.stringify({
          timezone: baseline.timezone || null,
          eventStatus: baseline.eventStatus,
        })
    );
  }
  function sync() {
    root.querySelector("[data-evidence]").hidden = !changed();
  }
  function render() {
    rows.replaceChildren();
    if (!dates.length)
      rows.append(
        el(
          "p",
          "Add opening days, themed weekends, or special events if needed.",
          "sectionRow sectionRowMeta",
        ),
      );
    dates.forEach((date, index) => {
      const button = el("button", null, "sectionRow scheduleInlineEntry");
      button.type = "button";
      button.append(
        el(
          "span",
          date.theme || rangeLabel(date.startDate, date.endDate),
          "sectionRowTitle",
        ),
      );
      button.append(
        el(
          "span",
          `${rangeLabel(date.startDate, date.endDate)}${date.status !== "scheduled" ? ` · ${date.status}` : ""}`,
          "sectionRowMeta",
        ),
      );
      button.onclick = () => edit(date, index);
      rows.append(button);
    });
    sync();
  }
  function edit(value, index = null) {
    composer.hidden = false;
    const defaults = {
      startDate: inputs.start.value || null,
      endDate: inputs.start.value || null,
      openingTime: inputs.open.value || null,
      closingTime: inputs.close.value || null,
      eventType: "general_admission",
      status: "scheduled",
      admissionType: "unknown",
      ...value,
    };
    composer.innerHTML = `<section class="panelSurface detailCard scheduleInlineComposer"><div data-fields>${fieldsMarkup(openingFields, defaults)}</div>
      ${index == null ? '<label class="scheduleField">Repeat on these days within the date range<div data-weekdays></div></label><p class="sectionRowMeta">Select days to create separate daily openings. Leave unselected only for one continuous event.</p>' : '<p class="sectionRowMeta">Cancel an existing opening using its status to preserve history.</p>'}
      <button type="button" data-save>Add to draft</button><button type="button" data-cancel>Cancel</button>${index != null && value.id == null ? '<button type="button" data-remove>Remove</button>' : ""}<p role="status"></p></section>`;
    if (index == null)
      ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].forEach((name, day) => {
        const label = el("label", name);
        const checkbox = el("input");
        checkbox.type = "checkbox";
        checkbox.value = day;
        label.prepend(checkbox);
        composer.querySelector("[data-weekdays]").append(label);
      });
    composer.querySelector("[data-cancel]").onclick = () => {
      composer.replaceChildren();
      composer.hidden = true;
    };
    composer.querySelector("[data-remove]")?.addEventListener("click", () => {
      dates.splice(index, 1);
      composer.replaceChildren();
      composer.hidden = true;
      render();
    });
    composer.querySelector("[data-save]").onclick = () => {
      const fields = [...composer.querySelectorAll("input,select,textarea")];
      if (fields.some((input) => !input.reportValidity())) return;
      const next = {
        id: value.id ?? null,
        ...readFields(composer.querySelector("[data-fields]")),
      };
      if (!next.startDate || !next.endDate || next.startDate > next.endDate) {
        composer.querySelector('[role="status"]').textContent =
          "Enter a valid date range.";
        return;
      }
      const weekdays = [
        ...composer.querySelectorAll("[data-weekdays] input:checked"),
      ].map((input) => Number(input.value));
      const added = [];
      if (weekdays.length) {
        if ((Date.parse(next.endDate) - Date.parse(next.startDate)) / 86400000 > 400) {
          composer.querySelector('[role="status"]').textContent =
            "Choose a date range no longer than 400 days.";
          return;
        }
        for (
          let stamp = Date.parse(next.startDate + "T12:00:00Z");
          stamp <= Date.parse(next.endDate + "T12:00:00Z");
          stamp += 86400000
        ) {
          if (weekdays.includes(new Date(stamp).getUTCDay())) {
            const date = new Date(stamp).toISOString().slice(0, 10);
            added.push({ ...next, startDate: date, endDate: date });
          }
          if (added.length > 400) break;
        }
      } else added.push(next);
      if (!added.length || dates.length + added.length > 400) {
        composer.querySelector('[role="status"]').textContent =
          "Select matching days; the maximum is 400 openings.";
        return;
      }
      // One reviewed icon selection applies to matching days of this theme.
      if (
        index != null &&
        value.theme &&
        next.theme === value.theme &&
        next.icon !== value.icon
      ) {
        dates = dates.map((row) =>
          row.theme === value.theme ? { ...row, icon: next.icon } : row,
        );
      }
      if (index != null) dates.splice(index, 1, ...added);
      else dates.push(...added);
      composer.replaceChildren();
      composer.hidden = true;
      render();
    };
  }
  root.querySelector("[data-add]").onclick = () => edit({});
  root.addEventListener("input", sync);
  root.addEventListener("change", sync);
  render();
  const saved = JSON.parse(sessionStorage.getItem(storageKey) || "null");
  if (saved) {
    const restore = el(
      "button",
      "Restore previous schedule draft",
      "scheduleRestoreDraft",
    );
    restore.type = "button";
    restore.onclick = () => {
      const draft = JSON.parse(saved.serialized);
      if (
        draft.seasonId !== (selected?.id ?? null) ||
        draft.expectedVersion !== collection.scheduleVersion
      ) {
        restore.textContent =
          "Previous draft is based on an older schedule. Review it in My Submissions before editing.";
        return;
      }
      inputs.start.value = draft.season.startDate || "";
      inputs.end.value = draft.season.endDate || "";
      if (saved.hours) {
        inputs.open.value = saved.hours.open;
        inputs.close.value = saved.hours.close;
      }
      if (notesInput) notesInput.value = draft.submissionNotes || "";
      extras.querySelector('[data-field="timezone"]').value = draft.season.timezone;
      extras.querySelector('[data-field="eventStatus"]').value = draft.season.eventStatus;
      dates = structuredClone(draft.dates);
      root.querySelector("[data-source]").value = draft.evidence[0].url;
      root.querySelector("[data-excerpt]").value = draft.evidence[0].excerpt;
      root.querySelector("[data-source-type]").value = draft.evidence[0].sourceType;
      render();
    };
    restoreRoot.prepend(restore);
  }
  return {
    changed,
    complete() {
      sessionStorage.removeItem(storageKey);
    },
    forgetAttempt() {
      sessionStorage.removeItem(storageKey);
    },
    prepare(notes) {
      if (!composer.hidden)
        throw new Error(
          "Add the open schedule entry to your draft or cancel it before submitting.",
        );
      if (!changed()) {
        if (sessionStorage.getItem(storageKey))
          throw new Error(
            "Restore the previous schedule draft before finishing this edit.",
          );
        return null;
      }
      const extra = readFields(extras);
      if (!extra.timezone)
        throw new Error("Enter the festival timezone before submitting date changes.");
      const url = root.querySelector("[data-source]").value.trim(),
        excerpt = root.querySelector("[data-excerpt]").value.trim();
      if (!url || !excerpt)
        throw new Error(
          "Add the official source and announcement details for your date changes.",
        );
      const output = structuredClone(dates);
      for (const row of output)
        for (const [field, input] of [
          ["openingTime", inputs.open],
          ["closingTime", inputs.close],
        ]) {
          if (
            (input.value || null) !== usual[field] &&
            row.eventType === "general_admission" &&
            cleanTime(row[field]) === usual[field]
          )
            row[field] = input.value || null;
        }
      if (!output.length && (inputs.open.value || inputs.close.value)) {
        if (inputs.start.value && inputs.start.value === inputs.end.value)
          output.push({
            id: null,
            startDate: inputs.start.value,
            endDate: inputs.end.value,
            openingTime: inputs.open.value || null,
            closingTime: inputs.close.value || null,
            lastEntryTime: null,
            eventType: "general_admission",
            status: "scheduled",
            admissionType: "unknown",
            theme: null,
            themeDescription: null,
            minimumAge: null,
            ticketUrl: null,
          });
        else
          throw new Error(
            "Add the actual opening days to apply hours to this season. Use + and select the days it opens.",
          );
      }
      const startDate = inputs.start.value || null,
        endDate = inputs.end.value || null;
      const proposal = {
        festivalId: Number(festival.id),
        seasonId: selected?.id ?? null,
        expectedVersion: collection.scheduleVersion,
        season: {
          ...baseline,
          ...extra,
          label:
            selected?.label ||
            (startDate ? startDate.slice(0, 4) : "Dates to be announced"),
          year: startDate ? Number(startDate.slice(0, 4)) : null,
          startDate,
          endDate,
          dateStatus:
            startDate && endDate ? "confirmed" : startDate || endDate ? "partial" : "tbd",
          scheduleCompleteness: output.length
            ? baseline.scheduleCompleteness === "complete" &&
              startDate === baseline.startDate &&
              endDate === baseline.endDate
              ? "complete"
              : "partial"
            : "unknown",
        },
        dates: output,
        evidence: [
          {
            url,
            sourceType: root.querySelector("[data-source-type]").value,
            excerpt,
            publishedAt: null,
          },
        ],
        submissionNotes: notes || null,
      };
      const serialized = JSON.stringify(proposal);
      let pending = JSON.parse(sessionStorage.getItem(storageKey) || "null");
      if (pending && pending.serialized !== serialized)
        throw new Error(
          "A previous schedule request is unresolved. Restore its unchanged draft before retrying.",
        );
      pending ??= {
        serialized,
        hours: { open: inputs.open.value, close: inputs.close.value },
      };
      sessionStorage.setItem(storageKey, JSON.stringify(pending));
      return proposal;
    },
  };
}
