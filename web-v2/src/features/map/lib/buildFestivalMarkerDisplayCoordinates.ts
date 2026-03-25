import type { Festival } from "@/features/festivals/types/festival";

const MARKER_DUPLICATE_OFFSET_RADIUS_METERS = 18;
const METERS_PER_DEGREE_LATITUDE = 111_320;

function createCoordinateGroupKey(latitude: number, longitude: number) {
  return `${latitude.toFixed(6)},${longitude.toFixed(6)}`;
}

function compareFestivalsForMarkerLayout(a: Festival, b: Festival) {
  const nameComparison = a.name.localeCompare(b.name);
  if (nameComparison !== 0) {
    return nameComparison;
  }

  return a.id.localeCompare(b.id);
}

export function buildFestivalMarkerDisplayCoordinates(festivals: Festival[]) {
  const coordinatesByFestivalId = new Map<
    string,
    { latitude: number; longitude: number }
  >();
  const groupedFestivals = new Map<
    string,
    { festival: Festival; latitude: number; longitude: number }[]
  >();

  festivals.forEach((festival) => {
    if (festival.lat == null || festival.lng == null) {
      return;
    }

    const key = createCoordinateGroupKey(festival.lat, festival.lng);
    const group = groupedFestivals.get(key) ?? [];
    group.push({
      festival,
      latitude: festival.lat,
      longitude: festival.lng,
    });
    groupedFestivals.set(key, group);
  });

  groupedFestivals.forEach((entries) => {
    entries.sort((a, b) => compareFestivalsForMarkerLayout(a.festival, b.festival));

    if (entries.length === 1) {
      coordinatesByFestivalId.set(entries[0].festival.id, {
        latitude: entries[0].latitude,
        longitude: entries[0].longitude,
      });
      return;
    }

    const latitudeRadians = (entries[0].latitude * Math.PI) / 180;
    const metersPerDegreeLongitude =
      METERS_PER_DEGREE_LATITUDE * Math.max(0.2, Math.cos(latitudeRadians));

    entries.forEach((entry, index) => {
      const angle = -Math.PI / 2 + (index * 2 * Math.PI) / entries.length;
      const latitudeOffset =
        (Math.sin(angle) * MARKER_DUPLICATE_OFFSET_RADIUS_METERS) /
        METERS_PER_DEGREE_LATITUDE;
      const longitudeOffset =
        (Math.cos(angle) * MARKER_DUPLICATE_OFFSET_RADIUS_METERS) /
        metersPerDegreeLongitude;

      coordinatesByFestivalId.set(entry.festival.id, {
        latitude: entry.latitude + latitudeOffset,
        longitude: entry.longitude + longitudeOffset,
      });
    });
  });

  return coordinatesByFestivalId;
}
