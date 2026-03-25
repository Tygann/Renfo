import { Link, isRouteErrorResponse, useRouteError } from "react-router-dom";

import { Panel } from "@/components/ui/Panel";
import styles from "@/components/layout/RoutePlaceholder.module.css";

export function RouteErrorBoundary() {
  const error = useRouteError();

  const title = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : "Unexpected route error";
  const description =
    error instanceof Error
      ? error.message
      : "The route could not be rendered. Return to browse and try again.";

  return (
    <main className={styles.page}>
      <Panel className={styles.panel} variant="elevated">
        <span className={styles.eyebrow}>Route Error</span>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.description}>{description}</p>
        <Link className={styles.primaryLink} to="/">
          Back to browse
        </Link>
      </Panel>
    </main>
  );
}
