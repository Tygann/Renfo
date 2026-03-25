import { RoutePlaceholder } from "@/components/layout/RoutePlaceholder";

// TODO: This route will own the authenticated submissions workspace once the
// v2 frontend starts consuming festival edit/create submission endpoints.
export function SubmissionsRoute() {
  return (
    <RoutePlaceholder
      description="This area is intentionally reserved for create/edit submission workflows and a user-facing submission history. The API boundary stays in `/api`; this route is only the future client workspace."
      eyebrow="Scaffolded Area"
      title="Submissions Workspace"
      todos={[
        "Add query/mutation clients for festival edit and create submissions.",
        "Create list/detail routes for a user’s pending, approved, and rejected submissions.",
        "Reuse the shared festival form primitives instead of rebuilding form field markup per page.",
      ]}
    />
  );
}
