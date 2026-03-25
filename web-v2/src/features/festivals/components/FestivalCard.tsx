import type { Festival } from "@/features/festivals/types/festival";
import styles from "@/features/festivals/components/FestivalCard.module.css";

interface FestivalCardProps {
  festival: Festival;
  isSelected: boolean;
  onSelectFestival: (festival: Festival) => void;
}

function getFestivalInitials(name: string) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toUpperCase();

  return initials || "RF";
}

export function FestivalCard({
  festival,
  isSelected,
  onSelectFestival,
}: FestivalCardProps) {
  const initials = getFestivalInitials(festival.name);

  return (
    <button
      aria-pressed={isSelected}
      className={isSelected ? `${styles.card} ${styles.selected}` : styles.card}
      onClick={() => onSelectFestival(festival)}
      type="button"
    >
      <div className={styles.rowMain}>
        {festival.logoUrl ? (
          <img
            alt=""
            aria-hidden="true"
            className={styles.logo}
            src={festival.logoUrl}
          />
        ) : (
          <span aria-hidden="true" className={`${styles.logo} ${styles.logoFallback}`}>
            {initials}
          </span>
        )}

        <div className={styles.copy}>
          <h3 className={styles.title}>{festival.name}</h3>
        </div>
      </div>
    </button>
  );
}
