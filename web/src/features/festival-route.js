// @ts-check

const FESTIVAL_ROUTE_PATH_PREFIX = "/f";
const FESTIVAL_ROUTE_QUERY_PARAM = "festival";

function normalizeFestivalRouteValue(value) {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  return normalized || null;
}

function getFestivalRouteValue(festival) {
  const slug = normalizeFestivalRouteValue(festival?.slug);
  if (slug) return slug;

  return normalizeFestivalRouteValue(festival?.id);
}

function readFestivalRoutePathValue(locationLike = globalThis.window?.location) {
  const pathname = String(locationLike?.pathname ?? "").trim();
  const prefix = `${FESTIVAL_ROUTE_PATH_PREFIX}/`;
  if (!pathname || !pathname.startsWith(prefix)) return null;

  const pathValue = pathname.slice(prefix.length).replace(/\/+$/, "");
  if (!pathValue) return null;

  try {
    return normalizeFestivalRouteValue(decodeURIComponent(pathValue));
  } catch (_) {
    return normalizeFestivalRouteValue(pathValue);
  }
}

function readFestivalRouteValue(locationLike = globalThis.window?.location) {
  const pathValue = readFestivalRoutePathValue(locationLike);
  if (pathValue) return pathValue;

  const searchParams = new URLSearchParams(String(locationLike?.search ?? ""));
  return normalizeFestivalRouteValue(searchParams.get(FESTIVAL_ROUTE_QUERY_PARAM));
}

function buildFestivalRouteUrl(
  routeValue = null,
  locationLike = globalThis.window?.location,
) {
  const hash = String(locationLike?.hash ?? "");
  const searchParams = new URLSearchParams(String(locationLike?.search ?? ""));
  const normalizedRouteValue = normalizeFestivalRouteValue(routeValue);

  searchParams.delete(FESTIVAL_ROUTE_QUERY_PARAM);

  const search = searchParams.toString();
  const pathname = normalizedRouteValue
    ? `${FESTIVAL_ROUTE_PATH_PREFIX}/${encodeURIComponent(normalizedRouteValue)}`
    : "/";
  return `${pathname}${search ? `?${search}` : ""}${hash}`;
}

function buildFestivalShareUrl(festival, locationLike = globalThis.window?.location) {
  const routeValue = getFestivalRouteValue(festival);
  const relativeUrl = buildFestivalRouteUrl(routeValue, {
    search: "",
    hash: "",
  });
  const origin = String(locationLike?.origin ?? "").trim();

  if (!origin) return relativeUrl;

  try {
    return new URL(relativeUrl, origin).toString();
  } catch (_) {
    return relativeUrl;
  }
}

function findFestivalByRouteValue(festivals, routeValue) {
  const normalizedRouteValue = normalizeFestivalRouteValue(routeValue);
  if (!normalizedRouteValue) return null;

  for (const festival of Array.isArray(festivals) ? festivals : []) {
    if (getFestivalRouteValue(festival) === normalizedRouteValue) {
      return festival;
    }

    const normalizedFestivalSlug = normalizeFestivalRouteValue(festival?.slug);
    if (normalizedFestivalSlug === normalizedRouteValue) {
      return festival;
    }

    const normalizedFestivalId = normalizeFestivalRouteValue(festival?.id);
    if (normalizedFestivalId === normalizedRouteValue) {
      return festival;
    }
  }

  return null;
}

export {
  buildFestivalRouteUrl,
  buildFestivalShareUrl,
  FESTIVAL_ROUTE_PATH_PREFIX,
  findFestivalByRouteValue,
  getFestivalRouteValue,
  normalizeFestivalRouteValue,
  readFestivalRoutePathValue,
  readFestivalRouteValue,
};
