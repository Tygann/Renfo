import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { Panel } from "@/components/ui/Panel";
import { SectionHeader } from "@/components/ui/SectionHeader";
import type { FestivalFeedMetadata } from "@/features/festivals/types/festival";
import styles from "@/features/festivals/components/FestivalBrowseSummary.module.css";

interface FestivalBrowseSummaryProps {
  metadata: FestivalFeedMetadata | null;
  totalCount: number;
  visibleCount: number;
  plottedCount: number;
  stateCount: number;
}

export function FestivalBrowseSummary({
  metadata,
  totalCount,
  visibleCount,
  plottedCount,
  stateCount,
}: FestivalBrowseSummaryProps) {
  return (
    <section className={styles.summary}>
      <SectionHeader
        className={styles.hero}
        description="Browse festivals through a synced map, list, and detail panel without losing your place in the current route or filter state."
        eyebrow="Festival Browse"
        size="hero"
        title="Browse the circuit, not a spreadsheet."
        titleAs="h1"
      />

      <Panel className={styles.metrics} padding="lg" variant="material">
        <div className={styles.metricGrid}>
          <Card className={styles.metricCard}>
            <span className={styles.metricLabel}>Visible now</span>
            <strong className={styles.metricValue}>{visibleCount}</strong>
          </Card>
          <Card className={styles.metricCard}>
            <span className={styles.metricLabel}>Mapped</span>
            <strong className={styles.metricValue}>{plottedCount}</strong>
          </Card>
          <Card className={styles.metricCard}>
            <span className={styles.metricLabel}>States</span>
            <strong className={styles.metricValue}>{stateCount}</strong>
          </Card>
          <Card className={styles.metricCard}>
            <span className={styles.metricLabel}>In feed</span>
            <strong className={styles.metricValue}>{totalCount}</strong>
          </Card>
        </div>
        <div className={styles.metaRow}>
          <Badge tone={metadata?.dataState === "stale" ? "warning" : "success"}>
            {metadata?.dataState === "stale" ? "Stale snapshot" : "Live feed"}
          </Badge>
          {metadata?.dataSource ? (
            <span className={styles.metaText}>Source: {metadata.dataSource}</span>
          ) : null}
          {metadata?.lastModified ? (
            <span className={styles.metaText}>Updated: {metadata.lastModified}</span>
          ) : null}
        </div>
      </Panel>
    </section>
  );
}
