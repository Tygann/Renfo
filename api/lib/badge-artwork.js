// Artwork assignments are presentation metadata, independent of attendance records.
const BADGE_ARTWORK = new Map([
  ["1", "badges/texas-enamel-v1.png"],
  ["2", "badges/sherwood-enamel-v1.png"],
  ["3", "badges/scarborough-enamel-v1.png"],
  ["4", "badges/faire-of-champions-enamel-v1.png"],
  ["6", "badges/new-braunfels-enamel-v1.png"],
  ["7", "badges/maryland-enamel-v1.png"],
  ["10", "badges/connecticut-enamel-v1.png"],
  ["12", "badges/delaware-enamel-v1.png"],
  ["14", "badges/florida-enamel-v1.png"],
  ["15", "badges/georgia-enamel-v1.png"],
  ["16", "badges/sleepy-hollow-enamel-v1.png"],
  ["17", "badges/louisiana-enamel-v1.png"],
  ["19", "badges/arizona-enamel-v1.png"],
  ["20", "badges/king-richards-enamel-v1.png"],
  ["21", "badges/michigan-enamel-v1.png"],
  ["22", "badges/minnesota-enamel-v1.png"],
  ["23", "badges/age-of-chivalry-enamel-v1.png"],
  ["24", "badges/new-york-enamel-v1.png"],
  ["25", "badges/sterling-enamel-v1.png"],
  ["26", "badges/carolina-enamel-v1.png"],
  ["28", "badges/ohio-enamel-v1.png"],
  ["29", "badges/medieval-fair-norman-enamel-v1.png"],
  ["30", "badges/pennsylvania-enamel-v1.png"],
  ["34", "badges/arkansas-enamel-v1.png"],
  ["36", "badges/northern-california-enamel-v1.png"],
  ["39", "badges/bristol-enamel-v1.png"],
  ["41", "badges/idaho-enamel-v1.png"],
  ["42", "badges/olde-english-enamel-v1.png"],
  ["43", "badges/southern-indiana-enamel-v1.png"],
  ["44", "badges/kansas-city-enamel-v1.png"],
  ["45", "badges/kentucky-highland-enamel-v1.png"],
  ["47", "badges/central-missouri-enamel-v1.png"],
  ["50", "badges/new-hampshire-enamel-v1.png"],
  ["51", "badges/new-jersey-enamel-v1.png"],
  ["52", "badges/santa-fe-enamel-v1.png"],
  ["56", "badges/upstate-enamel-v1.png"],
  ["57", "badges/siouxland-enamel-v1.png"],
  ["58", "badges/tennessee-enamel-v1.png"],
  ["59", "badges/utah-enamel-v1.png"],
  ["60", "badges/vermont-enamel-v1.png"],
  ["61", "badges/washington-midsummer-enamel-v1.png"],
  ["67", "badges/renaissance-cruise-enamel-v1.png"],
  ["68", "badges/brevard-enamel-v1.png"],
  ["77", "badges/clayshire-enamel-v1.png"],
  ["78", "badges/sparta-enamel-v1.png"],
  ["79", "badges/ocean-state-enamel-v1.png"],
  ["80", "badges/ny-capital-district-enamel-v1.png"],
  ["81", "badges/topeka-enamel-v1.png"],
  ["82", "badges/selma-enamel-v1.png"],
  ["83", "badges/forest-of-fae-enamel-v1.png"],
  ["84", "badges/alabama-enamel-v1.png"],
  ["85", "badges/winds-of-time-enamel-v1.png"],
  ["86", "badges/north-mississippi-enamel-v1.png"],
]);

export function withBadgeArtwork(badge) {
  const badgeKey = BADGE_ARTWORK.get(String(badge?.festivalId));
  if (!badgeKey || !badge?.festival) return badge;
  return { ...badge, festival: { ...badge.festival, badgeKey } };
}

export function getBadgeArtworkKey(festivalId) {
  return BADGE_ARTWORK.get(String(festivalId));
}
