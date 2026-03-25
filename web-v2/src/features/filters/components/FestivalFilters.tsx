import { Button } from "@/components/ui/Button";
import { Panel } from "@/components/ui/Panel";
import type {
  FestivalBrowseFilters,
  FestivalFacetOption,
  FestivalStatusFilter,
} from "@/features/filters/lib/festivalBrowseFilters";
import styles from "@/features/filters/components/FestivalFilters.module.css";

const STATUS_FILTER_LABELS: Record<FestivalStatusFilter, string> = {
  all: "All",
  upcoming: "Upcoming",
  active: "Active",
  inactive: "Inactive",
  discontinued: "Discontinued",
};

interface FestivalFiltersProps {
  filters: FestivalBrowseFilters;
  stateOptions: FestivalFacetOption[];
  monthOptions: FestivalFacetOption[];
  totalCount: number;
  visibleCount: number;
  hasActiveFilters: boolean;
  onSearchChange: (value: string) => void;
  onStateCodeChange: (value: string) => void;
  onStatusChange: (value: FestivalStatusFilter) => void;
  onMonthChange: (value: string) => void;
  onSortChange: (value: FestivalBrowseFilters["sort"]) => void;
  onIncludeDiscontinuedChange: (value: boolean) => void;
  onClearFilters: () => void;
}

export function FestivalFilters({
  filters,
  stateOptions,
  monthOptions,
  totalCount,
  visibleCount,
  hasActiveFilters,
  onSearchChange,
  onStateCodeChange,
  onStatusChange,
  onMonthChange,
  onSortChange,
  onIncludeDiscontinuedChange,
  onClearFilters,
}: FestivalFiltersProps) {
  return (
    <Panel className={styles.panel}>
      <div className={styles.header}>
        <div>
          <h2 className={styles.title}>Filters</h2>
          <p className={styles.description}>
            {visibleCount} of {totalCount} festivals currently in view.
          </p>
        </div>
        {hasActiveFilters ? (
          <Button onClick={onClearFilters} variant="ghost">
            Reset
          </Button>
        ) : null}
      </div>

      <div className={styles.controls}>
        <label className={styles.field}>
          <span className={styles.label}>Search</span>
          <input
            className={styles.input}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Festival, city, state, or keyword"
            type="search"
            value={filters.search}
          />
        </label>

        <div className={styles.field}>
          <span className={styles.label}>Status</span>
          <div className={styles.statusRow}>
            {Object.entries(STATUS_FILTER_LABELS).map(([value, label]) => {
              const isActive = filters.status === value;

              return (
                <button
                  className={
                    isActive
                      ? `${styles.statusChip} ${styles.statusChipActive}`
                      : styles.statusChip
                  }
                  key={value}
                  onClick={() => onStatusChange(value as FestivalStatusFilter)}
                  type="button"
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className={styles.selectRow}>
          <label className={styles.field}>
            <span className={styles.label}>State</span>
            <select
              className={styles.select}
              onChange={(event) => onStateCodeChange(event.target.value)}
              value={filters.stateCode}
            >
              <option value="">All states</option>
              {stateOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label} ({option.count})
                </option>
              ))}
            </select>
          </label>

          <label className={styles.field}>
            <span className={styles.label}>Season</span>
            <select
              className={styles.select}
              onChange={(event) => onMonthChange(event.target.value)}
              value={filters.month}
            >
              <option value="">Any month</option>
              {monthOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label} ({option.count})
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className={styles.selectRow}>
          <label className={styles.field}>
            <span className={styles.label}>Sort</span>
            <select
              className={styles.select}
              onChange={(event) =>
                onSortChange(event.target.value as FestivalBrowseFilters["sort"])
              }
              value={filters.sort}
            >
              <option value="calendar">Calendar order</option>
              <option value="alphabetical">Alphabetical</option>
              <option value="updated">Recently updated</option>
            </select>
          </label>

          <label className={styles.toggle}>
            <input
              checked={filters.includeDiscontinued}
              onChange={(event) => onIncludeDiscontinuedChange(event.target.checked)}
              type="checkbox"
            />
            <span>
              <strong>Include discontinued</strong>
              <small>Keep retired events visible in the browse set.</small>
            </span>
          </label>
        </div>
      </div>
    </Panel>
  );
}
