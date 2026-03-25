import { Card } from "@/components/ui/Card";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { RoutePlaceholder } from "@/components/layout/RoutePlaceholder";
import styles from "@/components/layout/RoutePlaceholder.module.css";

// TODO: This route will own the authenticated submissions workspace once the
// v2 frontend starts consuming festival edit/create submission endpoints.
export function SubmissionsRoute() {
  return (
    <RoutePlaceholder
      description="This area is intentionally reserved for create/edit submission workflows and a user-facing submission history. The API boundary stays in `/api`; this route is only the future client workspace."
      eyebrow="Scaffolded Area"
      highlights={[
        {
          label: "Intake",
          note: "Submission entry stays client-side while validation rules continue to live in the backend.",
          value: "Create + edit",
        },
        {
          label: "History",
          note: "Users will need a stable trail for drafts, approvals, and rejected changes.",
          value: "Personal queue",
        },
        {
          label: "Reuse",
          note: "Shared form primitives are ready to host the eventual festival submission workflow.",
          value: "Form-ready",
        },
      ]}
      preview={
        <div className={styles.previewGrid}>
          <Card className={styles.previewCard} variant="material">
            <div className={styles.cardIntro}>
              <h3 className={styles.cardTitle}>Submission intake preview</h3>
              <p className={styles.cardText}>
                This surface shows the future shape of the workspace without wiring
                mutations or route nesting yet.
              </p>
            </div>

            <label className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>Submission type</span>
              <Select defaultValue="edit" disabled>
                <option value="edit">Edit existing festival</option>
              </Select>
            </label>

            <label className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>Assigned region</span>
              <Select defaultValue="midwest" disabled>
                <option value="midwest">Midwest browse set</option>
              </Select>
            </label>

            <label className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>Editor notes</span>
              <Textarea
                readOnly
                value="Draft changes, attachment requirements, and revision notes can slot into this shared form surface once submission endpoints are connected."
              />
            </label>
          </Card>

          <Card className={styles.previewCard} variant="material">
            <div className={styles.cardIntro}>
              <h3 className={styles.cardTitle}>Pipeline snapshot</h3>
              <p className={styles.cardText}>
                A lighter card stack keeps the route informative even before the full
                submission workflow exists.
              </p>
            </div>

            <div className={styles.miniGrid}>
              <div className={styles.miniCard}>
                <span className={styles.miniLabel}>Drafts</span>
                <span className={styles.miniValue}>12</span>
              </div>
              <div className={styles.miniCard}>
                <span className={styles.miniLabel}>Awaiting review</span>
                <span className={styles.miniValue}>07</span>
              </div>
              <div className={styles.miniCard}>
                <span className={styles.miniLabel}>Returned</span>
                <span className={styles.miniValue}>03</span>
              </div>
            </div>

            <p className={styles.helperText}>
              Final routing should keep user history here while reviewer-only controls
              stay inside the dedicated review route.
            </p>
          </Card>
        </div>
      }
      previewDescription="The placeholder now previews both intake and queue surfaces using the shared UI primitives."
      previewTitle="Submission workspace preview"
      title="Submissions Workspace"
      todos={[
        "Add query and mutation clients for festival edit and create submissions.",
        "Create list and detail routes for a user's pending, approved, and rejected submissions.",
        "Reuse the shared festival form primitives instead of rebuilding form field markup per page.",
      ]}
    />
  );
}
