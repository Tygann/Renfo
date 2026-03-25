import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Panel } from "@/components/ui/Panel";
import { SectionHeader } from "@/components/ui/SectionHeader";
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
    <Panel className={styles.panel} padding="md">
      <SectionHeader
        action={<Badge tone="muted">{festivals.length} shown</Badge>}
        description="The list and map stay in sync with the active browse filters."
        title="Festival list"
      />

      {festivals.length === 0 ? (
        <EmptyState
          description="Adjust the search, state, or season filters to widen the browse set."
          title="No festivals match these filters"
          variant="inline"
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
