import { Link } from "react-router-dom";

import brandMarkUrl from "@/assets/brand-mark.svg";
import { appEnv } from "@/app/config/env";
import { Button } from "@/components/ui/Button";
import { RailSurface } from "@/components/surfaces/RailSurface";
import { SurfaceSection } from "@/components/surfaces/SurfaceSection";
import { FestivalFilters } from "@/features/filters/components/FestivalFilters";
import type {
  FestivalBrowseFilters,
  FestivalFacetOption,
  FestivalStatusFilter,
} from "@/features/filters/lib/festivalBrowseFilters";
import { FestivalList } from "@/features/festivals/components/FestivalList";
import type {
  Festival,
  FestivalFeedMetadata,
} from "@/features/festivals/types/festival";
import styles from "@/features/browse-shell/BrowseListRail.module.css";

interface BrowseListRailProps {
  festivals: Festival[];
  filteredFestivals: Festival[];
  metadata: FestivalFeedMetadata | null;
  isLoading: boolean;
  selectedFestivalId: string | null;
  stateOptions: FestivalFacetOption[];
  monthOptions: FestivalFacetOption[];
  filters: FestivalBrowseFilters;
  hasActiveFilters: boolean;
  onSearchChange: (value: string) => void;
  onStateCodeChange: (value: string) => void;
  onStatusChange: (value: FestivalStatusFilter) => void;
  onMonthChange: (value: string) => void;
  onSortChange: (value: FestivalBrowseFilters["sort"]) => void;
  onIncludeDiscontinuedChange: (value: boolean) => void;
  onClearFilters: () => void;
  onOpenFestival: (festival: Festival) => void;
}

export function BrowseListRail({
  festivals,
  filteredFestivals,
  metadata,
  isLoading,
  selectedFestivalId,
  stateOptions,
  monthOptions,
  filters,
  hasActiveFilters,
  onSearchChange,
  onStateCodeChange,
  onStatusChange,
  onMonthChange,
  onSortChange,
  onIncludeDiscontinuedChange,
  onClearFilters,
  onOpenFestival,
}: BrowseListRailProps) {
  const mappedCount = filteredFestivals.filter((festival) => festival.hasCoordinates).length;
  const stateCount = new Set(
    filteredFestivals.map((festival) => festival.stateCode).filter(Boolean),
  ).size;

  return (
    <RailSurface className={styles.surface} padding="md">
      <div className={styles.header}>
        <Link className={styles.brandLink} to="/">
          <img alt="" aria-hidden="true" className={styles.brandMark} src={brandMarkUrl} />
          <div className={styles.brandCopy}>
            <span className={styles.brandName}>Renfo</span>
            <span className={styles.brandMeta}>{appEnv.appName}</span>
          </div>
        </Link>
        <span
          className={
            metadata?.dataState === "stale"
              ? `${styles.feedState} ${styles.feedStateWarning}`
              : `${styles.feedState} ${styles.feedStateLive}`
          }
        >
          {metadata?.dataState === "stale" ? "Stale" : "Live"}
        </span>
      </div>

      <div className={styles.metaRow}>
        <div className={styles.summary}>
          <span>{filteredFestivals.length} shown</span>
          <span>{mappedCount} mapped</span>
          <span>{stateCount} states</span>
        </div>
        {hasActiveFilters ? (
          <Button className={styles.resetButton} onClick={onClearFilters} variant="subtle">
            Reset
          </Button>
        ) : null}
      </div>

      {metadata?.lastModified ? (
        <p className={styles.metaText}>Updated {metadata.lastModified}</p>
      ) : null}

      <div className={styles.filtersBlock}>
        <FestivalFilters
          filters={filters}
          hasActiveFilters={hasActiveFilters}
          isLoading={isLoading}
          monthOptions={monthOptions}
          onClearFilters={onClearFilters}
          onIncludeDiscontinuedChange={onIncludeDiscontinuedChange}
          onMonthChange={onMonthChange}
          onSearchChange={onSearchChange}
          onSortChange={onSortChange}
          onStateCodeChange={onStateCodeChange}
          onStatusChange={onStatusChange}
          stateOptions={stateOptions}
          surface="plain"
          totalCount={festivals.length}
          visibleCount={filteredFestivals.length}
        />
      </div>

      <SurfaceSection
        action={<span className={styles.sectionMeta}>{filteredFestivals.length} shown</span>}
        bodyClassName={styles.resultsBody}
        separated
        title="Festivals"
      >
        <FestivalList
          festivals={filteredFestivals}
          isLoading={isLoading}
          onSelectFestival={onOpenFestival}
          selectedFestivalId={selectedFestivalId}
          surface="plain"
        />
      </SurfaceSection>
    </RailSurface>
  );
}
