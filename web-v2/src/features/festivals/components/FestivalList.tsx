import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Panel } from "@/components/ui/Panel";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Skeleton, SkeletonCard, SkeletonText } from "@/components/ui/Skeleton";
import { FestivalCard } from "@/features/festivals/components/FestivalCard";
import type { Festival, FestivalStatus } from "@/features/festivals/types/festival";
import styles from "@/features/festivals/components/FestivalList.module.css";

interface FestivalListProps {
  festivals: Festival[];
  isLoading: boolean;
  selectedFestivalId: string | null;
  onSelectFestival: (festival: Festival) => void;
  surface?: "panel" | "plain";
  groupedByStatus?: boolean;
}

const STATUS_GROUP_ORDER: FestivalStatus[] = [
  "active",
  "upcoming",
  "inactive",
  "discontinued",
  "unknown",
];

const STATUS_GROUP_LABELS: Record<FestivalStatus, string> = {
  active: "Active",
  upcoming: "Upcoming",
  inactive: "Inactive",
  discontinued: "Retired",
  unknown: "Other",
};

export function FestivalList({
  festivals,
  isLoading,
  selectedFestivalId,
  onSelectFestival,
  surface = "panel",
  groupedByStatus = false,
}: FestivalListProps) {
  const listContent =
    festivals.length === 0 ? (
      <EmptyState
        description="Adjust the search, state, or season filters to widen the browse set."
        title="No festivals match these filters"
        variant="inline"
      />
    ) : surface === "plain" && groupedByStatus ? (
      <div className={styles.groups}>
        {STATUS_GROUP_ORDER.map((status) => ({
          festivals: festivals.filter((festival) => festival.status === status),
          label: STATUS_GROUP_LABELS[status],
          status,
        }))
          .filter((group) => group.festivals.length > 0)
          .map((group) => (
            <section className={styles.group} key={group.status}>
              <p className={styles.groupTitle}>{group.label}</p>
              <div className={`${styles.list} ${styles.groupList}`}>
                {group.festivals.map((festival) => (
                  <FestivalCard
                    festival={festival}
                    isSelected={festival.id === selectedFestivalId}
                    key={festival.id}
                    onSelectFestival={onSelectFestival}
                  />
                ))}
              </div>
            </section>
          ))}
      </div>
    ) : (
      <div
        className={
          surface === "plain" ? `${styles.list} ${styles.listPlain}` : styles.list
        }
      >
        {festivals.map((festival) => (
          <FestivalCard
            festival={festival}
            isSelected={festival.id === selectedFestivalId}
            key={festival.id}
            onSelectFestival={onSelectFestival}
          />
        ))}
      </div>
    );

  if (isLoading) {
    const loadingList = (
      <div
        className={
          surface === "plain" ? `${styles.list} ${styles.listPlain}` : styles.list
        }
        aria-hidden="true"
      >
        {Array.from({ length: 5 }, (_, index) => (
          <SkeletonCard key={`festival-card-skeleton-${index + 1}`} />
        ))}
      </div>
    );

    if (surface === "plain") {
      return loadingList;
    }

    return (
      <Panel className={styles.panel} padding="md" variant="material">
        <div className={styles.loadingHeader}>
          <div className={styles.loadingCopy}>
            <Skeleton height="1.15rem" width="6.5rem" />
            <SkeletonText lines={2} />
          </div>
          <Skeleton height="1.75rem" radius="999px" width="5.25rem" />
        </div>
        {loadingList}
      </Panel>
    );
  }

  if (surface === "plain") {
    return listContent;
  }

  return (
    <Panel className={styles.panel} padding="md" variant="material">
      <SectionHeader
        action={<Badge tone="muted">{festivals.length} shown</Badge>}
        description="The list and map stay in sync with the active browse filters."
        title="Festival list"
      />
      {listContent}
    </Panel>
  );
}
