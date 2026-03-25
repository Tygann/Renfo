import { Badge } from "@/components/ui/Badge";
import {
  formatFestivalDateRange,
  formatFestivalTimeRange,
  getFestivalStatusTone,
} from "@/features/festivals/lib/festivalFormatting";
import type { Festival } from "@/features/festivals/types/festival";
import styles from "@/features/festivals/components/FestivalCard.module.css";

interface FestivalCardProps {
  festival: Festival;
  isSelected: boolean;
  onSelectFestival: (festival: Festival) => void;
}

export function FestivalCard({
  festival,
  isSelected,
  onSelectFestival,
}: FestivalCardProps) {
  return (
    <button
      aria-pressed={isSelected}
      className={isSelected ? `${styles.card} ${styles.selected}` : styles.card}
      onClick={() => onSelectFestival(festival)}
      type="button"
    >
      <div className={styles.header}>
        <div>
          <h3 className={styles.title}>{festival.name}</h3>
          <p className={styles.location}>
            {festival.subtitle ||
              [festival.city, festival.stateCode].filter(Boolean).join(", ")}
          </p>
        </div>
        <Badge tone={getFestivalStatusTone(festival.status)}>
          {festival.statusLabel}
        </Badge>
      </div>
      <div className={styles.metaRow}>
        <span>{formatFestivalDateRange(festival)}</span>
        <span>{formatFestivalTimeRange(festival)}</span>
      </div>
      <div className={styles.footer}>
        {festival.daysUntilStart != null ? (
          <span className={styles.countdown}>
            Starts in {festival.daysUntilStart} day
            {festival.daysUntilStart === 1 ? "" : "s"}
          </span>
        ) : null}
        {!festival.hasCoordinates ? (
          <span className={styles.flag}>Map point still missing</span>
        ) : null}
      </div>
    </button>
  );
}
