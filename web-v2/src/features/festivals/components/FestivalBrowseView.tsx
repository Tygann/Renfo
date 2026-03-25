import { useDeferredValue, useMemo } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";

import {
  BrowseShell,
  BrowseShellErrorState,
} from "@/features/browse-shell/BrowseShell";
import {
  applyFestivalBrowseFilters,
  buildFestivalMonthOptions,
  buildFestivalStateOptions,
} from "@/features/filters/lib/festivalBrowseFilters";
import { useFestivalBrowseFilters } from "@/features/filters/lib/useFestivalBrowseFilters";
import { useFestivalsQuery } from "@/features/festivals/hooks/useFestivalsQuery";
import {
  buildFestivalRoutePath,
  findFestivalByRouteKey,
  getFestivalRouteKey,
} from "@/features/festivals/lib/festivalRouting";
import type { Festival } from "@/features/festivals/types/festival";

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
  const metadata = festivalsQuery.data?.metadata ?? null;

  function openFestival(festival: Festival) {
    navigate(buildFestivalRoutePath(getFestivalRouteKey(festival), location.search));
  }

  function closeFestival() {
    navigate(buildFestivalRoutePath(null, location.search));
  }

  if (festivalsQuery.isError) {
    return (
      <BrowseShellErrorState
        description={
          festivalsQuery.error instanceof Error
            ? festivalsQuery.error.message
            : "The festival feed could not be loaded."
        }
        onRetry={() => festivalsQuery.refetch()}
      />
    );
  }

  return (
    <BrowseShell
      festivals={festivals}
      filteredFestivals={filteredFestivals}
      filters={browseFilters.filters}
      hasActiveFilters={browseFilters.hasActiveFilters}
      isLoading={festivalsQuery.isLoading}
      isOutsideFilters={isOutsideFilters}
      isRouteMissing={isRouteMissing}
      mapFestivals={mapFestivals}
      metadata={metadata}
      monthOptions={monthOptions}
      onClearFilters={browseFilters.clearFilters}
      onCloseFestival={closeFestival}
      onIncludeDiscontinuedChange={browseFilters.setIncludeDiscontinued}
      onMonthChange={browseFilters.setMonth}
      onOpenFestival={openFestival}
      onSearchChange={browseFilters.setSearch}
      onSortChange={browseFilters.setSort}
      onStateCodeChange={browseFilters.setStateCode}
      onStatusChange={browseFilters.setStatus}
      selectedFestival={selectedFestival}
      stateOptions={stateOptions}
    />
  );
}
