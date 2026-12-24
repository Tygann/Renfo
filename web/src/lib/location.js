// @ts-check

const LOCATION_ACCESS_HINT_STORAGE_KEY = "renfo.locationAccess";
const LOCATION_SESSION_GRANTED_KEY = "renfo.locationSessionGranted";
const USER_LOCATION_CACHE_MS = 60 * 1000;
const USER_LOCATION_PROVIDER_MAX_AGE_MS = 10 * 60 * 1000;
const USER_LOCATION_PROVIDER_TIMEOUT_MS = 12 * 1000;

let cachedUserLocation = null;
let userLocationFetchPromise = null;
let sharedUserLocationWatchId = null;
let sharedUserLocationWatchStarting = false;
let sharedUserLocationWatchOnUpdate = null;
let sharedUserLocationWatchOnPermissionDenied = null;

function readStoredLocationAccessHint() {
  try {
    return window.localStorage?.getItem(LOCATION_ACCESS_HINT_STORAGE_KEY) ?? null;
  } catch (_) {
    return null;
  }
}

function writeStoredLocationAccessHint(value) {
  try {
    window.localStorage?.setItem(LOCATION_ACCESS_HINT_STORAGE_KEY, String(value));
  } catch (_) {}
}

function toRadians(degrees) {
  return (degrees * Math.PI) / 180;
}

function calculateDistanceMiles(fromLat, fromLng, toLat, toLng) {
  const earthRadiusMiles = 3958.7613;
  const deltaLat = toRadians(toLat - fromLat);
  const deltaLng = toRadians(toLng - fromLng);
  const fromLatRadians = toRadians(fromLat);
  const toLatRadians = toRadians(toLat);
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(fromLatRadians) * Math.cos(toLatRadians) * Math.sin(deltaLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadiusMiles * c;
}

function formatDistanceMiles(distanceMiles) {
  if (!Number.isFinite(distanceMiles) || distanceMiles < 0) return "";
  if (distanceMiles < 0.1) return "<0.1 mi";
  if (distanceMiles < 10) return `${distanceMiles.toFixed(1)} mi`;
  return `${Math.round(distanceMiles)} mi`;
}

async function getGeolocationPermissionState() {
  if (typeof navigator?.permissions?.query !== "function") return "";
  try {
    const permissionStatus = await navigator.permissions.query({ name: "geolocation" });
    return String(permissionStatus?.state ?? "")
      .trim()
      .toLowerCase();
  } catch (_) {
    return "";
  }
}

function getStoredLocationAccessHint() {
  const value = String(readStoredLocationAccessHint() ?? "")
    .trim()
    .toLowerCase();
  return value === "granted" || value === "denied" ? value : "";
}

function setStoredLocationAccessHint(value) {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  if (normalized !== "granted" && normalized !== "denied") return;
  writeStoredLocationAccessHint(normalized);
}

function getSessionLocationGrant() {
  try {
    return window.sessionStorage?.getItem(LOCATION_SESSION_GRANTED_KEY) === "true";
  } catch (_) {
    return false;
  }
}

function setSessionLocationGrant(granted) {
  try {
    if (granted) {
      window.sessionStorage?.setItem(LOCATION_SESSION_GRANTED_KEY, "true");
      return;
    }
    window.sessionStorage?.removeItem(LOCATION_SESSION_GRANTED_KEY);
  } catch (_) {}
}

function resolveEffectiveGeolocationPermission(permissionState = "") {
  const normalizedPermission = String(permissionState ?? "")
    .trim()
    .toLowerCase();
  if (
    normalizedPermission === "granted" ||
    normalizedPermission === "prompt" ||
    normalizedPermission === "denied"
  ) {
    return normalizedPermission;
  }

  if (getSessionLocationGrant()) {
    return "granted";
  }

  const storedHint = getStoredLocationAccessHint();
  if (storedHint === "denied") {
    return "denied";
  }

  return "unknown";
}

function cacheUserLocation(latitude, longitude) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return false;
  }

  cachedUserLocation = {
    latitude,
    longitude,
    timestamp: Date.now(),
  };
  return true;
}

function getCachedUserLocation() {
  if (!cachedUserLocation) return null;
  if (Date.now() - cachedUserLocation.timestamp > USER_LOCATION_CACHE_MS) {
    cachedUserLocation = null;
    return null;
  }
  return cachedUserLocation;
}

function stopSharedUserLocationWatch() {
  if (sharedUserLocationWatchId == null) return;
  try {
    navigator.geolocation?.clearWatch?.(sharedUserLocationWatchId);
  } catch (_) {}
  sharedUserLocationWatchId = null;
}

function isSharedUserLocationWatchActive() {
  return sharedUserLocationWatchId != null;
}

