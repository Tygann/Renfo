import type { Festival, FestivalStatus } from "@/features/festivals/types/festival";

function parseFestivalDate(value: string) {
  const normalized = String(value ?? "").trim();
  if (!normalized) {
    return null;
  }

  const dateOnlyMatch = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnlyMatch) {
    return new Date(
      Number(dateOnlyMatch[1]),
      Number(dateOnlyMatch[2]) - 1,
      Number(dateOnlyMatch[3]),
    );
  }

  const date = new Date(normalized);
  return Number.isFinite(date.getTime()) ? date : null;
}

function formatResourceHref(rawValue: string) {
  const value = String(rawValue ?? "").trim();
  if (!value) {
    return null;
  }

  if (/^(https?:|mailto:|tel:)/i.test(value)) {
    return value;
  }

  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return `mailto:${value}`;
  }

  const digits = value.replace(/[^\d+]/g, "");
  if (/^\+?\d{7,}$/.test(digits)) {
    return `tel:${digits}`;
  }

  if (/^[^\s]+\.[^\s]+$/.test(value)) {
    return `https://${value}`;
  }

  return null;
}

export function formatFestivalDateRange(festival: Festival) {
  const start = parseFestivalDate(festival.dateBegin);
  const end = parseFestivalDate(festival.dateEnd);
  const formatter = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  if (start && end) {
    return `${formatter.format(start)} - ${formatter.format(end)}`;
  }

  if (start) {
    return formatter.format(start);
  }

  if (end) {
    return formatter.format(end);
  }

  return "Dates not published";
}

function formatTime(value: string) {
  const match = String(value ?? "").match(/^(\d{1,2}):(\d{2})/);
  if (!match) {
    return null;
  }

  const hours24 = Number(match[1]);
  const minutes = match[2];
  const meridiem = hours24 >= 12 ? "PM" : "AM";
  const hours12 = ((hours24 + 11) % 12) + 1;

  return `${hours12}:${minutes} ${meridiem}`;
}

export function formatFestivalTimeRange(festival: Festival) {
  const start = formatTime(festival.timeBegin);
  const end = formatTime(festival.timeEnd);

  if (start && end) {
    return `${start} - ${end}`;
  }

  if (start) {
    return start;
  }

  if (end) {
    return end;
  }

  return "Times not published";
}

export function formatFestivalAttendance(value: Festival["attendance"]) {
  if (value == null || value === "") {
    return null;
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return `${value.toLocaleString()}+`;
  }

  return String(value);
}

export function formatFestivalLastUpdated(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return null;
  }

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function buildFestivalDirectionsHref(festival: Festival) {
  if (festival.lat != null && festival.lng != null) {
    return `https://maps.apple.com/?ll=${encodeURIComponent(
      `${festival.lat},${festival.lng}`,
    )}&q=${encodeURIComponent(festival.name)}`;
  }

  const query = [festival.address, festival.city, festival.stateCode, festival.zip]
    .filter(Boolean)
    .join(", ");

  return query ? `https://maps.apple.com/?q=${encodeURIComponent(query)}` : null;
}

function normalizeSocialUrl(platform: string, rawValue: string) {
  const value = String(rawValue ?? "").trim();
  if (!value) {
    return null;
  }

  if (/^https?:\/\//i.test(value)) {
    return value;
  }

  const handle = value.replace(/^@/, "");
  if (!handle) {
    return null;
  }

  if (platform === "facebook") return `https://facebook.com/${handle}`;
  if (platform === "instagram") return `https://instagram.com/${handle}`;
  if (platform === "x") return `https://x.com/${handle}`;
  if (platform === "youtube") return `https://youtube.com/${handle}`;

  return null;
}

export interface FestivalLinkEntry {
  label: string;
  href: string;
}

export function getFestivalSocialLinks(festival: Festival): FestivalLinkEntry[] {
  return [
    { label: "Facebook", href: normalizeSocialUrl("facebook", festival.facebook) ?? "" },
    {
      label: "Instagram",
      href: normalizeSocialUrl("instagram", festival.instagram) ?? "",
    },
    { label: "X", href: normalizeSocialUrl("x", festival.x) ?? "" },
    { label: "YouTube", href: normalizeSocialUrl("youtube", festival.youtube) ?? "" },
  ].filter((entry) => Boolean(entry.href));
}

export function getFestivalResourceLinks(festival: Festival): FestivalLinkEntry[] {
  return [
    { label: "Official site", href: formatResourceHref(festival.website) ?? "" },
    { label: "Tickets", href: formatResourceHref(festival.tickets) ?? "" },
    { label: "Festival map", href: festival.mapUrl ?? "" },
    { label: "Camp map", href: festival.campUrl ?? "" },
    { label: "Lost and found", href: formatResourceHref(festival.lostAndFound) ?? "" },
  ].filter((entry) => Boolean(entry.href));
}

export function getFestivalContactLinks(festival: Festival): FestivalLinkEntry[] {
  return [
    { label: "Email", href: formatResourceHref(festival.email) ?? "" },
    { label: "Phone", href: formatResourceHref(festival.phone) ?? "" },
  ].filter((entry) => Boolean(entry.href));
}

export function getFestivalStatusTone(status: FestivalStatus) {
  if (status === "active") return "success";
  if (status === "upcoming") return "warning";
  if (status === "discontinued") return "muted";
  return "default";
}
