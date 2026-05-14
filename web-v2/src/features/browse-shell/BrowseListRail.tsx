import { useEffect, useRef, useState } from "react";
import { Link, NavLink } from "react-router-dom";

import brandMarkUrl from "@/assets/brand-mark.svg";
import { appEnv } from "@/app/config/env";
import { MoreHorizontalIcon, UserIcon } from "@/components/icons/AppIcons";
import { Input } from "@/components/ui/Input";
import { RailSurface } from "@/components/surfaces/RailSurface";
import { FestivalFilters } from "@/features/filters/components/FestivalFilters";
import type {
  FestivalBrowseFilters,
  FestivalFacetOption,
  FestivalStatusFilter,
} from "@/features/filters/lib/festivalBrowseFilters";
import { FestivalList } from "@/features/festivals/components/FestivalList";
import type { Festival, FestivalFeedMetadata } from "@/features/festivals/types/festival";
import styles from "@/features/browse-shell/BrowseListRail.module.css";

interface BrowseListRailProps {
  festivals: Festival[];
  filteredFestivals: Festival[];
  metadata: FestivalFeedMetadata | null;
  isLoading: boolean;
  selectedFestivalId: string | null;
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
}

export function BrowseListRail({
  festivals,
  filteredFestivals,
  metadata,
  isLoading,
  selectedFestivalId,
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
}: BrowseListRailProps) {
  const [isOptionsOpen, setIsOptionsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const mappedCount = filteredFestivals.filter(
    (festival) => festival.hasCoordinates,
  ).length;
  const stateCount = new Set(
    filteredFestivals.map((festival) => festival.stateCode).filter(Boolean),
  ).size;

  useEffect(() => {
    if (!isOptionsOpen) {
      return;
    }

    function handlePointerDown(event: MouseEvent) {
      if (
        menuRef.current &&
        event.target instanceof Node &&
        !menuRef.current.contains(event.target)
      ) {
        setIsOptionsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOptionsOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOptionsOpen]);

  return (
    <RailSurface className={styles.surface} padding="md">
      <div className={styles.header}>
        <Link className={styles.brandLink} to="/">
          <img
            alt=""
            aria-hidden="true"
            className={styles.brandMark}
            src={brandMarkUrl}
          />
          <div className={styles.brandCopy}>
            <span className={styles.brandName}>Renfo</span>
            <span className={styles.brandMeta}>{appEnv.appName}</span>
          </div>
        </Link>

        <div className={styles.headerActions}>
          <button
            aria-expanded={isOptionsOpen}
            aria-haspopup="dialog"
            aria-label="Open browse options"
            className={styles.toolbarButton}
            onClick={() => setIsOptionsOpen((open) => !open)}
            type="button"
          >
            <MoreHorizontalIcon className={styles.toolbarIcon} />
          </button>

          <NavLink
            aria-label="Open account and settings"
            className={({ isActive }) =>
              isActive
                ? `${styles.accountButton} ${styles.accountButtonActive}`
                : styles.accountButton
            }
            to="/account"
          >
            <UserIcon className={styles.toolbarIcon} />
          </NavLink>
        </div>

        {isOptionsOpen ? (
          <div className={styles.optionsMenu} ref={menuRef}>
            <div className={styles.menuSection}>
              <p className={styles.menuTitle}>Browse options</p>
              <FestivalFilters
                compact
                filters={filters}
                hasActiveFilters={hasActiveFilters}
                hideSearch
                isLoading={isLoading}
                monthOptions={monthOptions}
                onClearFilters={onClearFilters}
                onIncludeDiscontinuedChange={onIncludeDiscontinuedChange}
                onMonthChange={onMonthChange}
                onSearchChange={onSearchChange}
                onSortChange={onSortChange}
                onStateCodeChange={onStateCodeChange}
                onStatusChange={onStatusChange}
                stateOptions={stateOptions}
                surface="plain"
                totalCount={festivals.length}
                visibleCount={filteredFestivals.length}
              />
            </div>

            <div className={styles.menuFooter}>
              {hasActiveFilters ? (
                <button
                  className={styles.menuButton}
                  onClick={() => {
                    onClearFilters();
                    setIsOptionsOpen(false);
                  }}
                  type="button"
                >
                  Reset filters
                </button>
              ) : null}
              <NavLink
                className={styles.menuLink}
                onClick={() => setIsOptionsOpen(false)}
                to="/submissions"
              >
                Submissions
              </NavLink>
              <NavLink
                className={styles.menuLink}
                onClick={() => setIsOptionsOpen(false)}
                to="/review"
              >
                Review
              </NavLink>
            </div>
          </div>
        ) : null}
      </div>

      <div className={styles.metaRow}>
        <div className={styles.summary}>
          <span>{filteredFestivals.length} shown</span>
          <span>{mappedCount} mapped</span>
          <span>{stateCount} states</span>
        </div>
        <span
          className={
            metadata?.dataState === "stale"
              ? `${styles.feedState} ${styles.feedStateWarning}`
              : `${styles.feedState} ${styles.feedStateLive}`
          }
        >
          {metadata?.dataState === "stale" ? "Stale" : "Live"}
        </span>
      </div>

      {metadata?.lastModified ? (
        <p className={styles.metaText}>Updated {metadata.lastModified}</p>
      ) : null}

      <div className={styles.searchBlock}>
        <Input
          aria-label="Search festivals"
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Search"
          type="search"
          value={filters.search}
        />
      </div>

      <div className={styles.listSection}>
        <FestivalList
          festivals={filteredFestivals}
          groupedByStatus
          isLoading={isLoading}
          onSelectFestival={onOpenFestival}
          selectedFestivalId={selectedFestivalId}
          surface="plain"
        />
      </div>
    </RailSurface>
  );
}
