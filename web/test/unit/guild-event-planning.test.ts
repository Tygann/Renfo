import { expect, test } from "vitest";
import {
  guildEventICS,
  guildMeetingMapURL,
  meetingPointFromDraft,
} from "../../src/ui/account/GuildEventPlanning";
const event = {
  id: "fixture",
  title: "Campfire\r\nBEGIN:VEVENT; hello, 🌙",
  festivalId: 1,
  festivalName: "Faire",
  startsAt: "2027-10-09T10:00:00Z",
  endsAt: "2027-10-09T12:00:00Z",
  timezone: "UTC",
  meetingSpot: "Camp; Pavilion",
  meetingPoint: { latitude: 30, longitude: -97 },
  cancelled: false,
  revision: 1,
};
test("Calendar export preserves date instant, escapes meeting text and includes an alarm only on explicit choice", () => {
  const now = new Date("2027-01-01T00:00:00Z");
  const calendar = guildEventICS(event, false, now);
  expect(calendar).toContain("DTSTART:20271009T100000Z");
  expect(calendar).toContain("SUMMARY:Campfire\\nBEGIN:VEVENT\\; hello\\, 🌙");
  expect(calendar).toContain("LOCATION:Camp\\; Pavilion");
  expect(calendar).toContain("GEO:30;-97");
  expect(calendar.match(/BEGIN:VEVENT/g)).toHaveLength(2); // second one is escaped text
  expect(calendar).not.toContain("\r\nBEGIN:VEVENT; hello");
  expect(calendar).not.toContain("VALARM");
  expect(guildEventICS(event, true, now)).toContain("TRIGGER:-PT1H");
});
test("Map point is optional and requires both finite valid coordinates; map link uses fixed Apple Maps host", () => {
  expect(meetingPointFromDraft("", "")).toBeUndefined();
  expect(() => meetingPointFromDraft("", "-97")).toThrow();
  expect(() => meetingPointFromDraft("91", "-97")).toThrow();
  expect(meetingPointFromDraft("30", "-97")).toEqual(event.meetingPoint);
  const url = new URL(guildMeetingMapURL(event.meetingPoint));
  expect(url.origin).toBe("https://maps.apple.com");
  expect(url.searchParams.get("ll")).toBe("30,-97");
});
