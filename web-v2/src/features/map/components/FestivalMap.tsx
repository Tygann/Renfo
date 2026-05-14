import { useEffect, useRef, useState } from "react";

import { appEnv } from "@/app/config/env";
import { MapIcon, NavigationIcon } from "@/components/icons/AppIcons";
import { Skeleton } from "@/components/ui/Skeleton";
import type { Festival } from "@/features/festivals/types/festival";
import styles from "@/features/map/components/FestivalMap.module.css";
import { buildFestivalMarkerDisplayCoordinates } from "@/features/map/lib/buildFestivalMarkerDisplayCoordinates";
import { loadMapKit } from "@/features/map/lib/loadMapKit";

const DEFAULT_CENTER = { latitude: 39.5, longitude: -98.35 };
const DEFAULT_SPAN = { latitudeDelta: 34, longitudeDelta: 58 };
const FOCUS_SPAN = { latitudeDelta: 0.75, longitudeDelta: 0.75 };
const FESTIVAL_CLUSTER_IDENTIFIER = "festival";

interface FestivalMapProps {
  festivals: Festival[];
  isLoading: boolean;
  selectedFestivalId: string | null;
  onSelectFestival: (festival: Festival) => void;
  layout?: "canvas" | "panel";
}

type MapStatus = "error" | "loading" | "missing-token" | "ready";
type MapStyleMode = "hybrid" | "standard";

function createRegion(
  center: { latitude: number; longitude: number },
  span: { latitudeDelta: number; longitudeDelta: number },
) {
  return new mapkit.CoordinateRegion(
    new mapkit.Coordinate(center.latitude, center.longitude),
    new mapkit.CoordinateSpan(span.latitudeDelta, span.longitudeDelta),
  );
}

function syncMapColorScheme(map: mapkit.Map) {
  try {
    const colorSchemes = window.mapkit?.Map?.ColorSchemes;
    if (!colorSchemes) {
      return;
    }

    const root = document.documentElement;
    const effectiveScheme =
      root.style.colorScheme || getComputedStyle(root).colorScheme || "dark";
    map.colorScheme = effectiveScheme.includes("light")
      ? colorSchemes.Light
      : colorSchemes.Dark;
  } catch {
    // MapKit color-scheme support is optional across environments.
  }
}

