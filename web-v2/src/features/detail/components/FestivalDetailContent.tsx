import { Button } from "@/components/ui/Button";
import { ActionStrip, type ActionStripItem } from "@/components/surfaces/ActionStrip";
import { LinkRowList } from "@/components/surfaces/LinkRowList";
import { MetaGrid, type MetaGridItem } from "@/components/surfaces/MetaGrid";
import { SurfaceSection } from "@/components/surfaces/SurfaceSection";
import {
  buildFestivalDirectionsHref,
  formatFestivalAttendance,
  formatFestivalDateRange,
  formatFestivalLastUpdated,
  formatFestivalTimeRange,
  getFestivalContactLinks,
  getFestivalResourceLinks,
  getFestivalSocialLinks,
} from "@/features/festivals/lib/festivalFormatting";
import type { Festival } from "@/features/festivals/types/festival";
import styles from "@/features/detail/components/FestivalDetailContent.module.css";

interface FestivalDetailContentProps {
  festival: Festival;
  isOutsideFilters: boolean;
  onClose: () => void;
  onResetFilters: () => void;
}

export function FestivalDetailContent({
  festival,
  isOutsideFilters,
  onClose,
  onResetFilters,
}: FestivalDetailContentProps) {
  const directionsHref = buildFestivalDirectionsHref(festival);
  const resourceLinks = getFestivalResourceLinks(festival);
  const socialLinks = getFestivalSocialLinks(festival);
  const contactLinks = getFestivalContactLinks(festival);
  const attendance = formatFestivalAttendance(festival.attendance);
  const lastUpdated = formatFestivalLastUpdated(festival.modified);
  const locationLines = [
    festival.address,
    [festival.city, festival.stateCode, festival.zip].filter(Boolean).join(", "),
  ].filter(Boolean);

  const actionItems: ActionStripItem[] = [];

  if (festival.website) {
    actionItems.push({
      label: "Visit official site",
      href: festival.website,
      tone: "primary",
    });
  }

  if (directionsHref) {
    actionItems.push({
      label: "Get directions",
      href: directionsHref,
      tone: "secondary",
    });
  }

  const metaItems = [
    {
      label: "Status",
      value: festival.statusLabel,
    },
    {
      label: "Attendance",
      value: attendance ?? "Not published",
    },
    ...(festival.established
      ? [
          {
            label: "Established",
            value: String(festival.established),
          },
        ]
      : []),
  ] satisfies MetaGridItem[];

  const scheduleItems = [
    {
      label: "Dates",
      value: formatFestivalDateRange(festival),
    },
    {
      label: "Hours",
      value: formatFestivalTimeRange(festival),
    },
  ];

  return (
    <div className={styles.stack}>
      <div className={styles.topRow}>
        <Button className={styles.closeButton} onClick={onClose} variant="subtle">
          Close
        </Button>
      </div>

      <div className={styles.hero}>
        {festival.logoUrl ? (
          <div className={styles.logoWrap}>
            <img
              alt={`${festival.name} logo`}
              className={styles.logo}
              src={festival.logoUrl}
            />
          </div>
        ) : null}
        <div className={styles.heroCopy}>
          <h2 className={styles.title}>{festival.name}</h2>
          {locationLines.map((line) => (
            <p className={styles.locationLine} key={line}>
              {line}
            </p>
          ))}
        </div>
      </div>

      <ActionStrip actions={actionItems} />

      <MetaGrid className={styles.metaStrip} items={metaItems} />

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

      <SurfaceSection separated title="Schedule">
        <div className={styles.infoList}>
          {scheduleItems.map((item) => (
            <div className={styles.infoRow} key={item.label}>
              <span className={styles.infoLabel}>{item.label}</span>
              <strong className={styles.infoValue}>{item.value}</strong>
            </div>
          ))}
        </div>
      </SurfaceSection>

      {resourceLinks.length > 0 ? (
        <SurfaceSection separated title="Resources">
          <LinkRowList items={resourceLinks} />
        </SurfaceSection>
      ) : null}

      {socialLinks.length > 0 ? (
        <SurfaceSection separated title="Social">
          <LinkRowList items={socialLinks} />
        </SurfaceSection>
      ) : null}

      {contactLinks.length > 0 ? (
        <SurfaceSection separated title="Contact">
          <LinkRowList items={contactLinks} />
        </SurfaceSection>
      ) : null}

      <SurfaceSection separated title="About">
        <div className={styles.copyCard}>
          <p className={styles.aboutText}>
            {festival.description ||
              "This festival is in the public feed, but it has not published a longer description yet."}
          </p>
        </div>
      </SurfaceSection>

      {lastUpdated ? <p className={styles.footerMeta}>Last updated: {lastUpdated}</p> : null}
    </div>
  );
}
