import { renderCatalog } from "../ui/catalog/Catalog";

export async function loadFestivalFeedWithRetry<T>(
  container: HTMLElement,
  load: () => Promise<T>,
): Promise<T> {
  for (;;) {
    try {
      return await load();
    } catch {
      await new Promise<void>((resolve) => {
        renderCatalog(container, {
          kind: "failure",
          message:
            navigator.onLine === false
              ? "Offline and no saved festival data is available yet. Connect to the internet and retry."
              : "Could not load festivals. Please try again.",
          retry: () => {
            renderCatalog(container, { kind: "loading" });
            resolve();
          },
        });
      });
    }
  }
}

export function renderStartupError(container: HTMLElement) {
  renderCatalog(container, {
    kind: "failure",
    message: "Renfo could not finish loading. Please try again.",
    retry: () => window.location.reload(),
  });
}
