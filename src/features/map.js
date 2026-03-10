// @ts-check

function makeFestivalMarker(mapkit, festival) {
  const latitude = Number(festival?.lat);
  const longitude = Number(festival?.lng);
  const coord = new mapkit.Coordinate(latitude, longitude);
  const statusText = String(festival?.status ?? "")
    .trim()
    .toLowerCase();
  const isActiveFestival = statusText === "active";
  const crownGlyphImage = {
    1: "/assets/images/crown.png",
    2: "/assets/images/crown.png",
    3: "/assets/images/crown.png",
  };

  const marker = new mapkit.MarkerAnnotation(coord, {
    title: festival.name,
    subtitle: festival.subtitle,
    glyphImage: crownGlyphImage,
    selectedGlyphImage: crownGlyphImage,
    ...(isActiveFestival
      ? {
          color: "#34c759",
          selectedColor: "#34c759",
        }
      : {}),
  });

  marker.clusteringIdentifier = "festival";
  marker.data = festival;
  return marker;
}

export { makeFestivalMarker };
