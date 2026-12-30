import { refreshAppIcons } from "./app-icons";
import { scheduleIconName, scheduleDisplayIconName } from "./schedule-icons.js";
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

export function compactRangeLabel(start, end, showYear = false) {
  if (!start || !end) return rangeLabel(start, end);
  const format = (value) =>
    new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      ...(showYear || start.slice(0, 4) !== end.slice(0, 4) ? { year: "numeric" } : {}),
      timeZone: "UTC",
    }).format(new Date(`${value}T12:00:00Z`));
  if (start === end) return format(start);
  if (showYear && start.slice(0, 7) === end.slice(0, 7))
    return `${format(start).replace(`, ${start.slice(0, 4)}`, "")}–${Number(end.slice(8))}, ${start.slice(0, 4)}`;
  if (!showYear && start.slice(0, 7) === end.slice(0, 7))
    return `${format(start)}–${Number(end.slice(8))}`;
  return `${format(start)} – ${format(end)}`;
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

function openingTitle(row) {
  if (row.theme) return row.theme;
  if (row.event_type !== "general_admission") return row.event_type.replaceAll("_", " ");
  if (row.start_date !== row.end_date) return "Opening days";
  const date = new Date(`${row.start_date}T12:00:00Z`);
  return Number.isNaN(date.getTime())
    ? "Opening day"
    : new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" }).format(date);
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
    "icon",
    "theme_description",
    "opening_time",
    "closing_time",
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

// Ongoing season first, otherwise the nearest upcoming season. A reviewed past
// season can be shown when no current schedule exists, clearly marked as past.
export function selectVisibleSeason(items, now = new Date()) {
  const dated = items.filter((row) => {
    if (row.event_status !== "scheduled" || !row.start_date || !row.end_date)
      return false;
    return true;
  });
  const todayFor = (row) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: row.timezone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  const eligible = dated.filter((row) => row.end_date >= todayFor(row));
  if (eligible.length)
    return eligible.sort((a, b) => a.start_date.localeCompare(b.start_date))[0];
  return (
    dated
      .filter((row) => row.origin === "reviewed")
      .sort((a, b) => b.end_date.localeCompare(a.end_date))[0] ?? null
  );
}

export function hasUsefulSchedule(rows) {
  if (!rows.length) return false;
  if (
    rows.some(
      (row) =>
        row.theme ||
        row.event_type !== "general_admission" ||
        row.event_status !== "scheduled",
    )
  )
    return true;
  const sorted = [...rows].sort((a, b) => a.start_date.localeCompare(b.start_date));
  return sorted.some(
    (row, index) =>
      index > 0 &&
      (row.opening_time !== sorted[0].opening_time ||
        row.closing_time !== sorted[0].closing_time ||
        new Date(`${row.start_date}T12:00:00Z`) -
          new Date(`${sorted[index - 1].end_date}T12:00:00Z`) >
          86400000),
  );
}

export function createScheduleDisplay(
  root,
  api = { readFestivalSeasons, readSeasonDates },
  toggleRow = null,
) {
  let generation = 0;
  let available = false;
  function setAvailable(value) {
    available = value;
    if (!toggleRow) return;
    toggleRow.classList.toggle("panelRow--interactive", value);
    toggleRow.classList.toggle("has-schedule", value);
    for (const [name, content] of Object.entries({
      role: "button",
      tabindex: "0",
      "aria-controls": root.id,
      "aria-expanded": "false",
    })) {
      if (value) toggleRow.setAttribute(name, content);
      else toggleRow.removeAttribute(name);
    }
  }
  function toggle() {
    if (!available) return;
    root.hidden = !root.hidden;
    toggleRow.setAttribute("aria-expanded", String(!root.hidden));
  }
  toggleRow?.addEventListener("click", toggle);
  toggleRow?.addEventListener("keydown", (event) => {
    if (!available || !["Enter", " "].includes(event.key)) return;
    event.preventDefault();
    toggle();
  });
  return async function show(festival) {
    const current = ++generation;
    root.replaceChildren();
    root.hidden = true;
    setAvailable(false);
    if (!festival) return;
    try {
      const collection = await api.readFestivalSeasons(festival.id);
      if (current !== generation) return;
      const season = selectVisibleSeason(collection.items);
      if (!season) return;
      const { items } = await api.readSeasonDates(season.id);
      if (current !== generation) return;
      const sameOverview =
        season.start_date === festival.dateBegin && season.end_date === festival.dateEnd;
      if (!hasUsefulSchedule(items)) return;
      const card = element("div", null, "publicSchedule");
      const seasonToday = new Intl.DateTimeFormat("en-CA", {
        timeZone: season.timezone || "UTC",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
      if (season.end_date < seasonToday) {
        const context = element("div", null, "publicScheduleContext");
        context.append(
          element("span", `${season.label || "Past"} opening days`, "panelSectionTitle"),
          element("span", "Past season", "publicScheduleContextStatus"),
        );
        card.append(context);
      }
      if (season.schedule_completeness !== "complete")
        card.append(
          element("p", "More opening days may be announced.", "publicScheduleNote"),
        );
      const list = element("ul", null, "publicScheduleList");
      for (const group of groupOpenings(items)) {
        const first = group[0],
          last = group.at(-1);
        const dates = compactRangeLabel(
          first.start_date,
          last.end_date,
          !sameOverview || season.start_date.slice(0, 4) !== season.end_date.slice(0, 4),
        );
        const ordinaryRange =
          group.length > 1 && !first.theme && first.event_type === "general_admission";
        const item = element("li", null, "publicScheduleGroup panelRow sectionRow");
        const icon = element("i", null, "publicScheduleIcon");
        icon.setAttribute("data-renfo-icon", scheduleDisplayIconName(first.icon));
        icon.setAttribute("aria-hidden", "true");
        const iconSlot = element("span", null, "panelRowIcon sectionRowIcon");
        iconSlot.append(icon);
        item.append(iconSlot);
        item.append(
          element(
            "span",
            ordinaryRange ? dates : openingTitle(first),
            "publicScheduleGroupTitle",
          ),
        );
        if (!ordinaryRange)
          item.append(element("span", dates, "publicScheduleGroupDates"));
        const normalTime = (value) => value?.slice(0, 5) || null;
        if (
          !sameOverview ||
          normalTime(first.opening_time) !== normalTime(festival.timeBegin) ||
          normalTime(first.closing_time) !== normalTime(festival.timeEnd)
        )
          item.append(
            element(
              "p",
              hoursLabel(first.opening_time, first.closing_time),
              "publicScheduleNote",
            ),
          );
        if (first.event_status !== "scheduled")
          item.append(
            element(
              "p",
              first.event_status === "cancelled" ? "Cancelled" : "Postponed",
              "publicScheduleException",
            ),
          );
        if (first.theme_description)
          item.append(element("p", first.theme_description, "publicScheduleNote"));
        if (first.minimum_age != null)
          item.append(element("p", `Ages ${first.minimum_age}+`, "publicScheduleNote"));
        if (first.admission_type && first.admission_type !== "unknown")
          item.append(
            element("p", first.admission_type.replaceAll("_", " "), "publicScheduleNote"),
          );
        const link = ticketLink(first.ticket_url);
        if (link) item.append(link);
        list.append(item);
      }
      card.append(list);
      root.append(card);
      refreshAppIcons();
      setAvailable(true);
      root.hidden = Boolean(toggleRow);
    } catch {
      // No empty schedule card or obsolete cached schedule on a failed read.
      if (current === generation) {
        root.replaceChildren();
        root.hidden = true;
      }
    }
  };
}

// React consumes a presentation model; date ordering, grouping and official
// opening-day selection use the same tested domain functions as before.
export async function loadPublicScheduleModel(
  festival,
  api = { readFestivalSeasons, readSeasonDates },
) {
  const collection = await api.readFestivalSeasons(festival.id);
  const season = selectVisibleSeason(collection.items);
  if (!season) return null;
  const { items } = await api.readSeasonDates(season.id);
  if (!hasUsefulSchedule(items)) return null;
  const sameOverview =
    season.start_date === festival.dateBegin && season.end_date === festival.dateEnd;
  const seasonToday = new Intl.DateTimeFormat("en-CA", {
    timeZone: season.timezone || "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const normalTime = (value) => value?.slice(0, 5) || null;
  return {
    pastLabel:
      season.end_date < seasonToday ? `${season.label || "Past"} opening days` : null,
    incomplete: season.schedule_completeness !== "complete",
    groups: groupOpenings(items).map((group) => {
      const first = group[0],
        last = group.at(-1);
      const dates = compactRangeLabel(
        first.start_date,
        last.end_date,
        !sameOverview || season.start_date.slice(0, 4) !== season.end_date.slice(0, 4),
      );
      const ordinaryRange =
        group.length > 1 && !first.theme && first.event_type === "general_admission";
      const notes = [];
      if (
        !sameOverview ||
        normalTime(first.opening_time) !== normalTime(festival.timeBegin) ||
        normalTime(first.closing_time) !== normalTime(festival.timeEnd)
      )
        notes.push(hoursLabel(first.opening_time, first.closing_time));
      let ticket = null;
      try {
        const url = new URL(first.ticket_url);
        if (["https:", "http:"].includes(url.protocol)) ticket = url.href;
      } catch {}
      return {
        icon: scheduleIconName(first.icon),
        title: ordinaryRange ? dates : openingTitle(first),
        dates: ordinaryRange ? null : dates,
        hours: notes[0] ?? null,
        exception:
          first.event_status === "scheduled"
            ? null
            : first.event_status === "cancelled"
              ? "Cancelled"
              : "Postponed",
        notes: [
          first.theme_description,
          first.minimum_age != null ? `Ages ${first.minimum_age}+` : null,
          first.admission_type && first.admission_type !== "unknown"
            ? first.admission_type.replaceAll("_", " ")
            : null,
        ].filter(Boolean),
        ticket,
      };
    }),
  };
}
