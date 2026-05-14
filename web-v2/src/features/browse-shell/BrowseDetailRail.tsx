import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton, SkeletonText } from "@/components/ui/Skeleton";
import { RailSurface } from "@/components/surfaces/RailSurface";
import { FestivalDetailContent } from "@/features/detail/components/FestivalDetailContent";
import type { Festival } from "@/features/festivals/types/festival";
import styles from "@/features/browse-shell/BrowseDetailRail.module.css";

interface BrowseDetailRailProps {
  festival: Festival | null;
  isLoading: boolean;
  isRouteMissing: boolean;
  isOutsideFilters: boolean;
  onCloseFestival: () => void;
  onResetFilters: () => void;
}

function DetailRailLoadingState() {
  return (
    <div aria-hidden="true" className={styles.loading}>
      <div className={styles.loadingTopRow}>
        <Skeleton height="1.75rem" radius="999px" width="5rem" />
        <Skeleton height="2.75rem" radius="999px" width="4.5rem" />
      </div>

      <div className={styles.loadingHero}>
        <div className={styles.loadingCopy}>
          <Skeleton height="3rem" width="72%" />
          <Skeleton height="1rem" width="42%" />
          <Skeleton height="1rem" width="36%" />
        </div>
        <Skeleton className={styles.loadingLogo} />
      </div>

      <div className={styles.loadingActions}>
        <Skeleton height="2.875rem" radius="999px" width="10rem" />
        <Skeleton height="2.875rem" radius="999px" width="9rem" />
      </div>

      <div className={styles.loadingSection}>
        <Skeleton height="1rem" width="5rem" />
        <SkeletonText lines={4} />
      </div>

      <div className={styles.loadingSection}>
        <Skeleton height="1rem" width="6rem" />
        <Skeleton height="3.5rem" radius="var(--radius-lg)" />
        <Skeleton height="3.5rem" radius="var(--radius-lg)" />
        <Skeleton height="3.5rem" radius="var(--radius-lg)" />
      </div>
    </div>
  );
}

export function BrowseDetailRail({
  festival,
  isLoading,
  isRouteMissing,
  isOutsideFilters,
  onCloseFestival,
  onResetFilters,
}: BrowseDetailRailProps) {
  return (
    <RailSurface className={styles.surface} padding="lg" scrollable>
      {isLoading ? (
        <DetailRailLoadingState />
      ) : isRouteMissing ? (
        <div className={styles.state}>
          <EmptyState
            action={null}
            description="The route resolved before the festival feed loaded, or the current feed does not include a matching slug or id."
            title="Festival not found"
            variant="inline"
          />
        </div>
      ) : festival ? (
        <FestivalDetailContent
          festival={festival}
          isOutsideFilters={isOutsideFilters}
          onClose={onCloseFestival}
          onResetFilters={onResetFilters}
        />
      ) : (
        <div className={styles.state}>
          <EmptyState
            description="Select a festival from the list or map to inspect the current detail slice."
            title="Choose a festival"
            variant="inline"
          />
        </div>
      )}
    </RailSurface>
  );
}
