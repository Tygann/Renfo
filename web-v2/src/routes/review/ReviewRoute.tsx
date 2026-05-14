import { RoutePlaceholder } from "@/components/layout/RoutePlaceholder";
import styles from "@/components/layout/RoutePlaceholder.module.css";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";

// TODO: Replace this placeholder with reviewer/admin moderation flows once the
// new frontend is ready to consume `/api/admin/*` endpoints.
export function ReviewRoute() {
  return (
    <RoutePlaceholder
      description="This route boundary is reserved for editor and admin review tooling. It stays separate from the public festival browsing slice so moderation complexity does not bleed into browse components."
      eyebrow="Scaffolded Area"
      highlights={[
        {
          label: "Access control",
          note: "Reviewer tooling should remain role-aware and isolated from public browse routes.",
          value: "Protected route",
        },
        {
          label: "Moderation",
          note: "Typed clients and queue actions belong here, not inside feature cards or feed views.",
          value: "Admin queue",
        },
        {
          label: "Decisions",
          note: "Approval, rejection, and request-for-info actions should share one consistent shell.",
          value: "Action-ready",
        },
      ]}
      preview={
        <div className={styles.previewGrid}>
          <Card className={styles.previewCard} variant="material">
            <div className={styles.cardIntro}>
              <h3 className={styles.cardTitle}>Queue filters</h3>
              <p className={styles.cardText}>
                Review-specific controls can sit on lightweight cards without inheriting
                public browse complexity.
              </p>
            </div>

            <label className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>Queue state</span>
              <Select defaultValue="triage" disabled>
                <option value="triage">Needs triage</option>
              </Select>
            </label>

            <label className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>Sort order</span>
              <Select defaultValue="newest" disabled>
                <option value="newest">Newest first</option>
              </Select>
            </label>

            <div className={styles.miniGrid}>
              <div className={styles.miniCard}>
                <span className={styles.miniLabel}>Pending</span>
                <span className={styles.miniValue}>18</span>
              </div>
              <div className={styles.miniCard}>
                <span className={styles.miniLabel}>Flagged</span>
                <span className={styles.miniValue}>05</span>
              </div>
              <div className={styles.miniCard}>
                <span className={styles.miniLabel}>Resolved</span>
                <span className={styles.miniValue}>42</span>
              </div>
            </div>
          </Card>

          <Card className={styles.previewCard} variant="material">
            <div className={styles.cardIntro}>
              <h3 className={styles.cardTitle}>Decision surface</h3>
              <p className={styles.cardText}>
                Reviewer notes and action buttons already fit the shared design system
                without introducing new layout primitives.
              </p>
            </div>

            <label className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>Decision note</span>
              <Textarea
                readOnly
                value="A concise moderation note belongs here before approval, rejection, or follow-up requests are submitted through typed admin clients."
              />
            </label>

            <div className={styles.actionRow}>
              <Button disabled variant="primary">
                Approve
              </Button>
              <Button disabled variant="secondary">
                Request info
              </Button>
              <Button disabled variant="subtle">
                Reject
              </Button>
            </div>
          </Card>
        </div>
      }
      previewDescription="The placeholder now hints at the queue-and-decision model without introducing moderation logic early."
      previewTitle="Review workspace preview"
      title="Review and Admin"
      todos={[
        "Add role-aware route protection on top of `features/auth` session state.",
        "Implement queue views for edit and create submissions with decision actions.",
        "Keep reviewer workflows behind typed API clients instead of embedding fetch calls in route components.",
      ]}
    />
  );
}
