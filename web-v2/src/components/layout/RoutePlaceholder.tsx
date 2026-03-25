import type { ReactNode } from "react";

import { Card } from "@/components/ui/Card";
import { Panel } from "@/components/ui/Panel";
import { SectionHeader } from "@/components/ui/SectionHeader";
import styles from "@/components/layout/RoutePlaceholder.module.css";

interface RoutePlaceholderHighlight {
  label: string;
  note: string;
  value: string;
}

interface RoutePlaceholderProps {
  eyebrow: string;
  title: string;
  description: string;
  highlights: RoutePlaceholderHighlight[];
  preview: ReactNode;
  previewDescription: string;
  previewTitle: string;
  todos: string[];
}

export function RoutePlaceholder({
  eyebrow,
  title,
  description,
  highlights,
  preview,
  previewDescription,
  previewTitle,
  todos,
}: RoutePlaceholderProps) {
  return (
    <main className={styles.page}>
      <section className={styles.layout}>
        <Panel className={styles.heroPanel} padding="lg">
          <SectionHeader
            description={description}
            eyebrow={eyebrow}
            size="hero"
            title={title}
            titleAs="h1"
          />

          <div className={styles.metricGrid}>
            {highlights.map((highlight) => (
              <Card className={styles.metricCard} key={highlight.label}>
                <span className={styles.metricLabel}>{highlight.label}</span>
                <strong className={styles.metricValue}>{highlight.value}</strong>
                <span className={styles.metricNote}>{highlight.note}</span>
              </Card>
            ))}
          </div>
        </Panel>

        <Panel className={styles.previewPanel} padding="lg">
          <SectionHeader description={previewDescription} title={previewTitle} />
          <div className={styles.previewContent}>{preview}</div>
        </Panel>

        <Panel className={styles.todoPanel} padding="lg">
          <SectionHeader
            description="These are the next responsibilities already reserved by the current route and feature boundaries."
            title="Next responsibilities"
          />
          <div className={styles.todoList}>
            {todos.map((todo, index) => (
              <Card className={styles.todoCard} key={todo}>
                <span className={styles.todoIndex}>0{index + 1}</span>
                <p className={styles.todoText}>{todo}</p>
              </Card>
            ))}
          </div>
        </Panel>
      </section>
    </main>
  );
}
