export interface AuthSessionSummary {
  userId: string;
  email: string;
  role: "user" | "editor" | "admin";
}

// TODO: Replace this placeholder with the real session/profile integration.
// The long-term home for authenticated user state is this feature, not route files.
export async function getAuthSession(): Promise<AuthSessionSummary | null> {
  return null;
}
