import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Panel } from "@/components/ui/Panel";
import { Skeleton, SkeletonText } from "@/components/ui/Skeleton";
import { FestivalDetailContent } from "@/features/detail/components/FestivalDetailContent";
import type { Festival } from "@/features/festivals/types/festival";
import styles from "@/features/detail/components/FestivalDetailPanel.module.css";

interface FestivalDetailPanelProps {
  festival: Festival | null;
  isLoading: boolean;
  isRouteMissing: boolean;
  isOutsideFilters: boolean;
  onClose: () => void;
  onResetFilters: () => void;
  className?: string;
}

export function FestivalDetailPanel({
  festival,
  isLoading,
  isRouteMissing,
  isOutsideFilters,
  onClose,
  onResetFilters,
  className,
}: FestivalDetailPanelProps) {
  if (isLoading) {
    return (
      <Panel
        className={`${styles.panel} ${styles.loadingPanel} ${className ?? ""}`.trim()}
        padding="lg"
        variant="elevated"
      >
        <div className={styles.loadingHero}>
          <div className={styles.loadingHeroCopy}>
            <div className={styles.loadingTopRow}>
              <Skeleton height="1.75rem" radius="999px" width="5rem" />
              <Skeleton height="2.875rem" radius="999px" width="4.5rem" />
            </div>
            <Skeleton height="3.25rem" width="72%" />
            <Skeleton height="1rem" width="44%" />
            <SkeletonText lines={4} />
            <div className={styles.loadingActions}>
              <Skeleton height="2.875rem" radius="999px" width="10.5rem" />
              <Skeleton height="2.875rem" radius="999px" width="9rem" />
            </div>
          </div>
          <Skeleton className={styles.loadingLogo} />
        </div>

        <div className={styles.loadingMetaGrid}>
          {Array.from({ length: 4 }, (_, index) => (
            <div className={`${styles.metaCard} ${styles.loadingMetaCard}`} key={index}>
              <Skeleton height="0.8rem" width="3.5rem" />
              <Skeleton height="1rem" width="78%" />
            </div>
          ))}
        </div>

        <div className={styles.loadingLinkGrid}>
          <Skeleton height="3.75rem" radius="var(--radius-lg)" />
          <Skeleton height="3.75rem" radius="var(--radius-lg)" />
          <Skeleton height="3.75rem" radius="var(--radius-lg)" />
        </div>
      </Panel>
    );
  }

  if (isRouteMissing) {
    return (
      <EmptyState
        action={
          <Button onClick={onClose} variant="primary">
            Return to browse
          </Button>
        }
        description="The route resolved before the festival feed loaded, or the current feed does not include a matching slug or id."
        title="Festival not found"
      />
    );
  }

  if (!festival) {
    return (
      <EmptyState
        description="Select a festival from the list or map to inspect the current detail slice."
        title="Choose a festival"
      />
    );
  }
  return (
    <Panel
      className={`${styles.panel} ${className ?? ""}`.trim()}
      padding="lg"
      variant="elevated"
    >
      <FestivalDetailContent
        festival={festival}
        isOutsideFilters={isOutsideFilters}
        onClose={onClose}
        onResetFilters={onResetFilters}
      />
    </Panel>
  );
}
