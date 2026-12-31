// @ts-check

const MARKER_DUPLICATE_OFFSET_RADIUS_METERS = 18;
const METERS_PER_DEGREE_LATITUDE = 111_320;

function normalizeMarkerCoordinateValue(value, min, max) {
  const normalized = Number(value);
  if (!Number.isFinite(normalized) || normalized < min || normalized > max) {
    return null;
  }
  return normalized;
}

function createCoordinateGroupKey(latitude, longitude) {
  return `${latitude.toFixed(6)},${longitude.toFixed(6)}`;
}

function compareFestivalsForMarkerLayout(a, b) {
  const nameComparison = String(a?.name ?? "").localeCompare(String(b?.name ?? ""));
  if (nameComparison !== 0) return nameComparison;

  return String(a?.id ?? "").localeCompare(String(b?.id ?? ""));
}

function buildFestivalMarkerDisplayCoordinates(festivals) {
  const coordinatesByFestivalId = new Map();
  const groupedFestivals = new Map();

  for (const festival of Array.isArray(festivals) ? festivals : []) {
    const latitude = normalizeMarkerCoordinateValue(festival?.lat, -90, 90);
    const longitude = normalizeMarkerCoordinateValue(festival?.lng, -180, 180);
    const festivalId = String(festival?.id ?? "");
    if (!festivalId || latitude == null || longitude == null) continue;

    const key = createCoordinateGroupKey(latitude, longitude);
    if (!groupedFestivals.has(key)) {
      groupedFestivals.set(key, []);
    }
    groupedFestivals.get(key)?.push({
      festival,
      festivalId,
      latitude,
      longitude,
    });
  }

  for (const groupedEntries of groupedFestivals.values()) {
    groupedEntries.sort((a, b) =>
      compareFestivalsForMarkerLayout(a.festival, b.festival),
    );

    if (groupedEntries.length === 1) {
      const entry = groupedEntries[0];
      coordinatesByFestivalId.set(entry.festivalId, {
        latitude: entry.latitude,
        longitude: entry.longitude,
      });
      continue;
    }

    const latitudeRadians = (groupedEntries[0].latitude * Math.PI) / 180;
    const metersPerDegreeLongitude =
      METERS_PER_DEGREE_LATITUDE * Math.max(0.2, Math.cos(latitudeRadians));

    groupedEntries.forEach((entry, index) => {
      const angle = -Math.PI / 2 + (index * 2 * Math.PI) / groupedEntries.length;
      const latitudeOffset =
        (Math.sin(angle) * MARKER_DUPLICATE_OFFSET_RADIUS_METERS) /
        METERS_PER_DEGREE_LATITUDE;
      const longitudeOffset =
        (Math.cos(angle) * MARKER_DUPLICATE_OFFSET_RADIUS_METERS) /
        metersPerDegreeLongitude;

      coordinatesByFestivalId.set(entry.festivalId, {
        latitude: entry.latitude + latitudeOffset,
        longitude: entry.longitude + longitudeOffset,
      });
    });
  }

  return coordinatesByFestivalId;
}

const markerFavorites = new WeakMap();
function favoriteMarkerGlyph(favorite) {
  const url = favorite ? "/assets/images/favorite-heart.png" : "/assets/images/crown.png";
  return { 1: url, 2: url, 3: url };
}
function updateFavoriteMarker(marker, favorite) {
  if (markerFavorites.get(marker) === favorite) return;
  const glyph = favoriteMarkerGlyph(favorite);
  marker.glyphImage = glyph;
  marker.selectedGlyphImage = glyph;
  markerFavorites.set(marker, favorite);
}
function makeFestivalMarker(mapkit, festival, options = {}) {
  const displayCoordinate = options.displayCoordinate ?? null;
  const latitude = Number(displayCoordinate?.latitude ?? festival?.lat);
  const longitude = Number(displayCoordinate?.longitude ?? festival?.lng);
  const coord = new mapkit.Coordinate(latitude, longitude);
  const statusText = String(festival?.status ?? "")
    .trim()
    .toLowerCase();
  const isActiveFestival = statusText === "active";
  const glyphImage = favoriteMarkerGlyph(options.favorite === true);

  const marker = new mapkit.MarkerAnnotation(coord, {
    title: festival.name,
    subtitle: festival.subtitle,
    glyphImage,
    selectedGlyphImage: glyphImage,
    ...(isActiveFestival
      ? {
          color: "#34c759",
          selectedColor: "#34c759",
        }
      : {}),
  });

  markerFavorites.set(marker, options.favorite === true);
  marker.clusteringIdentifier = "festival";
  marker.data = festival;
  return marker;
}

export {
  buildFestivalMarkerDisplayCoordinates,
  makeFestivalMarker,
  updateFavoriteMarker,
  MARKER_DUPLICATE_OFFSET_RADIUS_METERS,
};
