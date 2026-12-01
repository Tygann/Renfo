import { normalizeNewFestivalSchedule } from "./festival-schedules.js";
import { sanitizeProposedFestivalForCreate } from "./festival-submissions.js";
export const sourceUrl = "https://spacecoastrenaissancefair.com/vendor-registration";
export const treasureCoastUrl = "https://treasurecoastrenaissancefestival.com/";
export const discoveryDirectoryUrl = "https://www.renfairedirectory.com/";
export const orlandoUrl = "https://www.orlandorenaissancefestival.com/";
export const renlistUrl = "https://www.therenlist.com/all-fairs";
export const renfestUrl = "https://www.renfest.org/festivals";
export const capeMayUrl = "https://www.capemayrenfaire.com/faq";
export const capeMayIdentity = { name: "Cape May Renaissance Faire", city: "Cape May Court House", state: "NJ" };
export const canterburyUrl = "https://canterburyfaire.com/about/";
export const canterburyIdentity = { name: "Canterbury Renaissance Faire", city: "Silverton", state: "OR" };
export const centralCoastUrl = "https://ccrenfaire.com/frequently-asked-questions/";
export const centralCoastIdentity = { name: "Central Coast Renaissance Festival", city: "San Luis Obispo", state: "CA" };
export const bayAreaUrl = "https://bayarearenfest.com/faq/";
export const bayAreaIdentity = { name: "Bay Area Renaissance Festival", city: "Dade City", state: "FL" };
export const pittsburghUrl = "https://www.pittsburghrenfest.com/";
export const pittsburghIdentity = { name: "Pittsburgh Renaissance Festival", city: "West Newton", state: "PA" };

const MAX_BYTES = 512 * 1024;
const months = "January February March April May June July August September October November December".split(" ");

export async function readBounded(url, fetcher = fetch, headers) {
  const response = await fetcher(url, { headers, redirect: "manual", signal: AbortSignal.timeout(12000) });
  if (!response.ok || !response.body || response.headers.get("X-Renfo-Data-State") === "stale")
    throw new Error(`Source unavailable: ${new URL(url).hostname} (HTTP ${response.status}).`);
  const decoder = new TextDecoder();
  let size = 0;
  let result = "";
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) throw new Error("Source exceeded the pilot download limit.");
    result += decoder.decode(chunk, { stream: true });
  }
  return result + decoder.decode();
}

function localTime(hour, minute, period) {
  return `${String(Number(hour) % 12 + (period.toUpperCase() === "PM" ? 12 : 0)).padStart(2, "0")}:${minute}`;
}

