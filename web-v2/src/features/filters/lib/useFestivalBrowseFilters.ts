import { startTransition } from "react";
import { useSearchParams } from "react-router-dom";

import {
  buildFestivalBrowseSearchParams,
  DEFAULT_FESTIVAL_BROWSE_FILTERS,
  hasActiveFestivalBrowseFilters,
  parseFestivalBrowseFilters,
  type FestivalBrowseFilters,
} from "@/features/filters/lib/festivalBrowseFilters";

export function useFestivalBrowseFilters() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = parseFestivalBrowseFilters(searchParams);

  function updateFilters(nextPartial: Partial<FestivalBrowseFilters>) {
    const nextFilters = {
      ...filters,
      ...nextPartial,
    };

    startTransition(() => {
      setSearchParams(buildFestivalBrowseSearchParams(nextFilters), { replace: true });
    });
  }

  return {
    filters,
    hasActiveFilters: hasActiveFestivalBrowseFilters(filters),
    setSearch(search: string) {
      updateFilters({ search });
    },
    setStateCode(stateCode: string) {
      updateFilters({ stateCode });
    },
    setStatus(status: FestivalBrowseFilters["status"]) {
      updateFilters({ status });
    },
    setMonth(month: string) {
      updateFilters({ month });
    },
    setSort(sort: FestivalBrowseFilters["sort"]) {
      updateFilters({ sort });
    },
    setIncludeDiscontinued(includeDiscontinued: boolean) {
      updateFilters({ includeDiscontinued });
    },
    clearFilters() {
      startTransition(() => {
        setSearchParams(
          buildFestivalBrowseSearchParams(DEFAULT_FESTIVAL_BROWSE_FILTERS),
          {
            replace: true,
          },
        );
      });
    },
  };
}
