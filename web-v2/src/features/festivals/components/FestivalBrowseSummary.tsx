import { Badge } from "@/components/ui/Badge";
import { Panel } from "@/components/ui/Panel";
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
      <div className={styles.heroCopy}>
        <span className={styles.eyebrow}>Festival Browse</span>
        <h1 className={styles.title}>Browse the circuit, not a spreadsheet.</h1>
        <p className={styles.description}>
          `web-v2` consumes the current `GET /api/festivals` contract through a typed
          React data boundary, then layers route-aware browsing, filters, and detail state
          on top.
        </p>
      </div>
      <Panel className={styles.metrics}>
        <div className={styles.metricGrid}>
          <div>
            <span className={styles.metricLabel}>Visible now</span>
            <strong className={styles.metricValue}>{visibleCount}</strong>
          </div>
          <div>
            <span className={styles.metricLabel}>Mapped</span>
            <strong className={styles.metricValue}>{plottedCount}</strong>
          </div>
          <div>
            <span className={styles.metricLabel}>States</span>
            <strong className={styles.metricValue}>{stateCount}</strong>
          </div>
          <div>
            <span className={styles.metricLabel}>In feed</span>
            <strong className={styles.metricValue}>{totalCount}</strong>
          </div>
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