function announcementText(html) {
  return html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ").replace(/&amp;/gi, "&").replace(/&nbsp;/gi, " ")
    .replace(/&#0*39;|&#x0*27;|&apos;/gi, "'")
    .replace(/[–—]|&#821[12];/g, "-").replace(/\s+/g, " ");
}

function organizerSchedule(identity, sourceUrl, address, zip, timezone, dates, excerpt, evidence = []) {
  const year = dates[0].slice(0, 4);
  return { proposedFestival: { ...identity, address, zip, website: new URL("/", sourceUrl).href },
    sourceUrl, organizerClaim: excerpt,
    scheduleProposal: { season: { label: year, year: Number(year), startDate: dates[0], endDate: dates.at(-1),
      timezone, dateStatus: "confirmed", eventStatus: "scheduled", scheduleCompleteness: "complete" },
    dates: dates.map(date => ({ startDate: date, endDate: date, openingTime: "10:00", closingTime: "18:00",
      eventType: "general_admission", status: "scheduled", admissionType: "unknown" })),
    evidence: [{ url: sourceUrl, sourceType: "organizer", excerpt }, ...evidence] } };
}

export function readCentralCoastAnnouncement(html) {
  const claim = /The festival will take place on July 17 & 18, 2027, at Laguna Lake Park in San Luis Obispo, California\. Hours are 10 AM\s*-\s*6 PM\. Laguna Lake Park is located at 504 Madonna Road in San Luis Obispo\./i.exec(announcementText(html));
  if (!claim) return null;
  return organizerSchedule(centralCoastIdentity, centralCoastUrl, "504 Madonna Road", "93405", "America/Los_Angeles",
    ["2027-07-17", "2027-07-18"], claim[0], [{
      url: "https://www.slocity.org/Home/Components/FacilityDirectory/FacilityDirectory/6/2173",
      sourceType: "other", excerpt: "The city's Laguna Lake Park listing gives ZIP 93405 for 504 Madonna Road.",
    }]);
}

export function readBayAreaAnnouncement(faq, home) {
  const schedule = /We are open Saturdays and Sundays, February 20th\s*-\s*April 4th, 2027\. Festival hours are rain or shine from 10am\s*-\s*6pm\./i.exec(announcementText(faq));
  const venue = /MAIN ENTRANCE 12838 Auton Rd\., Dade City, FL 33525/i.exec(announcementText(home));
  if (!schedule || !venue) return null;
  const days = [];
  for (let day = Date.UTC(2027, 1, 20); day <= Date.UTC(2027, 3, 4); day += 86400000) {
    const date = new Date(day);
    if ([0, 6].includes(date.getUTCDay())) days.push(date.toISOString().slice(0, 10));
  }
  return organizerSchedule(bayAreaIdentity, bayAreaUrl, "12838 Auton Rd.", "33525", "America/New_York",
    days, schedule[0], [{ url: new URL("/", bayAreaUrl).href, sourceType: "organizer", excerpt: venue[0] }]);
}

export function readPittsburghAnnouncement(html) {
  const text = announcementText(html);
  const announcement = /we will see everyone in August of (20\d{2}) for our 20th anniversary/i.exec(text);
  const venue = /112 Renaissance Lane\s+West Newton, PA 15089/i.exec(text);
  if (!announcement || !venue || !/Pittsburgh Renaissance Festival/i.test(text)) return null;
  return {
    proposedFestival: { ...pittsburghIdentity, address: "112 Renaissance Lane", zip: "15089", website: pittsburghUrl },
    sourceUrl: pittsburghUrl,
    organizerClaim: `The organizer announces an August ${announcement[1]} return at 112 Renaissance Lane, West Newton, PA 15089. Exact opening days and hours are unverified.`,
    activeThrough: `${announcement[1]}-08-31`,
  };
}

export function readDiscoveryDirectory(html) {
  const leads = [];
  for (const [, path, card] of html.matchAll(/<a href="(\/event\/\d+)" class="event-card">([\s\S]*?)<\/a>/g)) {
    if (!/<span class="event-tag">(?:Renaissance Faire|Medieval Festival)<\/span>/.test(card)) continue;
    const name = announcementText(card.match(/<h3>([^<]+)<\/h3>/)?.[1] ?? "").trim();
    const location = card.match(/class="event-location">\s*&#128205;\s*([^<,]+),\s*([A-Z]{2})\b/);
    if (name && name.length <= 150 && location) {
      leads.push({ name, city: location[1].trim(), state: location[2], url: new URL(path, discoveryDirectoryUrl).href });
    }
    if (leads.length === 10) break;
  }
  return leads;
}

export function readOrlandoAnnouncement(html) {
  const text = announcementText(html);
  const season = text.match(/vendor applications are now closed for our (20\d{2}) season/i);
  const venue = text.match(/Festival Location\s+Southport Community Park\s+(\d+ E Landstreet(?: Road| Rd\.?)?),\s*Orlando,\s*FL,?\s*(\d{5})/i);
  const hours = text.match(/Dates & Times\s+Dec 5, 6, 12, 13, 19, & 20\s+10:00\s*AM to 5:30\s*PM/i);
  if (!season || !venue || !hours || !/The Orlando Renaissance Festival/i.test(text)) return null;
  const year = season[1];
  const dates = ["05", "06", "12", "13", "19", "20"].map(day => `${year}-12-${day}`);
  if (dates.some((date, index) => new Date(date).getUTCDay() !== (index % 2 ? 0 : 6))) return null;
  const proposedFestival = { name: "Orlando Renaissance Festival", address: venue[1], city: "Orlando", state: "FL",
    zip: venue[2], website: orlandoUrl };
  const organizerClaim = `The organizer lists Southport Community Park at ${venue[1]}, Orlando, FL ${venue[2]}, and six public openings in December ${year} from 10 a.m. to 5:30 p.m.`;
  return { proposedFestival, organizerClaim, sourceUrl: orlandoUrl,
    scheduleProposal: { season: { label: year, year: Number(year), startDate: dates[0], endDate: dates.at(-1),
      timezone: "America/New_York", dateStatus: "confirmed", eventStatus: "scheduled", scheduleCompleteness: "complete" },
    dates: dates.map(date => ({ startDate: date, endDate: date, openingTime: "10:00", closingTime: "17:30",
      eventType: "general_admission", status: "scheduled", admissionType: "unknown" })),
    evidence: [{ url: orlandoUrl, sourceType: "organizer", excerpt: `${hours[0]}. ${venue[0]}.` }] } };
}

export function readRenlistLeads(html) {
  return [...html.matchAll(/href="(\/fairs\/[a-z0-9-]+)">\s*<h4>([^<]+)<\/h4>\s*([^<,]+),\s*([A-Z]{2})\s*<\/a>/g)]
    .map(([, path, name, city, state]) => ({ name: announcementText(name).trim(), city: city.trim(), state, url: new URL(path, renlistUrl).href }));
}

export function readRenfestLeads(html) {
  const entries = [];
  for (const [, path, card] of html.matchAll(/<a href="(\/festivals\/[a-z0-9-]+)" class="festival-item\b[^"]*"[^>]*>([\s\S]*?)<\/a>/g)) {
    const details = /leading-snug">([^<]+)<\/span>\s*<span class="text-xs text-text-muted">([^<,]+),\s*([A-Z]{2})<\/span>/.exec(card);
    if (!details) continue;
    const [, name, city, state] = details;
    entries.push({ name: announcementText(name).trim(), city: city.trim(), state, url: new URL(path, renfestUrl).href });
  }
  return entries;
}

export function readRenfestHighlights(html) {
  return [...html.matchAll(/<h3\b[^>]*>\s*<a href="(\/festivals\/[a-z0-9-]+)"[^>]*>([^<]+)<\/a>\s*<\/h3>\s*<p\b[^>]*>\s*([^<,]+),\s*([A-Z]{2})\b/g)]
    .map(([, path, name, city, state]) => ({ name: announcementText(name).trim(), city: city.trim(), state,
      url: new URL(path, renfestUrl).href }));
}

export function readCapeMayAnnouncement(html) {
  const text = announcementText(html);
  const opening = /The Cape May Renaissance Faire is one weekend only, May 1-2, (20\d{2})\. The Faire is rain or shine\. The Faire runs from 11am-6pm each day\./i.exec(text);
  const venue = /For GPS to the Faire and paid parking:\s*(355 Court House South Dennis Road), Cape May Court House, NJ (08210)\b/i.exec(text);
  if (!opening || !venue) return null;
  const year = opening[1];
  const dates = [`${year}-05-01`, `${year}-05-02`];
  if (new Date(dates[0]).getUTCDay() !== 6) return null;
  return {
    proposedFestival: { ...capeMayIdentity, address: venue[1], zip: venue[2], website: new URL("/", capeMayUrl).href },
    sourceUrl: capeMayUrl,
    organizerClaim: `The organizer confirms May 1 and 2, ${year}, from 11 a.m. to 6 p.m. and gives ${venue[1]} as the faire address.`,
    scheduleProposal: {
      season: { label: year, year: Number(year), startDate: dates[0], endDate: dates[1], timezone: "America/New_York",
        dateStatus: "confirmed", eventStatus: "scheduled", scheduleCompleteness: "complete" },
      dates: dates.map(date => ({ startDate: date, endDate: date, openingTime: "11:00", closingTime: "18:00",
        eventType: "general_admission", status: "scheduled", admissionType: "unknown" })),
      evidence: [{ url: capeMayUrl, sourceType: "organizer", excerpt: `${opening[0]} ${venue[0]}` }],
    },
  };
}

export function readCanterburyAnnouncement(html) {
  const text = announcementText(html);
  const schedule = /July 17, 18 & 24, 25 (2027)\s+10am-6pm daily/i.exec(text);
  const venue = /6569 Valley View Rd,\s*Silverton, OR,\s*97381/i.exec(text);
  if (!schedule || !venue || !/17th Annual Canterbury Renaissance/i.test(text)) return null;
  const dates = ["17", "18", "24", "25"].map(day => `2027-07-${day}`);
  const organizerClaim = "The organizer gives four July 2027 openings from 10 a.m. to 6 p.m. and identifies the faire grounds at 6569 Valley View Rd in Silverton.";
  return {
    proposedFestival: { ...canterburyIdentity, address: "6569 Valley View Rd", zip: "97381", website: "https://canterburyfaire.com/" },
    sourceUrl: canterburyUrl, organizerClaim,
    scheduleProposal: {
      season: { label: "2027", year: 2027, startDate: dates[0], endDate: dates.at(-1), timezone: "America/Los_Angeles",
        dateStatus: "confirmed", eventStatus: "scheduled", scheduleCompleteness: "complete" },
      dates: dates.map(date => ({ startDate: date, endDate: date, openingTime: "10:00", closingTime: "18:00",
        eventType: "general_admission", status: "scheduled", admissionType: "unknown" })),
      evidence: [{ url: canterburyUrl, sourceType: "organizer", excerpt: `${schedule[0]}. ${venue[0]}.` }],
    },
  };
}

export function readStructuredFestival(html, url, identity, timezone) {
  const scheduled = "https://schema.org/EventScheduled";
  const offline = "https://schema.org/OfflineEventAttendanceMode";
  const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00[+-]\d{2}:\d{2}$/;
  for (const [, json] of html.matchAll(/<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data;
    try { data = JSON.parse(json); } catch { continue; }
    const graph = data?.["@graph"];
    if (!Array.isArray(graph)) continue;
    const festival = graph.find(node => node?.["@type"] === "Festival" && node.name === identity.name && node.url === url);
    const address = festival?.location?.address;
    if (festival?.eventStatus !== scheduled || festival.eventAttendanceMode !== offline ||
      address?.["@type"] !== "PostalAddress" || address.addressCountry !== "US" || !address.streetAddress ||
      address.addressLocality !== identity.city || address.addressRegion !== identity.state || !/^\d{5}$/.test(address.postalCode) ||
      !Array.isArray(festival.subEvent) || !festival.subEvent.length || festival.subEvent.length > 40) continue;

    const openings = [];
    for (const reference of festival.subEvent) {
      const day = graph.find(node => node?.["@id"] === reference?.["@id"] && node?.["@type"] === "Event");
      if (!day || day.superEvent?.["@id"] !== festival["@id"] ||
        day.eventStatus !== scheduled || day.eventAttendanceMode !== offline ||
        JSON.stringify(day.location?.address) !== JSON.stringify(address) ||
        !timestamp.test(day.startDate) || !timestamp.test(day.endDate) ||
        day.startDate.slice(0, 10) !== day.endDate.slice(0, 10) ||
        day.startDate.slice(11, 16) >= day.endDate.slice(11, 16)) break;
      openings.push(day);
    }
    openings.sort((a, b) => a.startDate.localeCompare(b.startDate));
    const first = openings[0];
    const last = openings.at(-1);
    if (openings.length !== festival.subEvent.length || first.startDate !== festival.startDate ||
      last.endDate !== festival.endDate || new Set(openings.map(day => day.startDate.slice(0, 10))).size !== openings.length ||
      first.startDate.slice(0, 4) !== last.endDate.slice(0, 4)) continue;
    const year = first.startDate.slice(0, 4);
    const organizerClaim = `The official festival listing specifies ${address.streetAddress}, ${identity.city}, ${identity.state} ${address.postalCode} and lists public openings ${openings.map(day => `${day.startDate.slice(0, 10)} (${day.startDate.slice(11, 16)}–${day.endDate.slice(11, 16)})`).join(", ")}.`;
    const scheduleProposal = normalizeNewFestivalSchedule({
      season: { label: year, year: Number(year), startDate: first.startDate.slice(0, 10),
        endDate: last.endDate.slice(0, 10), timezone, dateStatus: "confirmed", eventStatus: "scheduled", scheduleCompleteness: "complete" },
      dates: openings.map(day => ({ startDate: day.startDate.slice(0, 10), endDate: day.endDate.slice(0, 10),
        openingTime: day.startDate.slice(11, 16), closingTime: day.endDate.slice(11, 16),
        eventType: "general_admission", status: "scheduled", admissionType: "unknown" })),
      evidence: [{ url, sourceType: "organizer", excerpt: organizerClaim }],
    });
    return { proposedFestival: { ...identity, address: address.streetAddress, zip: address.postalCode },
      scheduleProposal, organizerClaim, sourceUrl: url };
  }
  return null;
}

export function readSpaceCoastAnnouncement(html) {
  const text = announcementText(html).replace(/\s*&\s*/g, " ");
  if (!/Space Coast Renaissance Fair Vendor Application/i.test(text)) return null;
  const venue = text.match(/Event Location:\s*Space Coast Daily Park,\s*(5775 Stadium Parkway),\s*(Viera),\s*(FL)\s*(32940)/i);
  const schedule = text.match(/Event Dates\s*Times:\s*([A-Za-z]+)\s+(\d{1,2})\s*-\s*(\d{1,2})\s+and\s+([A-Za-z]+)\s+(\d{1,2})\s*-\s*(\d{1,2}),\s*(20\d{2})\s+(\d{1,2}):(\d{2})\s*(AM|PM)\s*-\s*(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!venue || !schedule) return null;
  const [, firstMonth, firstDay, secondDay, secondMonth, thirdDay, fourthDay, year, oh, om, op, ch, cm, cp] = schedule;
  if (![oh, ch].every(hour => Number(hour) >= 1 && Number(hour) <= 12)) return null;
  const date = (month, day) => {
    const index = months.findIndex(value => value.toLowerCase() === month.toLowerCase());
    return `${year}-${String(index + 1).padStart(2, "0")}-${day.padStart(2, "0")}`;
  };
  const days = [date(firstMonth, firstDay), date(firstMonth, secondDay), date(secondMonth, thirdDay), date(secondMonth, fourthDay)];
  if (Number(secondDay) !== Number(firstDay) + 1 || Number(fourthDay) !== Number(thirdDay) + 1 ||
      new Set(days).size !== 4 || days.join() !== [...days].sort().join()) return null;
  const { value: proposedFestival, error } = sanitizeProposedFestivalForCreate({ name: "Space Coast Renaissance Fair",
    address: venue[1], city: venue[2], state: venue[3], zip: venue[4], website: new URL("/", sourceUrl).href });
  if (error) throw new Error(error);
  const scheduleProposal = normalizeNewFestivalSchedule({ season: { label: year, year: Number(year), startDate: days[0],
    endDate: days.at(-1), timezone: "America/New_York", dateStatus: "confirmed", eventStatus: "scheduled", scheduleCompleteness: "complete" },
  dates: days.map(day => ({ startDate: day, endDate: day, openingTime: localTime(oh, om, op), closingTime: localTime(ch, cm, cp),
    eventType: "general_admission", status: "scheduled", admissionType: "unknown" })),
  evidence: [{ url: sourceUrl, sourceType: "organizer", excerpt: schedule[0] }] });
  return { proposedFestival, scheduleProposal, sourceUrl };
}

export function readTreasureCoastAnnouncement(html) {
  const text = announcementText(html);
  const dates = ["January 9 - 10", "January 16 - 17", "January 23 - 24", "January 30 - 31", "February 6 - 7", "February 13 - 14"];
  const schedule = text.split("2027 Themed Weekend Schedule ")[1]?.split("Welcome to DragonBridge Farms")[0];
  if (!text.includes("2027 Treasure Coast Renaissance Festival January 9 - February 14, 2027 Fair Hours Saturday & Sunday 10:00 AM to 6:00 PM") ||
      !text.includes("Event Address 750 154th Ave Vero Beach, FL 32966") ||
      !schedule || !dates.every(date => schedule.includes(`${date} |`))) return null;
  const days = ["01-09", "01-10", "01-16", "01-17", "01-23", "01-24", "01-30", "01-31", "02-06", "02-07", "02-13", "02-14"];
  return { proposedFestival: { name: "Treasure Coast Renaissance Festival", address: "750 154th Ave", city: "Vero Beach",
    state: "FL", zip: "32966", website: treasureCoastUrl }, sourceUrl: treasureCoastUrl,
  organizerClaim: "The public visitor page identifies DragonBridge Farms in Vero Beach and gives dates and hours for all six public weekends.",
  scheduleProposal: { season: { label: "2027", year: 2027, startDate: "2027-01-09", endDate: "2027-02-14",
    timezone: "America/New_York", dateStatus: "confirmed", eventStatus: "scheduled", scheduleCompleteness: "complete" },
  dates: days.map(day => ({ startDate: `2027-${day}`, endDate: `2027-${day}`, openingTime: "10:00", closingTime: "18:00",
    eventType: "general_admission", status: "scheduled", admissionType: "unknown" })),
  evidence: [{ url: treasureCoastUrl, sourceType: "organizer", excerpt: "The organizer lists twelve public days from January 9 through February 14, from 10 a.m. to 6 p.m., at 750 154th Ave in Vero Beach." }] } };
}
