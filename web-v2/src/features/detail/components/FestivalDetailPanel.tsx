import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Panel } from "@/components/ui/Panel";
import { Skeleton, SkeletonText } from "@/components/ui/Skeleton";
import {
  buildFestivalDirectionsHref,
  formatFestivalAttendance,
  formatFestivalDateRange,
  formatFestivalLastUpdated,
  formatFestivalTimeRange,
  getFestivalContactLinks,
  getFestivalResourceLinks,
  getFestivalSocialLinks,
  getFestivalStatusTone,
} from "@/features/festivals/lib/festivalFormatting";
import type { Festival } from "@/features/festivals/types/festival";
import styles from "@/features/detail/components/FestivalDetailPanel.module.css";

interface FestivalDetailPanelProps {
  festival: Festival | null;
  isLoading: boolean;
  isRouteMissing: boolean;
  isOutsideFilters: boolean;
  onClose: () => void;
  onResetFilters: () => void;
}

function LinkGroup({
  title,
  links,
}: {
  title: string;
  links: { label: string; href: string }[];
}) {
  if (links.length === 0) {
    return null;
  }

  return (
    <section className={styles.linkSection}>
      <h3 className={styles.sectionTitle}>{title}</h3>
      <div className={styles.linkGrid}>
        {links.map((link) => (
          <a
            className={styles.linkCard}
            href={link.href}
            key={`${title}-${link.label}-${link.href}`}
            rel="noreferrer"
            target="_blank"
          >
            <span>{link.label}</span>
            <strong>Open</strong>
          </a>
        ))}
      </div>
    </section>
  );
}

export function FestivalDetailPanel({
  festival,
  isLoading,
  isRouteMissing,
  isOutsideFilters,
  onClose,
  onResetFilters,
}: FestivalDetailPanelProps) {
  if (isLoading) {
    return (
      <Panel
        className={`${styles.panel} ${styles.loadingPanel}`}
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
            <Card className={`${styles.metaCard} ${styles.loadingMetaCard}`} key={index}>
              <Skeleton height="0.8rem" width="3.5rem" />
              <Skeleton height="1rem" width="78%" />
            </Card>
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

  const directionsHref = buildFestivalDirectionsHref(festival);
  const resourceLinks = getFestivalResourceLinks(festival);
  const socialLinks = getFestivalSocialLinks(festival);
  const contactLinks = getFestivalContactLinks(festival);
  const lastUpdated = formatFestivalLastUpdated(festival.modified);
  const attendance = formatFestivalAttendance(festival.attendance);

  return (
    <Panel className={styles.panel} padding="lg" variant="elevated">
      <div className={styles.hero}>
        <div className={styles.heroContent}>
          <div className={styles.topRow}>
            <Badge tone={getFestivalStatusTone(festival.status)}>
              {festival.statusLabel}
            </Badge>
            <Button onClick={onClose} variant="subtle">
              Close
            </Button>
          </div>
          <h2 className={styles.title}>{festival.name}</h2>
          <p className={styles.subtitle}>
            {[festival.address, festival.city, festival.stateCode, festival.zip]
              .filter(Boolean)
              .join(", ")}
          </p>
          <p className={styles.description}>
            {festival.description ||
              "This festival is in the public feed, but it has not published a longer description yet."}
          </p>
          <div className={styles.actions}>
            {festival.website ? (
              <a
                className={`${styles.actionLink} ${styles.primaryAction}`}
                href={festival.website}
                rel="noreferrer"
                target="_blank"
              >
                Visit official site
              </a>
            ) : null}
            {directionsHref ? (
              <a
                className={`${styles.actionLink} ${styles.secondaryAction}`}
                href={directionsHref}
                rel="noreferrer"
                target="_blank"
              >
                Get directions
              </a>
            ) : null}
          </div>
        </div>
        {festival.logoUrl ? (
          <div className={styles.logoWrap}>
            <img
              alt={`${festival.name} logo`}
              className={styles.logo}
              src={festival.logoUrl}
            />
          </div>
        ) : null}
      </div>

      {isOutsideFilters ? (
        <div className={styles.notice}>
          <p>
            This festival is selected by route, but it falls outside the active filters.
          </p>
          <Button onClick={onResetFilters} variant="secondary">
            Reset filters
          </Button>
        </div>
      ) : null}

      <div className={styles.metaGrid}>
        <Card className={styles.metaCard}>
          <span className={styles.metaLabel}>Dates</span>
          <strong>{formatFestivalDateRange(festival)}</strong>
        </Card>
        <Card className={styles.metaCard}>
          <span className={styles.metaLabel}>Hours</span>
          <strong>{formatFestivalTimeRange(festival)}</strong>
        </Card>
        <Card className={styles.metaCard}>
          <span className={styles.metaLabel}>Attendance</span>
          <strong>{attendance ?? "Not published"}</strong>
        </Card>
        <Card className={styles.metaCard}>
          <span className={styles.metaLabel}>Last updated</span>
          <strong>{lastUpdated ?? "Unknown"}</strong>
        </Card>
      </div>

      <LinkGroup links={resourceLinks} title="Resources" />
      <LinkGroup links={socialLinks} title="Social" />
      <LinkGroup links={contactLinks} title="Contact" />
    </Panel>
  );
}
