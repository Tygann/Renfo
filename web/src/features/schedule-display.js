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
    root.append(element("h3", "Seasons & opening days", "panelSectionTitle"));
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
      const label = element("label", "Season", "scheduleField");
      const select = element("select");
      select.setAttribute("aria-label", "Festival season");
      for (const row of collection.items) {
        const option = element(
          "option",
          `${row.label} · ${rangeLabel(row.start_date, row.end_date)}${row.event_status !== "scheduled" ? ` · ${row.event_status}` : ""}`,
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
      root.append(label);
      const content = element("div");
      root.append(content);
      let selection = 0;
      async function load() {
        const request = ++selection;
        const row = collection.items.find((item) => item.id === select.value);
        content.replaceChildren();
        status.textContent = "Loading opening days…";
        const summary = element("div", null, "publicScheduleSummary");
        summary.append(element("p", rangeLabel(row.start_date, row.end_date)));
        if (row.event_status !== "scheduled")
          summary.append(
            element(
              "strong",
              row.event_status === "cancelled" ? "Season cancelled" : "Season postponed",
            ),
          );
        summary.append(
          element(
            "p",
            row.timezone
              ? `Times local to the festival · ${row.timezone}`
              : "Festival timezone has not been verified.",
          ),
        );
        if (row.needs_review)
          summary.append(element("p", "Previously listed dates; awaiting verification."));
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
                ? "Individual opening days have not been listed. The season range does not mean the festival is open every day."
                : row.schedule_completeness === "complete"
                  ? "All general-admission opening days are listed below."
                  : "Partial schedule. Additional opening days may not be listed yet.",
            ),
          );
          const list = element("ul", null, "publicScheduleList");
          for (const opening of dates.items) {
            const item = element("li", null, "publicScheduleOpening");
            item.append(
              element("strong", rangeLabel(opening.start_date, opening.end_date)),
            );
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
            if (opening.theme)
              item.append(element("p", opening.theme, "publicScheduleTheme"));
            if (opening.theme_description)
              item.append(element("p", opening.theme_description));
            if (opening.minimum_age != null)
              item.append(element("p", `Ages ${opening.minimum_age}+`));
            if (opening.admission_type !== "unknown")
              item.append(element("p", opening.admission_type.replaceAll("_", " ")));
            const link = ticketLink(opening.ticket_url);
            if (link) item.append(link);
            list.append(item);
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
