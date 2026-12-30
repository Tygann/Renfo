import { createAppToastController } from "../features/submission-ui.js";
import { initializeStateSelects } from "../features/state-select.js";

function setCurrentYear() {
  const currentYear = new Date().getFullYear();
  document.querySelectorAll(".siteYear").forEach(($el) => {
    $el.textContent = currentYear;
  });
}

function getStatusElement(id) {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing React shell status element: ${id}`);
  return element;
}

export function bootstrapAppShell() {
  setCurrentYear();
  initializeStateSelects(document);

  const $feedStatusNotice = getStatusElement("appFeedNotice");
  const $appToast = getStatusElement("appToast");
  const { hide, show } = createAppToastController($appToast);

  return {
    $feedStatusNotice,
    hideAppToast: hide,
    showAppToast: show,
  };
}

function isMapLibraryLoaded() {
  if (typeof window.mapkit?.Map === "function") return true;
  const libs = window.mapkit?.loadedLibraries;
  if (!libs) return false;
  if (Array.isArray(libs)) return libs.includes("map") || libs.includes("full-map");
  if (typeof libs.has === "function") {
    return libs.has("map") || libs.has("full-map");
  }
  return Boolean(libs.map || libs["map"] || libs["full-map"]);
}

// The old local tunnel and new hosted preview share a hostname. A compiled
// production build must retain normal service-worker and real-data behavior.
export function isLocalDevelopmentHost(hostname, developmentBuild = import.meta.env.DEV) {
  const normalizedHostname = String(hostname ?? "")
    .trim()
    .toLowerCase();
  return (
    (normalizedHostname === "dev.renfo.app" && developmentBuild) ||
    normalizedHostname === "127.0.0.1" ||
    normalizedHostname === "localhost" ||
    normalizedHostname === "[::1]" ||
    normalizedHostname === "::1" ||
    normalizedHostname.endsWith(".localhost")
  );
}

export function shouldBypassServiceWorkerForHost(
  hostname = window.location.hostname,
  developmentBuild = import.meta.env.DEV,
) {
  return isLocalDevelopmentHost(hostname, developmentBuild);
}

export function allowLocalBadgePreview(
  hostname,
  explicitValue,
  disabled = false,
  developmentBuild = import.meta.env.DEV,
) {
  if (disabled || !isLocalDevelopmentHost(hostname, developmentBuild)) return false;
  return (
    String(explicitValue ?? "")
      .trim()
      .toLowerCase() !== "false"
  );
}

async function clearPreviewCaches() {
  if (typeof caches === "undefined") return;

  const cacheNames = await caches.keys();
  await Promise.allSettled(
    cacheNames
      .filter((cacheName) => String(cacheName).startsWith("renfo-"))
      .map((cacheName) => caches.delete(cacheName)),
  );
}

async function disableServiceWorkerForPreview() {
  const registrations = await navigator.serviceWorker.getRegistrations();
  const hadController = Boolean(navigator.serviceWorker.controller);

  await Promise.allSettled(
    registrations.map((registration) => registration.unregister()),
  );
  await clearPreviewCaches();

  if (!hadController) return;

  try {
    const reloadKey = "renfoPreviewServiceWorkerBypassReloaded";
    if (window.sessionStorage?.getItem(reloadKey) === "1") {
      window.sessionStorage.removeItem(reloadKey);
      return;
    }
    window.sessionStorage?.setItem(reloadKey, "1");
  } catch (_) {}

  window.location.reload();
}

export async function registerServiceWorker(developmentBuild = import.meta.env.DEV) {
  if (!("serviceWorker" in navigator)) return;

  if (shouldBypassServiceWorkerForHost(window.location.hostname, developmentBuild)) {
    try {
      await disableServiceWorkerForPreview();
    } catch (error) {
      console.error("Failed to disable the service worker for local preview.", error);
    }
    return;
  }

  try {
    await navigator.serviceWorker.register("/service-worker.js", {
      scope: "/",
      updateViaCache: "none",
    });
  } catch (error) {
    console.error("Failed to register service worker.", error);
  }
}

export async function waitForMapKit() {
  if (!window.__mapKitReady) {
    await new Promise((resolve, reject) => {
      const previousInit = window.initMapKit;
      const timeoutId = window.setTimeout(() => {
        window.initMapKit = previousInit;
        reject(new Error("MapKit script did not finish loading."));
      }, 8000);
      window.initMapKit = () => {
        window.clearTimeout(timeoutId);
        try {
          previousInit?.();
        } catch (_) {}
        resolve();
      };
    });
  }

  if (isMapLibraryLoaded()) return;

  await new Promise((resolve, reject) => {
    const timeoutMs = 8000;
    const startMs = Date.now();
    const timer = setInterval(() => {
      if (isMapLibraryLoaded()) {
        clearInterval(timer);
        resolve();
        return;
      }

      if (Date.now() - startMs >= timeoutMs) {
        clearInterval(timer);
        reject(new Error("MapKit map library did not load."));
      }
    }, 50);
  });
}

export function getMapFeatureVisibility(visibilityName) {
  return window.mapkit?.FeatureVisibility?.[visibilityName];
}
