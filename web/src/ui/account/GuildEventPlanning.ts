import type { EventItem } from "./GuildFeed";

export function meetingPointFromDraft(latitude: string, longitude: string) {
  const a = latitude.trim(),
    b = longitude.trim();
  if (!a && !b) return undefined;
  const lat = Number(a),
    lng = Number(b);
  if (
    !a ||
    !b ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  )
    throw Error("Enter both valid meeting-point coordinates.");
  return { latitude: lat, longitude: lng };
}
export function guildMeetingMapURL(point: { latitude: number; longitude: number }) {
  const url = new URL("https://maps.apple.com/");
  url.searchParams.set("ll", `${point.latitude},${point.longitude}`);
  url.searchParams.set("q", "Guild meeting point");
  return url.href;
}
function icalEscape(value: string) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}
function instant(value: string) {
  return new Date(value)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}
// RFC 5545 text values and line folding, including UTF-8 multibyte names.
function fold(line: string) {
  const encoder = new TextEncoder();
  let result = "",
    width = 0;
  for (const character of line) {
    const size = encoder.encode(character).byteLength;
    if (width + size > 75) {
      result += "\r\n ";
      width = 1;
    }
    result += character;
    width += size;
  }
  return result;
}
export function guildEventICS(event: EventItem, alarm: boolean, now = new Date()) {
  const fields = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Renfo//Guild Events//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    "UID:" + icalEscape(event.id) + "@renfo.app",
    "DTSTAMP:" + instant(now.toISOString()),
    "DTSTART:" + instant(event.startsAt),
    "DTEND:" + instant(event.endsAt),
    "SUMMARY:" + icalEscape(event.title),
    "LOCATION:" + icalEscape(event.meetingSpot),
  ];
  if (event.meetingPoint) {
    const point = meetingPointFromDraft(
      String(event.meetingPoint.latitude),
      String(event.meetingPoint.longitude),
    );
    if (point) fields.push(`GEO:${point.latitude};${point.longitude}`);
  }
  if (alarm)
    fields.push(
      "BEGIN:VALARM",
      "TRIGGER:-PT1H",
      "ACTION:DISPLAY",
      "DESCRIPTION:Check Renfo for current guild event details.",
      "END:VALARM",
    );
  fields.push("END:VEVENT", "END:VCALENDAR");
  return fields.map(fold).join("\r\n") + "\r\n";
}
export function downloadGuildEvent(event: EventItem, alarm: boolean) {
  const url = URL.createObjectURL(
    new Blob([guildEventICS(event, alarm)], { type: "text/calendar;charset=utf-8" }),
  );
  const element = document.createElement("a");
  element.href = url;
  element.download = "renfo-event.ics";
  document.body.append(element);
  element.click();
  element.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
