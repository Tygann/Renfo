// @ts-check

import { getFestivalAssetUrl } from "../lib/festival-utils.js";

function normalizeBadgeFestival(festival) {
  const festivalId = String(festival?.id ?? "").trim();
  return {
    id: festivalId,
    slug: String(festival?.slug ?? "").trim(),
    name: String(festival?.name ?? "").trim(),
    city: String(festival?.city ?? "").trim(),
    state: String(festival?.state ?? "").trim(),
    abbreviation: String(festival?.abbreviation ?? "").trim(),
    logoKey: String(festival?.logoKey ?? festival?.logo_key ?? "").trim(),
  };
}

function normalizeAttendanceYears(years) {
  return [
    ...new Set(
      (Array.isArray(years) ? years : [])
        .map((year) => Number(year))
        .filter((year) => Number.isInteger(year) && year >= 1500 && year <= 2100),
    ),
  ].sort((a, b) => b - a);
}

function normalizeFestivalBadge(rawBadge) {
  const festival = normalizeBadgeFestival(rawBadge?.festival);
  const festivalId = String(rawBadge?.festivalId ?? festival.id ?? "").trim();
  const attendanceYears = normalizeAttendanceYears(rawBadge?.attendanceYears);
  return {
    festivalId,
    festival: {
      ...festival,
      id: festival.id || festivalId,
    },
    attendanceYears,
    earnedCount: Number.isFinite(Number(rawBadge?.earnedCount))
      ? Number(rawBadge.earnedCount)
      : attendanceYears.length,
    firstEarnedAt: String(rawBadge?.firstEarnedAt ?? "").trim(),
    lastEarnedAt: String(rawBadge?.lastEarnedAt ?? "").trim(),
    checkIns: Array.isArray(rawBadge?.checkIns) ? rawBadge.checkIns : [],
  };
}

function normalizeFestivalBadges(payload) {
  const rawBadges = Array.isArray(payload) ? payload : [];
  return rawBadges
    .map(normalizeFestivalBadge)
    .filter((badge) => badge.festivalId && badge.attendanceYears.length > 0);
}

function sortFestivalBadges(badges) {
  return [...(Array.isArray(badges) ? badges : [])].sort((a, b) => {
    const aLatest = Date.parse(String(a?.lastEarnedAt ?? ""));
    const bLatest = Date.parse(String(b?.lastEarnedAt ?? ""));
    if (Number.isFinite(aLatest) && Number.isFinite(bLatest) && aLatest !== bLatest) {
      return bLatest - aLatest;
    }
    if (Number.isFinite(aLatest)) return -1;
    if (Number.isFinite(bLatest)) return 1;
    return String(a?.festival?.name ?? "").localeCompare(
      String(b?.festival?.name ?? ""),
      undefined,
      { sensitivity: "base" },
    );
  });
}

function formatFestivalBadgeYears(years) {
  const normalizedYears = normalizeAttendanceYears(years);
  if (normalizedYears.length === 0) return "";
  if (normalizedYears.length <= 3) return normalizedYears.join(", ");
  return `${normalizedYears.slice(0, 3).join(", ")} +${normalizedYears.length - 3}`;
}

function getFestivalBadgeSubtitle(badge) {
  const yearsText = formatFestivalBadgeYears(badge?.attendanceYears);
  if (!yearsText) return "";
  const count = normalizeAttendanceYears(badge?.attendanceYears).length;
  return count === 1 ? yearsText : `${yearsText}`;
}

function getFestivalBadgeLogoUrl(badge, festivalsById = new Map()) {
  const festivalId = String(badge?.festivalId ?? badge?.festival?.id ?? "").trim();
  const loadedFestival = festivalsById.get(festivalId);
  const festival = {
    ...(badge?.festival ?? {}),
    ...(loadedFestival ?? {}),
  };
  return getFestivalAssetUrl(festival, "logo");
}

function findFestivalBadgeByFestivalId(badges, festivalId) {
  const targetId = String(festivalId ?? "").trim();
  if (!targetId) return null;
  return (
    (Array.isArray(badges) ? badges : []).find(
      (badge) => String(badge?.festivalId ?? "") === targetId,
    ) ?? null
  );
}

export {
  findFestivalBadgeByFestivalId,
  formatFestivalBadgeYears,
  getFestivalBadgeLogoUrl,
  getFestivalBadgeSubtitle,
  normalizeFestivalBadge,
  normalizeFestivalBadges,
  sortFestivalBadges,
};
