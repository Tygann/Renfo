import { useDeferredValue, useMemo } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";

import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Panel } from "@/components/ui/Panel";
import { FestivalDetailPanel } from "@/features/detail/components/FestivalDetailPanel";
import { FestivalFilters } from "@/features/filters/components/FestivalFilters";
import {
  applyFestivalBrowseFilters,
  buildFestivalMonthOptions,
  buildFestivalStateOptions,
} from "@/features/filters/lib/festivalBrowseFilters";
import { useFestivalBrowseFilters } from "@/features/filters/lib/useFestivalBrowseFilters";
import { FestivalBrowseSummary } from "@/features/festivals/components/FestivalBrowseSummary";
import { FestivalList } from "@/features/festivals/components/FestivalList";
import {
  buildFestivalRoutePath,
  findFestivalByRouteKey,
  getFestivalRouteKey,
} from "@/features/festivals/lib/festivalRouting";
import { useFestivalsQuery } from "@/features/festivals/hooks/useFestivalsQuery";
import type { Festival } from "@/features/festivals/types/festival";
import { FestivalMap } from "@/features/map/components/FestivalMap";
import styles from "@/features/festivals/components/FestivalBrowseView.module.css";

const EMPTY_FESTIVALS: Festival[] = [];

function buildMapFestivals(festivals: Festival[], selectedFestival: Festival | null) {
  if (!selectedFestival) {
    return festivals;
  }

  if (festivals.some((festival) => festival.id === selectedFestival.id)) {
    return festivals;
  }

  return [selectedFestival, ...festivals];
}

function LoadingPanel({ title }: { title: string }) {
  return (
    <Panel className={styles.loadingPanel} padding="md">
      <span className={styles.loadingEyebrow}>Loading</span>
      <strong className={styles.loadingTitle}>{title}</strong>
      <div className={styles.loadingBar} />
      <div className={styles.loadingBarWide} />
    </Panel>
  );
}

export function FestivalBrowseView() {
  const { festivalSlugOrId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const festivalsQuery = useFestivalsQuery();
  const browseFilters = useFestivalBrowseFilters();
  const deferredSearch = useDeferredValue(browseFilters.filters.search);

  const filters = useMemo(
    () => ({
      ...browseFilters.filters,
      search: deferredSearch,
    }),
    [browseFilters.filters, deferredSearch],
  );

  const festivals = festivalsQuery.data?.festivals ?? EMPTY_FESTIVALS;
  const filteredFestivals = useMemo(
    () => applyFestivalBrowseFilters(festivals, filters),
    [festivals, filters],
  );
  const selectedFestival = useMemo(
    () => findFestivalByRouteKey(festivals, festivalSlugOrId),
    [festivalSlugOrId, festivals],
  );
  const isRouteMissing =
    Boolean(festivalSlugOrId) && !selectedFestival && !festivalsQuery.isLoading;
  const isOutsideFilters = Boolean(
    selectedFestival &&
    !filteredFestivals.some((festival) => festival.id === selectedFestival.id),
  );
  const mapFestivals = useMemo(
    () => buildMapFestivals(filteredFestivals, selectedFestival),
    [filteredFestivals, selectedFestival],
  );
  const stateOptions = useMemo(() => buildFestivalStateOptions(festivals), [festivals]);
  const monthOptions = useMemo(() => buildFestivalMonthOptions(festivals), [festivals]);
  const mappedCount = filteredFestivals.filter(
    (festival) => festival.hasCoordinates,
  ).length;
  const stateCount = new Set(
    filteredFestivals.map((festival) => festival.stateCode).filter(Boolean),
  ).size;

  function openFestival(festival: Festival) {
    navigate(buildFestivalRoutePath(getFestivalRouteKey(festival), location.search));
  }

  function closeFestival() {
    navigate(buildFestivalRoutePath(null, location.search));
  }

  if (festivalsQuery.isError) {
    return (
      <main className={styles.page}>
        <EmptyState
          action={
            <Button onClick={() => festivalsQuery.refetch()} variant="primary">
              Retry feed
            </Button>
          }
          description={
            festivalsQuery.error instanceof Error
              ? festivalsQuery.error.message
              : "The festival feed could not be loaded."
          }
          title="Festival feed unavailable"
        />
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <FestivalBrowseSummary
        metadata={festivalsQuery.data?.metadata ?? null}
        plottedCount={mappedCount}
        stateCount={stateCount}
        totalCount={festivals.length}
        visibleCount={filteredFestivals.length}
      />

      <section className={styles.layout}>
        <aside className={styles.sidebar}>
          <FestivalFilters
            filters={browseFilters.filters}
            hasActiveFilters={browseFilters.hasActiveFilters}
            monthOptions={monthOptions}
            onClearFilters={browseFilters.clearFilters}
            onIncludeDiscontinuedChange={browseFilters.setIncludeDiscontinued}
            onMonthChange={browseFilters.setMonth}
            onSearchChange={browseFilters.setSearch}
            onSortChange={browseFilters.setSort}
            onStateCodeChange={browseFilters.setStateCode}
            onStatusChange={browseFilters.setStatus}
            stateOptions={stateOptions}
            totalCount={festivals.length}
            visibleCount={filteredFestivals.length}
          />

          {festivalsQuery.isLoading ? (
            <LoadingPanel title="Loading festivals" />
          ) : (
            <FestivalList
              festivals={filteredFestivals}
              onSelectFestival={openFestival}
              selectedFestivalId={selectedFestival?.id ?? null}
            />
          )}
        </aside>

        <section className={styles.mainColumn}>
          {festivalsQuery.isLoading ? (
            <LoadingPanel title="Preparing the map" />
          ) : (
            <FestivalMap
              festivals={mapFestivals}
              onSelectFestival={openFestival}
              selectedFestivalId={selectedFestival?.id ?? null}
            />
          )}

          <FestivalDetailPanel
            festival={selectedFestival}
            isOutsideFilters={isOutsideFilters}
            isRouteMissing={isRouteMissing}
            onClose={closeFestival}
            onResetFilters={browseFilters.clearFilters}
          />
        </section>
      </section>
    </main>
  );
}
