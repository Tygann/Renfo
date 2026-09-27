// @ts-check
import { readFestivalSeasons, readSeasonDates } from "./schedule-api.js";

export function calendarLabel(value) {
  if (!value) return "TBD";
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isNaN(date.getTime())
    ? "TBD"
    : new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      }).format(date);
}

export function rangeLabel(start, end) {
  return start && start === end
    ? calendarLabel(start)
    : `${calendarLabel(start)} – ${calendarLabel(end)}`;
}

export function hoursLabel(open, close) {
  const format = (value) => {
    if (!value) return null;
    const [hour, minute] = value.split(":").map(Number);
    return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour >= 12 ? "PM" : "AM"}`;
  };
  const start = format(open),
    end = format(close);
  if (!start && !end) return "Hours not announced";
  return `${start ? `Opens ${start}` : "Opening time not announced"} · ${end ? `Closes ${end}` : "Closing time not announced"}`;
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function ticketLink(url) {
  try {
    const parsed = new URL(url);
    if (!["https:", "http:"].includes(parsed.protocol)) return null;
    const link = element("a", "Tickets");
    link.href = parsed.href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    return link;
  } catch {
    return null;
  }
}

// Group adjacent single-day openings only when every displayed detail agrees.
// This is presentation grouping; the underlying daily records stay separate.
export function groupOpenings(items) {
  const groups = [];
  const keys = [
    "theme",
    "theme_description",
    "opening_time",
    "closing_time",
    "last_entry_time",
    "event_type",
    "event_status",
    "minimum_age",
    "admission_type",
    "ticket_url",
  ];
  for (const row of [...items].sort((a, b) => a.start_date.localeCompare(b.start_date))) {
    const previous = groups.at(-1)?.at(-1);
    const adjacent =
      previous &&
      new Date(`${row.start_date}T12:00:00Z`) -
        new Date(`${previous.end_date}T12:00:00Z`) ===
        86400000;
    if (
      row.theme &&
      adjacent &&
      row.start_date === row.end_date &&
      previous.start_date === previous.end_date &&
      row.event_status === "scheduled" &&
      keys.every((key) => row[key] === previous[key])
    )
      groups.at(-1).push(row);
    else groups.push([row]);
  }
  return groups;
}

// Per-panel generation guards protect both festival and season navigation.
export function createScheduleDisplay(
  root,
  api = { readFestivalSeasons, readSeasonDates },
) {
  let generation = 0;
  return async function show(festival) {
    const current = ++generation;
    root.replaceChildren();
    root.hidden = !festival;
    if (!festival) return;
    const header = element("div", null, "publicScheduleHeader");
    header.append(element("h3", "Schedule", "publicScheduleTitle"));
    root.append(header);
    const status = element("p", "Loading schedule…");
    status.setAttribute("role", "status");
    root.append(status);
    try {
      const collection = await api.readFestivalSeasons(festival.id);
      if (current !== generation) return;
      if (!collection.items.length) {
        status.textContent = "No season schedule is available yet.";
        return;
      }
      const label = element("label", null, "publicSchedulePicker");
      const select = element("select");
      select.setAttribute("aria-label", "Festival season");
      for (const row of collection.items) {
        const option = element(
          "option",
          `${row.label}${row.event_status !== "scheduled" ? ` · ${row.event_status}` : ""}`,
        );
        option.value = row.id;
        select.append(option);
      }
      const match = collection.items.find(
        (row) =>
          row.event_status === "scheduled" &&
          row.start_date === festival.dateBegin &&
          row.end_date === festival.dateEnd,
      );
      select.value = match?.id ?? collection.legacySeasonId ?? collection.items[0].id;
      if (!select.value) select.value = collection.items[0].id;
      label.append(select);
      if (collection.items.length > 1) header.append(label);
      else
        header.append(element("span", collection.items[0].label, "publicScheduleSeason"));
      const content = element("div");
      root.append(content);
      let selection = 0;
      async function load() {
        const request = ++selection;
        const row = collection.items.find((item) => item.id === select.value);
        content.replaceChildren();
        status.textContent = "Loading opening days…";
        const summary = element("div", null, "publicScheduleSummary");
        if (row.start_date !== festival.dateBegin || row.end_date !== festival.dateEnd)
          summary.append(
            element("p", rangeLabel(row.start_date, row.end_date), "publicScheduleRange"),
          );
        if (row.event_status !== "scheduled")
          summary.append(
            element(
              "strong",
              row.event_status === "cancelled" ? "Season cancelled" : "Season postponed",
            ),
          );
        if (row.needs_review)
          summary.append(
            element("p", "Dates awaiting confirmation.", "publicScheduleNote"),
          );
        const tickets = ticketLink(row.ticket_url);
        if (tickets) summary.append(tickets);
        content.append(summary);
        try {
          const dates = await api.readSeasonDates(row.id);
          if (current !== generation || request !== selection) return;
          status.textContent = "";
          content.append(
            element(
              "p",
              dates.items.length === 0
                ? "Daily schedule coming soon. Check the festival website before planning your visit."
                : row.schedule_completeness === "complete"
                  ? "Opening days · Times local to the festival"
                  : "More opening days may be announced.",
              "publicScheduleNote",
            ),
          );
          const list = element("ul", null, "publicScheduleList");
          for (const group of groupOpenings(dates.items)) {
            const grouped = group.length > 1;
            const shell = element("li", null, "publicScheduleGroup");
            const details = element("details");
            const heading = element("summary");
            const first = group[0],
              last = group[group.length - 1];
            const title = first.theme || rangeLabel(first.start_date, last.end_date);
            heading.append(element("span", title, "publicScheduleGroupTitle"));
            heading.append(
              element(
                "span",
                rangeLabel(first.start_date, last.end_date),
                "publicScheduleGroupDates",
              ),
            );
            details.append(heading);
            const rows = element("div", null, "publicScheduleDays");
            for (const opening of group) {
              const item = element("div", null, "publicScheduleOpening");
              item.append(
                element("strong", rangeLabel(opening.start_date, opening.end_date)),
              );
              if (opening.event_type !== "general_admission")
                item.append(element("p", opening.event_type.replaceAll("_", " ")));
              if (opening.event_status !== "scheduled")
                item.append(
                  element(
                    "strong",
                    opening.event_status === "cancelled" ? "Cancelled" : "Postponed",
                  ),
                );
              item.append(
                element("p", hoursLabel(opening.opening_time, opening.closing_time)),
              );
              if (opening.last_entry_time)
                item.append(
                  element("p", `Last entry: ${opening.last_entry_time.slice(0, 5)}`),
                );
              if (opening.theme && !grouped)
                item.append(element("p", opening.theme, "publicScheduleTheme"));
              if (opening.theme_description)
                item.append(element("p", opening.theme_description));
              if (opening.minimum_age != null)
                item.append(element("p", `Ages ${opening.minimum_age}+`));
              if (opening.admission_type !== "unknown")
                item.append(element("p", opening.admission_type.replaceAll("_", " ")));
              const link = ticketLink(opening.ticket_url);
              if (link) item.append(link);
              if (grouped) rows.append(item);
              else {
                const single = element("li");
                single.append(item);
                list.append(single);
              }
            }
            if (grouped) {
              details.append(rows);
              shell.append(details);
              list.append(shell);
            }
          }
          content.append(list);
        } catch {
          if (current !== generation || request !== selection) return;
          status.textContent = "Opening days could not be loaded. Try again.";
          const retry = element("button", "Retry opening days");
          retry.type = "button";
          retry.onclick = load;
          content.append(retry);
        }
      }
      select.onchange = load;
      await load();
    } catch {
      if (current !== generation) return;
      status.textContent =
        "The season schedule is unavailable. The festival overview remains available.";
      const retry = element("button", "Retry schedule");
      retry.type = "button";
      retry.onclick = () => show(festival);
      root.append(retry);
    }
  };
}
