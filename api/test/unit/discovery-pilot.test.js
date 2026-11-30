import { expect, test } from "vitest";
import { readSpaceCoastAnnouncement } from "../../scripts/discovery-pilot.mjs";

const announcement = `<h1>Space Coast Renaissance Fair Vendor Application</h1>
<p>Event Location: Space Coast Daily Park, 5775 Stadium Parkway, Viera, FL 32940</p>
<p>Event Dates &amp; Times:<br>January 9-10 and January 16-17, 2027<br>10:00 AM – 6:00 PM</p>`;

test("the discovery pilot records each advertised opening and its hours", () => {
  const candidate = readSpaceCoastAnnouncement(announcement);
  expect(candidate.scheduleProposal.dates.map(day => day.startDate)).toEqual(["2027-01-09", "2027-01-10", "2027-01-16", "2027-01-17"]);
  expect(candidate.scheduleProposal.dates.at(-1)).toMatchObject({ openingTime: "10:00:00", closingTime: "18:00:00" });
});

test("unexpected venue or longer date blocks require review", () => {
  expect(readSpaceCoastAnnouncement(announcement.replace("5775", "5776"))).toBeNull();
  expect(readSpaceCoastAnnouncement(announcement.replace("9-10", "9-12"))).toBeNull();
});
