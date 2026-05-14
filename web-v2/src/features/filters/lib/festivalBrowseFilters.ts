import {
  compareFestivalsByName,
  compareFestivalsByStartDate,
  compareFestivalsByUpdatedAt,
} from "@/features/festivals/lib/festivalMappers";
import type { Festival } from "@/features/festivals/types/festival";

export const FESTIVAL_STATUS_FILTERS = [
  "all",
  "upcoming",
  "active",
  "inactive",
  "discontinued",
] as const;
export const FESTIVAL_SORT_MODES = ["calendar", "alphabetical", "updated"] as const;

export type FestivalStatusFilter = (typeof FESTIVAL_STATUS_FILTERS)[number];
export type FestivalSortMode = (typeof FESTIVAL_SORT_MODES)[number];

export interface FestivalBrowseFilters {
  search: string;
  stateCode: string;
  status: FestivalStatusFilter;
  month: string;
  includeDiscontinued: boolean;
  sort: FestivalSortMode;
}

export interface FestivalFacetOption {
  value: string;
  label: string;
  count: number;
}

export const DEFAULT_FESTIVAL_BROWSE_FILTERS: FestivalBrowseFilters = Object.freeze({
  search: "",
  stateCode: "",
  status: "all",
  month: "",
  includeDiscontinued: false,
  sort: "calendar",
});

function normalizeStatusFilter(value: string | null): FestivalStatusFilter {
  return FESTIVAL_STATUS_FILTERS.includes(value as FestivalStatusFilter)
    ? (value as FestivalStatusFilter)
    : DEFAULT_FESTIVAL_BROWSE_FILTERS.status;
}

function normalizeSortMode(value: string | null): FestivalSortMode {
  return FESTIVAL_SORT_MODES.includes(value as FestivalSortMode)
    ? (value as FestivalSortMode)
    : DEFAULT_FESTIVAL_BROWSE_FILTERS.sort;
}

export function parseFestivalBrowseFilters(
  searchParams: URLSearchParams,
): FestivalBrowseFilters {
  return {
    search: String(searchParams.get("q") ?? "").trim(),
    stateCode: String(searchParams.get("state") ?? "")
      .trim()
      .toUpperCase(),
    status: normalizeStatusFilter(searchParams.get("status")),
    month: String(searchParams.get("month") ?? "").trim(),
    includeDiscontinued: searchParams.get("discontinued") === "1",
    sort: normalizeSortMode(searchParams.get("sort")),
  };
}

export function buildFestivalBrowseSearchParams(filters: FestivalBrowseFilters) {
  const searchParams = new URLSearchParams();

  if (filters.search) searchParams.set("q", filters.search);
  if (filters.stateCode) searchParams.set("state", filters.stateCode);
  if (filters.status !== DEFAULT_FESTIVAL_BROWSE_FILTERS.status) {
    searchParams.set("status", filters.status);
  }
  if (filters.month) searchParams.set("month", filters.month);
  if (filters.includeDiscontinued) searchParams.set("discontinued", "1");
  if (filters.sort !== DEFAULT_FESTIVAL_BROWSE_FILTERS.sort) {
    searchParams.set("sort", filters.sort);
  }

  return searchParams;
}

export function hasActiveFestivalBrowseFilters(filters: FestivalBrowseFilters) {
  return JSON.stringify(filters) !== JSON.stringify(DEFAULT_FESTIVAL_BROWSE_FILTERS);
}

function sortFestivals(festivals: Festival[], mode: FestivalSortMode) {
  const sorted = [...festivals];

  sorted.sort(
    mode === "alphabetical"
      ? compareFestivalsByName
      : mode === "updated"
        ? compareFestivalsByUpdatedAt
        : compareFestivalsByStartDate,
  );

  return sorted;
}

export function applyFestivalBrowseFilters(
  festivals: Festival[],
  filters: FestivalBrowseFilters,
) {
  const normalizedSearch = filters.search.toLowerCase();
  const selectedMonth = filters.month ? Number(filters.month) : null;

  const filtered = festivals.filter((festival) => {
    if (
      filters.status !== "discontinued" &&
      !filters.includeDiscontinued &&
      festival.status === "discontinued"
    ) {
      return false;
    }

    if (filters.stateCode && festival.stateCode !== filters.stateCode) {
      return false;
    }

    if (filters.status !== "all" && festival.status !== filters.status) {
      return false;
    }

    if (selectedMonth != null && festival.startMonth !== selectedMonth) {
      return false;
    }

    if (normalizedSearch && !festival.searchableText.includes(normalizedSearch)) {
      return false;
    }

    return true;
  });

  return sortFestivals(filtered, filters.sort);
}

export function buildFestivalStateOptions(festivals: Festival[]): FestivalFacetOption[] {
  const counts = new Map<string, FestivalFacetOption>();

  festivals.forEach((festival) => {
    if (!festival.stateCode) {
      return;
    }

    const current = counts.get(festival.stateCode) ?? {
      value: festival.stateCode,
      label: festival.stateName,
      count: 0,
    };

    current.count += 1;
    counts.set(festival.stateCode, current);
  });

  return [...counts.values()].sort((a, b) => a.label.localeCompare(b.label));
}

export function buildFestivalMonthOptions(festivals: Festival[]): FestivalFacetOption[] {
  const counts = new Map<number, number>();
  const formatter = new Intl.DateTimeFormat("en-US", { month: "long" });

  festivals.forEach((festival) => {
    if (festival.startMonth == null) {
      return;
    }

    counts.set(festival.startMonth, (counts.get(festival.startMonth) ?? 0) + 1);
  });

  return [...counts.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([month, count]) => ({
      value: String(month),
      label: formatter.format(new Date(2026, month - 1, 1)),
      count,
    }));
}
