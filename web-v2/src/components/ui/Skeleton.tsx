import type { CSSProperties, HTMLAttributes } from "react";

import styles from "@/components/ui/Skeleton.module.css";

interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  height?: CSSProperties["height"];
  radius?: CSSProperties["borderRadius"];
  width?: CSSProperties["width"];
}

interface SkeletonTextProps extends HTMLAttributes<HTMLDivElement> {
  lastLineWidth?: CSSProperties["width"];
  lines?: number;
}

export function Skeleton({
  className,
  height,
  radius,
  style,
  width,
  ...props
}: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={[styles.skeleton, className].filter(Boolean).join(" ")}
      style={{ borderRadius: radius, height, width, ...style }}
      {...props}
    />
  );
}

export function SkeletonText({
  className,
  lastLineWidth = "72%",
  lines = 3,
  ...props
}: SkeletonTextProps) {
  return (
    <div className={[styles.text, className].filter(Boolean).join(" ")} {...props}>
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton
          className={styles.line}
          key={`${index + 1}`}
          width={index === lines - 1 ? lastLineWidth : "100%"}
        />
      ))}
    </div>
  );
}

export function SkeletonCard({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={[styles.card, className].filter(Boolean).join(" ")}
      {...props}
    >
      <div className={styles.cardHeader}>
        <div className={styles.cardCopy}>
          <Skeleton height="1rem" width="62%" />
          <Skeleton height="0.8rem" width="42%" />
        </div>
        <Skeleton height="1.75rem" radius="999px" width="4.75rem" />
      </div>
      <Skeleton height="0.85rem" width="84%" />
      <Skeleton height="0.85rem" width="58%" />
      <div className={styles.cardFooter}>
        <Skeleton height="1.75rem" radius="999px" width="7.25rem" />
        <Skeleton height="1.75rem" radius="999px" width="6rem" />
      </div>
    </div>
  );
}

export function SkeletonPanel({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={[styles.panel, className].filter(Boolean).join(" ")}
      {...props}
    >
      <Skeleton height="0.75rem" radius="999px" width="5rem" />
      <Skeleton height="1.1rem" width="9rem" />
      <SkeletonText lastLineWidth="64%" lines={3} />
    </div>
  );
}
