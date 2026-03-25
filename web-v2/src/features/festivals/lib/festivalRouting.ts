import type { Festival } from "@/features/festivals/types/festival";

export const FESTIVAL_ROUTE_PREFIX = "/f";

export function normalizeFestivalRouteKey(value: string | number | null | undefined) {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  return normalized || null;
}

export function getFestivalRouteKey(
  festival: Pick<Festival, "id" | "slug" | "routeKey">,
) {
  return (
    normalizeFestivalRouteKey(festival.routeKey ?? festival.slug ?? festival.id) ?? ""
  );
}

export function buildFestivalRoutePath(
  routeKey: string | null,
  search?: URLSearchParams | string,
) {
  const searchText =
    search instanceof URLSearchParams
      ? search.toString()
      : String(search ?? "").replace(/^\?/, "");
  const pathname = routeKey
    ? `${FESTIVAL_ROUTE_PREFIX}/${encodeURIComponent(routeKey)}`
    : "/";

  return searchText ? `${pathname}?${searchText}` : pathname;
}

export function findFestivalByRouteKey(
  festivals: Festival[],
  routeKey: string | undefined,
) {
  const normalizedRouteKey = normalizeFestivalRouteKey(routeKey);
  if (!normalizedRouteKey) {
    return null;
  }

  return (
    festivals.find((festival) => getFestivalRouteKey(festival) === normalizedRouteKey) ??
    festivals.find(
      (festival) => normalizeFestivalRouteKey(festival.id) === normalizedRouteKey,
    ) ??
    null
  );
}
