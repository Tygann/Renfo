import { EmptyState } from "@/components/ui/EmptyState";
import { Panel } from "@/components/ui/Panel";
import { FestivalCard } from "@/features/festivals/components/FestivalCard";
import type { Festival } from "@/features/festivals/types/festival";
import styles from "@/features/festivals/components/FestivalList.module.css";

interface FestivalListProps {
  festivals: Festival[];
  selectedFestivalId: string | null;
  onSelectFestival: (festival: Festival) => void;
}

export function FestivalList({
  festivals,
  selectedFestivalId,
  onSelectFestival,
}: FestivalListProps) {
  return (
    <Panel className={styles.panel}>
      <div className={styles.header}>
        <div>
          <h2 className={styles.title}>Festival list</h2>
          <p className={styles.description}>
            The list and map are driven by the same filters.
          </p>
        </div>
        <span className={styles.count}>{festivals.length}</span>
      </div>

      {festivals.length === 0 ? (
        <EmptyState
          description="Adjust the search, state, or season filters to widen the browse set."
          title="No festivals match these filters"
        />
      ) : (
        <div className={styles.list}>
          {festivals.map((festival) => (
            <FestivalCard
              festival={festival}
              isSelected={festival.id === selectedFestivalId}
              key={festival.id}
              onSelectFestival={onSelectFestival}
            />
          ))}
        </div>
      )}
    </Panel>
  );
}
