import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Panel } from "@/components/ui/Panel";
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
  isRouteMissing,
  isOutsideFilters,
  onClose,
  onResetFilters,
}: FestivalDetailPanelProps) {
  if (isRouteMissing) {
    return (
      <EmptyState
        action={
          <Button onClick={onClose} variant="primary">
            Return to browse
          </Button>
        }
        description="The route resolved before the festival feed loaded, or the current feed does not include a matching slug/id."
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
    <Panel className={styles.panel}>
      <div className={styles.hero}>
        <div className={styles.heroContent}>
          <div className={styles.topRow}>
            <Badge tone={getFestivalStatusTone(festival.status)}>
              {festival.statusLabel}
            </Badge>
            <button className={styles.closeButton} onClick={onClose} type="button">
              Close
            </button>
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
                className={styles.primaryLink}
                href={festival.website}
                rel="noreferrer"
                target="_blank"
              >
                Visit official site
              </a>
            ) : null}
            {directionsHref ? (
              <a
                className={styles.secondaryLink}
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
        <div className={styles.metaCard}>
          <span className={styles.metaLabel}>Dates</span>
          <strong>{formatFestivalDateRange(festival)}</strong>
        </div>
        <div className={styles.metaCard}>
          <span className={styles.metaLabel}>Hours</span>
          <strong>{formatFestivalTimeRange(festival)}</strong>
        </div>
        <div className={styles.metaCard}>
          <span className={styles.metaLabel}>Attendance</span>
          <strong>{attendance ?? "Not published"}</strong>
        </div>
        <div className={styles.metaCard}>
          <span className={styles.metaLabel}>Last updated</span>
          <strong>{lastUpdated ?? "Unknown"}</strong>
        </div>
      </div>

      <LinkGroup links={resourceLinks} title="Resources" />
      <LinkGroup links={socialLinks} title="Social" />
      <LinkGroup links={contactLinks} title="Contact" />
    </Panel>
  );
}
