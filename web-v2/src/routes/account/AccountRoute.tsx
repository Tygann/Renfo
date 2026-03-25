import { Card } from "@/components/ui/Card";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { RoutePlaceholder } from "@/components/layout/RoutePlaceholder";
import styles from "@/components/layout/RoutePlaceholder.module.css";

// TODO: Replace this placeholder with the authenticated account/settings area
// once Supabase session wiring and profile reads move into `features/auth`.
export function AccountRoute() {
  return (
    <RoutePlaceholder
      description="This route area is reserved for authenticated account management and user-level preferences. The app shell, route boundary, and feature folder already exist so this can be implemented without reshaping the project."
      eyebrow="Scaffolded Area"
      highlights={[
        {
          label: "Profile scope",
          note: "Web-only account controls live here once auth state is hydrated.",
          value: "User settings",
        },
        {
          label: "Shared defaults",
          note: "Saved regions, browse behavior, and notification cadence stay centralized.",
          value: "Persisted prefs",
        },
        {
          label: "Delivery",
          note: "The route is ready for authenticated UI without crossing feature boundaries.",
          value: "Shell-ready",
        },
      ]}
      preview={
        <div className={styles.previewGrid}>
          <Card className={styles.previewCard} variant="material">
            <div className={styles.cardIntro}>
              <h3 className={styles.cardTitle}>Profile defaults</h3>
              <p className={styles.cardText}>
                Read-only preview of the settings surface that will plug into the
                authenticated session slice.
              </p>
            </div>

            <label className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>Home state</span>
              <Select defaultValue="tx" disabled>
                <option value="tx">Texas</option>
              </Select>
            </label>

            <label className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>Digest cadence</span>
              <Select defaultValue="weekly" disabled>
                <option value="weekly">Weekly summary</option>
              </Select>
            </label>

            <label className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>Profile note</span>
              <Textarea
                readOnly
                value="Saved browse preferences, notification settings, and profile details will be surfaced here after session hydration is wired."
              />
            </label>
          </Card>

          <Card className={styles.previewCard} variant="material">
            <div className={styles.cardIntro}>
              <h3 className={styles.cardTitle}>Saved workspace</h3>
              <p className={styles.cardText}>
                Lightweight cards keep account-related shortcuts visible without
                overloading the route.
              </p>
            </div>

            <div className={styles.miniGrid}>
              <div className={styles.miniCard}>
                <span className={styles.miniLabel}>Saved views</span>
                <span className={styles.miniValue}>04</span>
              </div>
              <div className={styles.miniCard}>
                <span className={styles.miniLabel}>Alerts</span>
                <span className={styles.miniValue}>Weekly</span>
              </div>
              <div className={styles.miniCard}>
                <span className={styles.miniLabel}>Access</span>
                <span className={styles.miniValue}>Member</span>
              </div>
            </div>

            <p className={styles.helperText}>
              The final implementation should keep account-specific settings here and
              leave festival data rules in the backend.
            </p>
          </Card>
        </div>
      }
      previewDescription="The placeholder now uses the shared surface, form, and spacing primitives instead of a single empty panel."
      previewTitle="Account shell preview"
      title="Account and Settings"
      todos={[
        "Hydrate the active session through `features/auth/api/sessionClient.ts`.",
        "Add profile, notification, and saved-browse settings screens.",
        "Define a durable account layout that can host both web-only settings and shared product settings.",
      ]}
    />
  );
}
