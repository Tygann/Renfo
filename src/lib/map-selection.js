// @ts-check

const DEFAULT_FESTIVAL_SELECTION_REGION = Object.freeze({
  latitudeDelta: 0.18,
  longitudeDelta: 0.18,
});

const FESTIVAL_SELECTION_VISIBLE_MARGIN_RATIO = 0.15;

function normalizeCoordinateValue(value) {
  const normalized = Number(value);
  return Number.isFinite(normalized) ? normalized : null;
}

function normalizeCoordinate(coordinate) {
  const latitude = normalizeCoordinateValue(coordinate?.latitude);
  const longitude = normalizeCoordinateValue(coordinate?.longitude);
  if (latitude == null || longitude == null) return null;
  return { latitude, longitude };
}

function normalizePositiveDelta(value) {
  const normalized = Number(value);
  return Number.isFinite(normalized) && normalized > 0 ? normalized : null;
}

function normalizeMarginRatio(value) {
  const normalized = Number(value);
  if (!Number.isFinite(normalized)) return 0;
  return Math.min(Math.max(normalized, 0), 0.49);
}

function normalizeLongitudeDistance(a, b) {
  const raw = Math.abs(a - b) % 360;
  return raw > 180 ? 360 - raw : raw;
}

function isCoordinateWithinRegion(coordinate, region, options = {}) {
  const normalizedCoordinate = normalizeCoordinate(coordinate);
  const normalizedCenter = normalizeCoordinate(region?.center);
  const latitudeDelta = normalizePositiveDelta(region?.span?.latitudeDelta);
  const longitudeDelta = normalizePositiveDelta(region?.span?.longitudeDelta);

  if (
    normalizedCoordinate == null ||
    normalizedCenter == null ||
    latitudeDelta == null ||
    longitudeDelta == null
  ) {
    return false;
  }

  const marginRatio = normalizeMarginRatio(options.marginRatio);
  const latitudeMargin = latitudeDelta * marginRatio;
  const longitudeMargin = longitudeDelta * marginRatio;
  const latitudeLimit = latitudeDelta / 2 - latitudeMargin;
  const longitudeLimit = longitudeDelta / 2 - longitudeMargin;

  return (
    Math.abs(normalizedCoordinate.latitude - normalizedCenter.latitude) <=
      latitudeLimit &&
    normalizeLongitudeDistance(
      normalizedCoordinate.longitude,
      normalizedCenter.longitude,
    ) <= longitudeLimit
  );
}

function buildFestivalSelectionRegion(coordinate, currentRegion, options = {}) {
  const normalizedCoordinate = normalizeCoordinate(coordinate);
  if (normalizedCoordinate == null) return null;

  const maxLatitudeDelta =
    normalizePositiveDelta(options.maxLatitudeDelta) ??
    DEFAULT_FESTIVAL_SELECTION_REGION.latitudeDelta;
  const maxLongitudeDelta =
    normalizePositiveDelta(options.maxLongitudeDelta) ??
    DEFAULT_FESTIVAL_SELECTION_REGION.longitudeDelta;
  const currentLatitudeDelta = normalizePositiveDelta(currentRegion?.span?.latitudeDelta);
  const currentLongitudeDelta = normalizePositiveDelta(
    currentRegion?.span?.longitudeDelta,
  );

  return {
    center: normalizedCoordinate,
    span: {
      latitudeDelta:
        currentLatitudeDelta != null
          ? Math.min(currentLatitudeDelta, maxLatitudeDelta)
          : maxLatitudeDelta,
      longitudeDelta:
        currentLongitudeDelta != null
          ? Math.min(currentLongitudeDelta, maxLongitudeDelta)
          : maxLongitudeDelta,
    },
  };
}

function getFestivalSelectionCameraDecision(coordinate, currentRegion, options = {}) {
  const normalizedCoordinate = normalizeCoordinate(coordinate);
  if (normalizedCoordinate == null) {
    return { type: "none" };
  }

  const maxLatitudeDelta =
    normalizePositiveDelta(options.maxLatitudeDelta) ??
    DEFAULT_FESTIVAL_SELECTION_REGION.latitudeDelta;
  const maxLongitudeDelta =
    normalizePositiveDelta(options.maxLongitudeDelta) ??
    DEFAULT_FESTIVAL_SELECTION_REGION.longitudeDelta;
  const currentLatitudeDelta = normalizePositiveDelta(currentRegion?.span?.latitudeDelta);
  const currentLongitudeDelta = normalizePositiveDelta(
    currentRegion?.span?.longitudeDelta,
  );
  const isComfortablyVisible = isCoordinateWithinRegion(
    normalizedCoordinate,
    currentRegion,
    {
      marginRatio: options.marginRatio ?? FESTIVAL_SELECTION_VISIBLE_MARGIN_RATIO,
    },
  );

  if (
    currentLatitudeDelta == null ||
    currentLongitudeDelta == null ||
    currentLatitudeDelta > maxLatitudeDelta ||
    currentLongitudeDelta > maxLongitudeDelta
  ) {
    return {
      type: "region",
      region: buildFestivalSelectionRegion(normalizedCoordinate, currentRegion, {
        maxLatitudeDelta,
        maxLongitudeDelta,
      }),
    };
  }

  if (!isComfortablyVisible) {
    return {
      type: "center",
      center: normalizedCoordinate,
    };
  }

  return { type: "none" };
}

export {
  DEFAULT_FESTIVAL_SELECTION_REGION,
  FESTIVAL_SELECTION_VISIBLE_MARGIN_RATIO,
  buildFestivalSelectionRegion,
  getFestivalSelectionCameraDecision,
  isCoordinateWithinRegion,
};
