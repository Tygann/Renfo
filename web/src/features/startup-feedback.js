function renderFailure(container, message, retry) {
  const notice = document.createElement("p");
  notice.className = "reviewEmptyState";
  notice.setAttribute("role", "status");
  notice.textContent = message;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "panelRow fieldRow";
  button.textContent = "Retry";
  button.addEventListener("click", retry, { once: true });
  container.replaceChildren(notice, button);
}

export async function loadFestivalFeedWithRetry(container, load) {
  for (;;) {
    try {
      return await load();
    } catch {
      await new Promise((resolve) => {
        renderFailure(
          container,
          navigator.onLine === false
            ? "Offline and no saved festival data is available yet. Connect to the internet and retry."
            : "Could not load festivals. Please try again.",
          () => {
            container.replaceChildren();
            const loading = document.createElement("p");
            loading.setAttribute("role", "status");
            loading.textContent = "Loading festivals…";
            container.appendChild(loading);
            resolve();
          },
        );
      });
    }
  }
}

export function renderStartupError(container) {
  renderFailure(container, "Renfo could not finish loading. Please try again.", () =>
    window.location.reload(),
  );
}