async function startSharedUserLocationWatch(options = {}) {
  const {
    allowPrompt = false,
    onLocationUpdate = null,
    onPermissionDenied = null,
  } = options;
  if (typeof onLocationUpdate === "function") {
    sharedUserLocationWatchOnUpdate = onLocationUpdate;
  }
  if (typeof onPermissionDenied === "function") {
    sharedUserLocationWatchOnPermissionDenied = onPermissionDenied;
  }

  if (typeof navigator?.geolocation?.watchPosition !== "function") return false;
  if (sharedUserLocationWatchId != null) return true;
  if (sharedUserLocationWatchStarting) return false;

  const permissionState = await getGeolocationPermissionState();
  const hasConfirmedAccess = permissionState === "granted" || getSessionLocationGrant();
  if (!allowPrompt && !hasConfirmedAccess) return false;

  sharedUserLocationWatchStarting = true;
  try {
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const latitude = Number(position?.coords?.latitude);
        const longitude = Number(position?.coords?.longitude);
        if (!cacheUserLocation(latitude, longitude)) return;
        setStoredLocationAccessHint("granted");
        setSessionLocationGrant(true);
        sharedUserLocationWatchOnUpdate?.();
      },
      (error) => {
        if (Number(error?.code) === 1) {
          setStoredLocationAccessHint("denied");
          setSessionLocationGrant(false);
          stopSharedUserLocationWatch();
          sharedUserLocationWatchOnPermissionDenied?.();
        }
      },
      {
        enableHighAccuracy: false,
        maximumAge: USER_LOCATION_PROVIDER_MAX_AGE_MS,
        timeout: USER_LOCATION_PROVIDER_TIMEOUT_MS,
      },
    );

    if (watchId == null) return false;
    sharedUserLocationWatchId = watchId;
    return true;
  } catch (_) {
    return false;
  } finally {
    sharedUserLocationWatchStarting = false;
  }
}

async function getCurrentUserLocation(options = {}) {
  const { allowPrompt = false } = options;
  if (typeof navigator?.geolocation?.getCurrentPosition !== "function") return null;

  const cachedLocation = getCachedUserLocation();
  if (cachedLocation) return cachedLocation;

  if (!allowPrompt && sharedUserLocationWatchId != null) {
    return null;
  }

  if (userLocationFetchPromise) {
    return userLocationFetchPromise;
  }

  userLocationFetchPromise = (async () => {
    const permissionState = await getGeolocationPermissionState();
    if (permissionState === "denied") {
      setStoredLocationAccessHint("denied");
      setSessionLocationGrant(false);
      return null;
    }
    if (permissionState === "granted") {
      setStoredLocationAccessHint("granted");
      setSessionLocationGrant(true);
    }

    const sessionGranted = getSessionLocationGrant();
    if (!allowPrompt) {
      const hasConfirmedAccess = permissionState === "granted" || sessionGranted;
      if (!hasConfirmedAccess) return null;
    }

    const { position, error } = await new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (nextPosition) => resolve({ position: nextPosition, error: null }),
        (nextError) => resolve({ position: null, error: nextError }),
        {
          enableHighAccuracy: false,
          maximumAge: USER_LOCATION_PROVIDER_MAX_AGE_MS,
          timeout: USER_LOCATION_PROVIDER_TIMEOUT_MS,
        },
      );
    });

    if (Number(error?.code) === 1) {
      setStoredLocationAccessHint("denied");
      setSessionLocationGrant(false);
      stopSharedUserLocationWatch();
      return null;
    }

    const latitude = Number(position?.coords?.latitude);
    const longitude = Number(position?.coords?.longitude);
    if (!cacheUserLocation(latitude, longitude)) {
      return null;
    }

    setStoredLocationAccessHint("granted");
    setSessionLocationGrant(true);
    return cachedUserLocation;
  })().finally(() => {
    userLocationFetchPromise = null;
  });

  const resolvedLocation = await userLocationFetchPromise;
  return resolvedLocation;
}

// A check-in is evidence of presence, not map positioning. Do not reuse the
// map's recent/cached location, which may predate revoked access or travel.
async function getCheckInLocation() {
  const permissionState = await getGeolocationPermissionState();
  const denied = () => {
    setStoredLocationAccessHint("denied");
    setSessionLocationGrant(false);
    cachedUserLocation = null;
    stopSharedUserLocationWatch();
    return new Error("Allow location access for Renfo and try again.");
  };
  if (permissionState === "denied") throw denied();
  if (typeof navigator?.geolocation?.getCurrentPosition !== "function") {
    throw new Error(
      "Location Services are unavailable. Use a location-enabled browser and try again.",
    );
  }
  const position = await new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      resolve,
      (error) => {
        if (Number(error?.code) === 1) reject(denied());
        else if (Number(error?.code) === 3) {
          reject(
            new Error(
              "Location took too long. Try again outdoors with Location Services enabled.",
            ),
          );
        } else {
          reject(
            new Error("Location is unavailable. Check Location Services and try again."),
          );
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: USER_LOCATION_PROVIDER_TIMEOUT_MS,
      },
    );
  });
  const { latitude, longitude, accuracy } = position?.coords ?? {};
  if (
    !Number.isFinite(latitude) ||
    Math.abs(latitude) > 90 ||
    !Number.isFinite(longitude) ||
    Math.abs(longitude) > 180 ||
    !Number.isFinite(accuracy) ||
    accuracy < 0 ||
    !Number.isFinite(position?.timestamp) ||
    Math.abs(Date.now() - position.timestamp) >= 30000
  ) {
    throw new Error("A fresh location is unavailable. Try again.");
  }
  setStoredLocationAccessHint("granted");
  setSessionLocationGrant(true);
  return { latitude, longitude, accuracy };
}

export {
  calculateDistanceMiles,
  formatDistanceMiles,
  getGeolocationPermissionState,
  getSessionLocationGrant,
  resolveEffectiveGeolocationPermission,
  isSharedUserLocationWatchActive,
  startSharedUserLocationWatch,
  stopSharedUserLocationWatch,
  getCurrentUserLocation,
  getCheckInLocation,
};
