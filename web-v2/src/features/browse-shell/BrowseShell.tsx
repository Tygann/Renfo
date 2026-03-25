import type { ReactNode } from "react";

import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { BrowseDetailRail } from "@/features/browse-shell/BrowseDetailRail";
import { BrowseListRail } from "@/features/browse-shell/BrowseListRail";
import { BrowseMapCanvas } from "@/features/browse-shell/BrowseMapCanvas";
import { BrowseUtilityDock } from "@/features/browse-shell/BrowseUtilityDock";
import type {
  FestivalBrowseFilters,
  FestivalFacetOption,
  FestivalStatusFilter,
} from "@/features/filters/lib/festivalBrowseFilters";
import type {
  Festival,
  FestivalFeedMetadata,
} from "@/features/festivals/types/festival";
import styles from "@/features/browse-shell/BrowseShell.module.css";

interface BrowseShellProps {
  festivals: Festival[];
  filteredFestivals: Festival[];
  mapFestivals: Festival[];
  selectedFestival: Festival | null;
  metadata: FestivalFeedMetadata | null;
  isLoading: boolean;
  isRouteMissing: boolean;
  isOutsideFilters: boolean;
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
  onCloseFestival: () => void;
  overlay?: ReactNode;
}

const EMPTY_FESTIVALS: Festival[] = [];

export function BrowseShell({
  festivals,
  filteredFestivals,
  mapFestivals,
  selectedFestival,
  metadata,
  isLoading,
  isRouteMissing,
  isOutsideFilters,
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
  onCloseFestival,
  overlay,
}: BrowseShellProps) {
  const showDetailRail = Boolean(selectedFestival || isRouteMissing);

  return (
    <main className={styles.shell}>
      <div className={styles.mapLayer}>
        <BrowseMapCanvas
          festivals={mapFestivals}
          isLoading={isLoading}
          onOpenFestival={onOpenFestival}
          selectedFestivalId={selectedFestival?.id ?? null}
        />
      </div>

      <div className={styles.utilityDock}>
        <BrowseUtilityDock />
      </div>

      <aside className={styles.listRail}>
        <BrowseListRail
          festivals={festivals}
          filteredFestivals={filteredFestivals}
          filters={filters}
          hasActiveFilters={hasActiveFilters}
          isLoading={isLoading}
          metadata={metadata}
          monthOptions={monthOptions}
          onClearFilters={onClearFilters}
          onIncludeDiscontinuedChange={onIncludeDiscontinuedChange}
          onMonthChange={onMonthChange}
          onOpenFestival={onOpenFestival}
          onSearchChange={onSearchChange}
          onSortChange={onSortChange}
          onStateCodeChange={onStateCodeChange}
          onStatusChange={onStatusChange}
          selectedFestivalId={selectedFestival?.id ?? null}
          stateOptions={stateOptions}
        />
      </aside>

      {showDetailRail ? (
        <section className={styles.detailRail}>
          <BrowseDetailRail
            festival={selectedFestival}
            isLoading={isLoading}
            isOutsideFilters={isOutsideFilters}
            isRouteMissing={isRouteMissing}
            onCloseFestival={onCloseFestival}
            onResetFilters={onClearFilters}
          />
        </section>
      ) : null}

      {overlay ? <div className={styles.overlaySlot}>{overlay}</div> : null}
    </main>
  );
}

interface BrowseShellErrorStateProps {
  description: ReactNode;
  onRetry: () => void;
}

export function BrowseShellErrorState({
  description,
  onRetry,
}: BrowseShellErrorStateProps) {
  return (
    <main className={`${styles.shell} ${styles.shellError}`}>
      <div className={styles.mapLayer}>
        <BrowseMapCanvas
          festivals={EMPTY_FESTIVALS}
          isLoading={false}
          onOpenFestival={() => undefined}
          selectedFestivalId={null}
        />
      </div>

      <div className={styles.centerOverlay}>
        <EmptyState
          action={
            <Button onClick={onRetry} variant="primary">
              Retry feed
            </Button>
          }
          description={description}
          title="Festival feed unavailable"
        />
      </div>
    </main>
  );
}
