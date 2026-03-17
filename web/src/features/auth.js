// @ts-check

function normalizeRole(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

function isReviewerRole(role) {
  const normalized = normalizeRole(role);
  return normalized === "editor" || normalized === "admin";
}

function formatAuthError(error) {
  const raw = String(error?.message ?? "Authentication failed.").trim();
  if (/invalid login credentials/i.test(raw)) {
    return "Invalid email or password.";
  }
  if (/email not confirmed/i.test(raw)) {
    return "Check your email and confirm your account before signing in.";
  }
  if (/user already registered/i.test(raw)) {
    return "That email already has an account. Try signing in instead.";
  }
  return raw;
}

export { normalizeRole, isReviewerRole, formatAuthError };
