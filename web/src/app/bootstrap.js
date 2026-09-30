import { createAppToastController } from "../features/submission-ui.js";
import { renderSubmissionFieldSections } from "../features/submission-form-renderer.js";
import { initializeStateSelects } from "../features/state-select.js";
import {
  CREATE_SUBMISSION_PLACEMENTS,
  SUBMISSION_MODES,
} from "../features/festival-submission-schema.js";

function setCurrentYear() {
  const currentYear = new Date().getFullYear();
  document.querySelectorAll(".siteYear").forEach(($el) => {
    $el.textContent = currentYear;
  });
}

function renderSubmissionFormSections() {
  renderSubmissionFieldSections({
    container: document.getElementById("detailEditFieldSections"),
    mode: SUBMISSION_MODES.edit,
  });
  renderSubmissionFieldSections({
    container: document.getElementById("newFestivalPrimaryFieldSections"),
    mode: SUBMISSION_MODES.create,
    createPlacement: CREATE_SUBMISSION_PLACEMENTS.basic,
  });
  renderSubmissionFieldSections({
    container: document.getElementById("newFestivalAdvancedFieldSections"),
    mode: SUBMISSION_MODES.create,
    createPlacement: CREATE_SUBMISSION_PLACEMENTS.advanced,
  });
  initializeStateSelects(document);
}

function createStatusElement(id) {
  const element = document.createElement("p");
  element.id = id;
  element.hidden = true;
  element.setAttribute("aria-live", "polite");
  document.body.appendChild(element);
  return element;
}

export function bootstrapAppShell() {
  setCurrentYear();
  renderSubmissionFormSections();

  const $feedStatusNotice = createStatusElement("appFeedNotice");
  const $appToast = createStatusElement("appToast");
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

export function shouldBypassServiceWorkerForHost(hostname = window.location.hostname) {
  const normalizedHostname = String(hostname ?? "")
    .trim()
    .toLowerCase();

  return (
    normalizedHostname === "dev.renfo.app" ||
    normalizedHostname === "127.0.0.1" ||
    normalizedHostname === "localhost" ||
    normalizedHostname === "[::1]" ||
    normalizedHostname.endsWith(".localhost")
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

export async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;

  if (shouldBypassServiceWorkerForHost()) {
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
