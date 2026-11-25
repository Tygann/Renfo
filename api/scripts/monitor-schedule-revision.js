const DAY_MS = 86_400_000;

function dayNumber(value) {
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value)
    throw new Error("Expected a calendar date in YYYY-MM-DD format.");
  return timestamp;
}

function reviseSchedule(proposal, { recurring, expiredTicketUrls = [] } = {}) {
  const result = structuredClone(proposal);
  const { season, dates } = result;
  const start = dayNumber(season.startDate);
  const end = dayNumber(season.endDate);
  if (recurring) {
    if (start > end || end - start > 366 * DAY_MS) throw new Error("Invalid recurring season range.");
    const { weekdays, extraDates = {}, excludedDates = [] } = recurring;
    if (!Object.keys(weekdays).length || Object.keys(weekdays).some(day => !/^[0-6]$/.test(day)))
      throw new Error("Use weekday keys 0 (Sunday) through 6 (Saturday).");
    for (const date of [...Object.keys(extraDates), ...excludedDates]) {
      const day = dayNumber(date);
      if (day < start || day > end) throw new Error("Recurring exception falls outside the season.");
    }
    for (let timestamp = start; timestamp <= end; timestamp += DAY_MS) {
      const day = new Date(timestamp);
      const date = day.toISOString().slice(0, 10);
      const weekday = day.getUTCDay();
      const extra = Object.hasOwn(extraDates, date);
      if (excludedDates.includes(date) || (!extra && !Object.hasOwn(weekdays, weekday))) continue;
      if (dates.some(opening => opening.eventType === "general_admission" && opening.startDate <= date && opening.endDate >= date)) continue;
      const hours = extra ? extraDates[date] : weekdays[weekday];
      dates.push({ id: null, startDate: date, endDate: date, eventType: "general_admission", status: "scheduled",
        admissionType: "unknown", openingTime: hours?.openingTime ?? null, closingTime: hours?.closingTime ?? null });
    }
    dates.sort((left, right) => left.startDate.localeCompare(right.startDate));
    if (season.scheduleCompleteness === "unknown" && dates.length) season.scheduleCompleteness = "partial";
  }
  for (const entry of [season, ...dates]) {
    if (expiredTicketUrls.includes(entry.ticketUrl)) entry.ticketUrl = null;
  }
  return result;
}

module.exports = { reviseSchedule };
