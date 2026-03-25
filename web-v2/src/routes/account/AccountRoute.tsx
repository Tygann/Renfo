import { RoutePlaceholder } from "@/components/layout/RoutePlaceholder";

// TODO: Replace this placeholder with the authenticated account/settings area
// once Supabase session wiring and profile reads move into `features/auth`.
export function AccountRoute() {
  return (
    <RoutePlaceholder
      description="This route area is reserved for authenticated account management and user-level preferences. The app shell, route boundary, and feature folder already exist so this can be implemented without reshaping the project."
      eyebrow="Scaffolded Area"
      title="Account and Settings"
      todos={[
        "Hydrate the active session through `features/auth/api/sessionClient.ts`.",
        "Add profile, notification, and saved-browse settings screens.",
        "Define a durable account layout that can host both web-only settings and shared product settings.",
      ]}
    />
  );
}
