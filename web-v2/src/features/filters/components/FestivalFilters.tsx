import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Panel } from "@/components/ui/Panel";
import { Select } from "@/components/ui/Select";
import {
  SegmentedControl,
  type SegmentedControlOption,
} from "@/components/ui/SegmentedControl";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Skeleton, SkeletonText } from "@/components/ui/Skeleton";
import type {
  FestivalBrowseFilters,
  FestivalFacetOption,
  FestivalStatusFilter,
} from "@/features/filters/lib/festivalBrowseFilters";
import styles from "@/features/filters/components/FestivalFilters.module.css";

const STATUS_FILTER_OPTIONS: SegmentedControlOption<FestivalStatusFilter>[] = [
  { label: "All", value: "all" },
  { label: "Upcoming", value: "upcoming" },
  { label: "Active", value: "active" },
  { label: "Inactive", value: "inactive" },
  { label: "Retired", value: "discontinued" },
];

interface FestivalFiltersProps {
  filters: FestivalBrowseFilters;
  stateOptions: FestivalFacetOption[];
  monthOptions: FestivalFacetOption[];
  totalCount: number;
  visibleCount: number;
  isLoading: boolean;
  hasActiveFilters: boolean;
  onSearchChange: (value: string) => void;
  onStateCodeChange: (value: string) => void;
  onStatusChange: (value: FestivalStatusFilter) => void;
  onMonthChange: (value: string) => void;
  onSortChange: (value: FestivalBrowseFilters["sort"]) => void;
  onIncludeDiscontinuedChange: (value: boolean) => void;
  onClearFilters: () => void;
  surface?: "panel" | "plain";
  hideSearch?: boolean;
  compact?: boolean;
}

export function FestivalFilters({
  filters,
  stateOptions,
  monthOptions,
  totalCount,
  visibleCount,
  isLoading,
  hasActiveFilters,
  onSearchChange,
  onStateCodeChange,
  onStatusChange,
  onMonthChange,
  onSortChange,
  onIncludeDiscontinuedChange,
  onClearFilters,
  surface = "panel",
  hideSearch = false,
  compact = false,
}: FestivalFiltersProps) {
  const controlsClassName = compact
    ? `${styles.controls} ${styles.controlsCompact}`
    : styles.controls;
  const selectRowClassName = compact
    ? `${styles.selectRow} ${styles.selectRowCompact}`
    : styles.selectRow;
  const controls = (
    <div className={controlsClassName}>
      {!hideSearch ? (
        <label className={styles.field}>
          <span className={styles.label}>Search</span>
          <Input
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Festival, city, state, or keyword"
            type="search"
            value={filters.search}
          />
        </label>
      ) : null}

      <div className={styles.field}>
        <span className={styles.label}>Status</span>
        <SegmentedControl
          ariaLabel="Festival status filter"
          onChange={onStatusChange}
          options={STATUS_FILTER_OPTIONS}
          value={filters.status}
        />
      </div>

      <div className={selectRowClassName}>
        <label className={styles.field}>
          <span className={styles.label}>State</span>
          <Select
            onChange={(event) => onStateCodeChange(event.target.value)}
            value={filters.stateCode}
          >
            <option value="">All states</option>
            {stateOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label} ({option.count})
              </option>
            ))}
          </Select>
        </label>

        <label className={styles.field}>
          <span className={styles.label}>Season</span>
          <Select
            onChange={(event) => onMonthChange(event.target.value)}
            value={filters.month}
          >
            <option value="">Any month</option>
            {monthOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label} ({option.count})
              </option>
            ))}
          </Select>
        </label>
      </div>

      <div className={selectRowClassName}>
        <label className={styles.field}>
          <span className={styles.label}>Sort</span>
          <Select
            onChange={(event) =>
              onSortChange(event.target.value as FestivalBrowseFilters["sort"])
            }
            value={filters.sort}
          >
            <option value="calendar">Calendar order</option>
            <option value="alphabetical">Alphabetical</option>
            <option value="updated">Recently updated</option>
          </Select>
        </label>

        <div className={styles.toggleCard}>
          <label className={styles.toggle}>
            <span className={styles.toggleCopy}>
              <strong>Include discontinued</strong>
              <small>Keep retired events visible.</small>
            </span>
            <span className={styles.switchWrap}>
              <input
                checked={filters.includeDiscontinued}
                className={styles.checkbox}
                onChange={(event) => onIncludeDiscontinuedChange(event.target.checked)}
                type="checkbox"
              />
              <span aria-hidden="true" className={styles.switch}>
                <span className={styles.switchThumb} />
              </span>
            </span>
          </label>
        </div>
      </div>
    </div>
  );

  if (isLoading) {
    const loadingContent = (
      <div className={controlsClassName} aria-hidden="true">
        {!hideSearch ? (
          <div className={styles.field}>
            <Skeleton height="0.8rem" width="3rem" />
            <Skeleton height="3rem" radius="var(--radius-md)" />
          </div>
        ) : null}

        <div className={styles.field}>
          <Skeleton height="0.8rem" width="3.5rem" />
          <div className={styles.loadingSegmented}>
            <Skeleton height="2.6875rem" radius="var(--radius-lg)" />
            <Skeleton height="2.6875rem" radius="var(--radius-lg)" />
            <Skeleton height="2.6875rem" radius="var(--radius-lg)" />
          </div>
        </div>

        <div className={selectRowClassName}>
          <div className={styles.field}>
            <Skeleton height="0.8rem" width="2.75rem" />
            <Skeleton height="3rem" radius="var(--radius-md)" />
          </div>
          <div className={styles.field}>
            <Skeleton height="0.8rem" width="3rem" />
            <Skeleton height="3rem" radius="var(--radius-md)" />
          </div>
        </div>

        <div className={selectRowClassName}>
          <div className={styles.field}>
            <Skeleton height="0.8rem" width="2.5rem" />
            <Skeleton height="3rem" radius="var(--radius-md)" />
          </div>
          <div className={styles.toggleCard}>
            <div className={styles.loadingToggle}>
              <Skeleton height="1.75rem" radius="999px" width="3rem" />
              <div className={styles.toggleCopy}>
                <Skeleton height="0.95rem" width="8.75rem" />
                <Skeleton height="0.8rem" width="11rem" />
              </div>
            </div>
          </div>
        </div>
      </div>
    );

    if (surface === "plain") {
      return loadingContent;
    }

    return (
      <Panel className={styles.panel} padding="md" variant="material">
        <div className={styles.loadingHeader}>
          <Skeleton height="1.15rem" width="5.5rem" />
          <SkeletonText lines={2} />
        </div>
        {loadingContent}
      </Panel>
    );
  }

  if (surface === "plain") {
    return controls;
  }

  return (
    <Panel className={styles.panel} padding="md" variant="material">
      <SectionHeader
        action={
          hasActiveFilters ? (
            <Button onClick={onClearFilters} variant="subtle">
              Reset
            </Button>
          ) : null
        }
        description={`${visibleCount} of ${totalCount} festivals currently in view.`}
        title="Filters"
      />
      {controls}
    </Panel>
  );
}
