import { RoutePlaceholder } from "@/components/layout/RoutePlaceholder";

// TODO: Replace this placeholder with reviewer/admin moderation flows once the
// new frontend is ready to consume `/api/admin/*` endpoints.
export function ReviewRoute() {
  return (
    <RoutePlaceholder
      description="This route boundary is reserved for editor/admin review tooling. It stays separate from the public festival browsing slice so moderation complexity does not bleed into browse components."
      eyebrow="Scaffolded Area"
      title="Review and Admin"
      todos={[
        "Add role-aware route protection on top of `features/auth` session state.",
        "Implement queue views for edit and create submissions with decision actions.",
        "Keep reviewer workflows behind typed API clients instead of embedding fetch calls in route components.",
      ]}
    />
  );
}