export function FestivalMap({
  festivals,
  isLoading,
  selectedFestivalId,
  onSelectFestival,
  layout = "panel",
}: FestivalMapProps) {
  const appleMapKitToken = appEnv.appleMapKitToken;
  const mapHostRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<mapkit.Map | null>(null);
  const annotationsRef = useRef<mapkit.MarkerAnnotation[]>([]);
  const festivalsByAnnotationRef = useRef(new Map<mapkit.MarkerAnnotation, Festival>());
  const onSelectFestivalRef = useRef(onSelectFestival);
  const interactionFrameRef = useRef<number | null>(null);
  const isSyncingInteractionRef = useRef(false);
  const [mapStatus, setMapStatus] = useState<MapStatus>(() =>
    appleMapKitToken ? "loading" : "missing-token",
  );
  const [mapError, setMapError] = useState<string | null>(() =>
    appleMapKitToken
      ? null
      : "Configure VITE_APPLE_MAPKIT_TOKEN to enable the Apple map.",
  );
  const [mapStyleMode, setMapStyleMode] = useState<MapStyleMode>("standard");
  const [isTrackingUserLocation, setIsTrackingUserLocation] = useState(false);

  useEffect(() => {
    onSelectFestivalRef.current = onSelectFestival;
  }, [onSelectFestival]);

  useEffect(() => {
    if (!appleMapKitToken) {
      return;
    }

    if (!mapHostRef.current || mapRef.current) {
      return;
    }

    const festivalsByAnnotation = festivalsByAnnotationRef.current;
    let isCancelled = false;
    let handleSelect: ((event: mapkit.AnnotationEvent) => void) | null = null;

    void loadMapKit(appleMapKitToken)
      .then(() => {
        if (isCancelled || !mapHostRef.current) {
          return;
        }

        const map = new mapkit.Map(mapHostRef.current, {
          isRotationEnabled: false,
          showsCompass: layout !== "canvas",
          showsMapTypeControl: false,
          showsUserLocationControl: false,
          showsZoomControl: true,
        });
        syncMapColorScheme(map);
        map.mapType = window.mapkit?.Map?.MapTypes?.Standard ?? "standard";

        handleSelect = (event) => {
          if (
            isSyncingInteractionRef.current ||
            !event.annotation ||
            !(event.annotation instanceof mapkit.MarkerAnnotation)
          ) {
            return;
          }

          const festival = festivalsByAnnotationRef.current.get(event.annotation);
          if (festival) {
            onSelectFestivalRef.current(festival);
          }
        };

        map.addEventListener("select", handleSelect);
        map.region = createRegion(DEFAULT_CENTER, DEFAULT_SPAN);

        mapRef.current = map;
        setMapStatus("ready");
      })
      .catch((error: unknown) => {
        if (isCancelled) {
          return;
        }

        setMapStatus("error");
        setMapError(
          error instanceof Error ? error.message : "Apple MapKit JS failed to load.",
        );
      });

    return () => {
      isCancelled = true;

      if (interactionFrameRef.current != null) {
        cancelAnimationFrame(interactionFrameRef.current);
        interactionFrameRef.current = null;
      }

      const map = mapRef.current;
      if (map) {
        annotationsRef.current.forEach((annotation) => {
          map.removeAnnotation(annotation);
        });

        if (handleSelect) {
          map.removeEventListener("select", handleSelect);
        }

        map.destroy();
      }

      mapRef.current = null;
      annotationsRef.current = [];
      festivalsByAnnotation.clear();
    };
  }, [appleMapKitToken, layout]);

  function handleToggleMapStyle() {
    const map = mapRef.current;

    if (!map) {
      return;
    }

    const nextStyle = mapStyleMode === "hybrid" ? "standard" : "hybrid";
    const mapTypes = window.mapkit?.Map?.MapTypes;

    try {
      map.mapType =
        nextStyle === "hybrid"
          ? (mapTypes?.Hybrid ?? "hybrid")
          : (mapTypes?.Standard ?? "standard");
      setMapStyleMode(nextStyle);
    } catch {
      // Map type support is optional across MapKit environments.
    }
  }

  function handleToggleUserLocation() {
    const map = mapRef.current;

    if (!map) {
      return;
    }

    try {
      map.showsUserLocation = true;
      map.tracksUserLocation = !map.tracksUserLocation;
      setIsTrackingUserLocation(Boolean(map.tracksUserLocation));
    } catch {
      setIsTrackingUserLocation(false);
    }
  }

  useEffect(() => {
    const map = mapRef.current;

    if (!map || mapStatus !== "ready") {
      return;
    }

    const rootStyles = getComputedStyle(document.documentElement);
    const accentColor = rootStyles.getPropertyValue("--color-accent").trim() || "#0a84ff";
    const accentStrongColor =
      rootStyles.getPropertyValue("--color-accent-strong").trim() || "#0066d6";
    const plottedFestivals = festivals.filter((festival) => festival.hasCoordinates);
    const coordinatesByFestivalId =
      buildFestivalMarkerDisplayCoordinates(plottedFestivals);

    annotationsRef.current.forEach((annotation) => {
      map.removeAnnotation(annotation);
    });
    annotationsRef.current = [];
    festivalsByAnnotationRef.current.clear();

    if (interactionFrameRef.current != null) {
      cancelAnimationFrame(interactionFrameRef.current);
      interactionFrameRef.current = null;
    }

    isSyncingInteractionRef.current = true;

    if (plottedFestivals.length === 0) {
      map.region = createRegion(DEFAULT_CENTER, DEFAULT_SPAN);
      interactionFrameRef.current = window.requestAnimationFrame(() => {
        isSyncingInteractionRef.current = false;
        interactionFrameRef.current = null;
      });
      return;
    }

    const annotations: mapkit.MarkerAnnotation[] = [];

    plottedFestivals.forEach((festival) => {
      const displayCoordinate = coordinatesByFestivalId.get(festival.id);
      if (!displayCoordinate) {
        return;
      }

      const isSelected = festival.id === selectedFestivalId;
      const marker = new mapkit.MarkerAnnotation(
        new mapkit.Coordinate(displayCoordinate.latitude, displayCoordinate.longitude),
        {
          color: isSelected ? accentStrongColor : accentColor,
          selected: isSelected,
          subtitle: festival.subtitle,
          title: festival.name,
        },
      );
      marker.clusteringIdentifier = FESTIVAL_CLUSTER_IDENTIFIER;

      festivalsByAnnotationRef.current.set(marker, festival);
      annotations.push(marker);
      map.addAnnotation(marker);
    });

    annotationsRef.current = annotations;

    if (annotations.length === 0) {
      map.region = createRegion(DEFAULT_CENTER, DEFAULT_SPAN);
      interactionFrameRef.current = window.requestAnimationFrame(() => {
        isSyncingInteractionRef.current = false;
        interactionFrameRef.current = null;
      });
      return;
    }

    const selectedFestival = plottedFestivals.find(
      (festival) => festival.id === selectedFestivalId,
    );
    if (selectedFestival) {
      const coordinate = coordinatesByFestivalId.get(selectedFestival.id);
      if (coordinate) {
        map.setRegionAnimated(
          createRegion(
            {
              latitude: coordinate.latitude,
              longitude: coordinate.longitude,
            },
            FOCUS_SPAN,
          ),
        );
      }
    } else if (annotations.length === 1) {
      const onlyAnnotation = annotations[0];
      map.setRegionAnimated(
        createRegion(
          {
            latitude: onlyAnnotation.coordinate.latitude,
            longitude: onlyAnnotation.coordinate.longitude,
          },
          FOCUS_SPAN,
        ),
      );
    } else {
      map.showItems(annotations);
    }

    interactionFrameRef.current = window.requestAnimationFrame(() => {
      isSyncingInteractionRef.current = false;
      interactionFrameRef.current = null;
    });
  }, [festivals, mapStatus, selectedFestivalId]);

  const missingCoordinatesCount = festivals.filter(
    (festival) => !festival.hasCoordinates,
  ).length;
  const statusTitle = mapStatus === "loading" ? "Preparing map" : "Map unavailable";
  const statusMessage =
    mapStatus === "ready"
      ? null
      : mapStatus === "loading"
        ? "Loading Apple Maps for the current festival browse view."
        : (mapError ?? "Apple Maps could not be loaded.");

  return (
    <div
      className={
        isLoading
          ? `${styles.frame} ${styles.frameLoading} ${
              layout === "canvas" ? styles.frameCanvas : ""
            }`
          : `${styles.frame} ${layout === "canvas" ? styles.frameCanvas : ""}`
      }
    >
      <div className={styles.map} ref={mapHostRef} />
      {isLoading ? (
        <div aria-hidden="true" className={styles.loadingWash}>
          <Skeleton className={styles.loadingFill} />
        </div>
      ) : null}
      {statusMessage ? (
        <div
          className={styles.status}
          role={mapStatus === "loading" ? "status" : "alert"}
        >
          <div className={styles.statusCard}>
            <strong>{statusTitle}</strong>
            <span>{statusMessage}</span>
          </div>
        </div>
      ) : null}
      {layout === "canvas" && mapStatus === "ready" ? (
        <div className={styles.mapControls}>
          <button
            aria-label={
              mapStyleMode === "hybrid"
                ? "Switch to standard map style"
                : "Switch to hybrid map style"
            }
            className={styles.mapControlButton}
            onClick={handleToggleMapStyle}
            type="button"
          >
            <MapIcon className={styles.mapControlIcon} />
          </button>
          <button
            aria-label="Toggle user location tracking"
            aria-pressed={isTrackingUserLocation}
            className={
              isTrackingUserLocation
                ? `${styles.mapControlButton} ${styles.mapControlButtonActive}`
                : styles.mapControlButton
            }
            onClick={handleToggleUserLocation}
            type="button"
          >
            <NavigationIcon className={styles.mapControlIcon} />
          </button>
        </div>
      ) : null}
      <div className={styles.overlay}>
        {isLoading ? (
          <>
            <Skeleton height="0.95rem" radius="999px" width="5.75rem" />
            <Skeleton height="0.85rem" radius="999px" width="8.75rem" />
          </>
        ) : (
          <>
            <strong>
              {festivals.filter((festival) => festival.hasCoordinates).length} mapped
            </strong>
            {missingCoordinatesCount > 0 ? (
              <span>{missingCoordinatesCount} still need coordinates</span>
            ) : (
              <span>Markers reflect the active browse filters.</span>
            )}
          </>
        )}
      </div>
    </div>
  );
}
