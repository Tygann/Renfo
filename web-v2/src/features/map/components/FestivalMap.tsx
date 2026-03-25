import { useEffect, useRef } from "react";

import L from "leaflet";

import type { Festival } from "@/features/festivals/types/festival";
import { buildFestivalMarkerDisplayCoordinates } from "@/features/map/lib/buildFestivalMarkerDisplayCoordinates";
import styles from "@/features/map/components/FestivalMap.module.css";

const DEFAULT_CENTER: L.LatLngExpression = [39.5, -98.35];
const DEFAULT_ZOOM = 4;

interface FestivalMapProps {
  festivals: Festival[];
  selectedFestivalId: string | null;
  onSelectFestival: (festival: Festival) => void;
}

export function FestivalMap({
  festivals,
  selectedFestivalId,
  onSelectFestival,
}: FestivalMapProps) {
  const mapHostRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!mapHostRef.current || mapRef.current) {
      return;
    }

    const map = L.map(mapHostRef.current, {
      zoomControl: true,
      minZoom: 3,
      maxZoom: 10,
      scrollWheelZoom: true,
    }).setView(DEFAULT_CENTER, DEFAULT_ZOOM);

    L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
      attribution: "&copy; OpenStreetMap contributors &copy; CARTO",
    }).addTo(map);

    const markersLayer = L.layerGroup().addTo(map);

    mapRef.current = map;
    markersLayerRef.current = markersLayer;

    return () => {
      markersLayer.clearLayers();
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const markersLayer = markersLayerRef.current;

    if (!map || !markersLayer) {
      return;
    }

    const rootStyles = getComputedStyle(document.documentElement);
    const accentColor = rootStyles.getPropertyValue("--color-accent").trim() || "#0a84ff";
    const accentStrongColor =
      rootStyles.getPropertyValue("--color-accent-strong").trim() || "#0066d6";
    const surfaceColor =
      rootStyles.getPropertyValue("--color-surface-strong").trim() || "#ffffff";
    const textStrongColor =
      rootStyles.getPropertyValue("--color-text-strong").trim() || "#141d2d";

    const plottedFestivals = festivals.filter((festival) => festival.hasCoordinates);
    const coordinatesByFestivalId =
      buildFestivalMarkerDisplayCoordinates(plottedFestivals);

    markersLayer.clearLayers();

    if (plottedFestivals.length === 0) {
      map.setView(DEFAULT_CENTER, DEFAULT_ZOOM);
      return;
    }

    const bounds = L.latLngBounds([]);

    plottedFestivals.forEach((festival) => {
      const displayCoordinate = coordinatesByFestivalId.get(festival.id);
      if (!displayCoordinate) {
        return;
      }

      const isSelected = festival.id === selectedFestivalId;
      const marker = L.circleMarker(
        [displayCoordinate.latitude, displayCoordinate.longitude],
        {
          radius: isSelected ? 10 : 7,
          weight: isSelected ? 3 : 2,
          color: isSelected ? textStrongColor : surfaceColor,
          fillColor: isSelected ? accentStrongColor : accentColor,
          fillOpacity: 0.92,
        },
      );

      marker.bindTooltip(festival.name, {
        direction: "top",
        offset: [0, -12],
      });
      marker.on("click", () => onSelectFestival(festival));
      marker.addTo(markersLayer);
      bounds.extend(marker.getLatLng());
    });

    map.invalidateSize();

    const selectedFestival = plottedFestivals.find(
      (festival) => festival.id === selectedFestivalId,
    );
    if (selectedFestival) {
      const coordinate = coordinatesByFestivalId.get(selectedFestival.id);
      if (coordinate) {
        map.flyTo(
          [coordinate.latitude, coordinate.longitude],
          Math.max(map.getZoom(), 6),
          {
            animate: true,
            duration: 0.6,
          },
        );
        return;
      }
    }

    map.fitBounds(bounds, {
      padding: [28, 28],
      maxZoom: 6,
    });
  }, [festivals, onSelectFestival, selectedFestivalId]);

  const missingCoordinatesCount = festivals.filter(
    (festival) => !festival.hasCoordinates,
  ).length;

  return (
    <div className={styles.frame}>
      <div className={styles.map} ref={mapHostRef} />
      <div className={styles.overlay}>
        <strong>
          {festivals.filter((festival) => festival.hasCoordinates).length} mapped
        </strong>
        {missingCoordinatesCount > 0 ? (
          <span>{missingCoordinatesCount} still need coordinates</span>
        ) : (
          <span>Markers reflect the active browse filters.</span>
        )}
      </div>
    </div>
  );
}
