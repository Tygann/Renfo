function normalizeBaseUrl(value: string | undefined, fallback: string) {
  const normalized = String(value ?? "").trim();
  if (!normalized) {
    return fallback;
  }

  return normalized.replace(/\/+$/, "");
}

export const appEnv = Object.freeze({
  appName: "Renfo v2",
  apiBaseUrl: normalizeBaseUrl(import.meta.env.VITE_API_BASE_URL, "/api"),
  assetsBaseUrl: normalizeBaseUrl(
    import.meta.env.VITE_ASSETS_BASE_URL,
    "https://assets.renfo.app",
  ),
});
