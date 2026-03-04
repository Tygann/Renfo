// @ts-check

// Main browser entrypoint: wires UI state, MapKit interactions, and detail rendering.
import {
  getFestivalAssetUrl,
  setImageWithFallback,
  normalize,
  getDerivedFestivalStatus,
  getDaysUntilFestivalStart,
  formatLastUpdated,
  getGroupKey,
  getListIndicatorData,
  sortFestivals,
  sortGroupKeys,
  formatDateRange,
  formatTimeRange,
  formatAttendance,
  getEstablishedYear,
  buildDirectionsHref,
  getSocialEntries,
  getResourceEntries,
} from "./lib/festival-utils.js";
import {
  ensureProfile,
  getCurrentProfile,
  getCurrentSession,
  isAuthConfigured,
  onAuthStateChange,
  signInWithPassword,
  signOut,
  signUpWithPassword,
  updateCurrentProfile,
} from "./lib/auth.js";
import { getWeatherForecast } from "./lib/weather.js";

/** @typedef {import("./types.js").Festival} Festival */

const currentYear = new Date().getFullYear();
document.querySelectorAll(".siteYear").forEach(($el) => {
  $el.textContent = currentYear;
});

// ---------- Helpers ----------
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

async function waitForMapKit() {
  // `__mapKitReady` is flipped by the script callback in index.html.
  // We preserve any existing callback and resolve when it runs.
  if (!window.__mapKitReady) {
    await new Promise((resolve) => {
      const previousInit = window.initMapKit;
      window.initMapKit = () => {
        try {
          previousInit?.();
        } catch (_) {}
        resolve();
      };
    });
  }

  if (isMapLibraryLoaded()) return;

  // Callback timing can be ahead of library availability, so poll briefly.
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

function getMapFeatureVisibility(visibilityName) {
  return window.mapkit?.FeatureVisibility?.[visibilityName];
}

function getMapPadding(top, right, bottom, left) {
  if (typeof window.mapkit?.Padding === "function") {
    return new window.mapkit.Padding(top, right, bottom, left);
  }
  return { top, right, bottom, left };
}

function normalizeApplePlaceId(value) {
  const normalized = String(value ?? "").trim();
  return normalized ? normalized : null;
}

function getFestivalsApiUrl() {
  return String(window.RENFO_CONFIG?.FESTIVALS_API_URL ?? "").trim();
}

async function fetchFestivalFeed(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Festival feed request failed with status ${response.status}.`);
  }
  return response.json();
}

/** @returns {Promise<Festival[]>} */
async function loadFestivals() {
  // Normalize raw festival JSON into view-ready objects used throughout the UI.
  const primaryUrl = getFestivalsApiUrl();
  if (!primaryUrl) {
    throw new Error("Missing FESTIVALS_API_URL in config.js.");
  }

  const data = await fetchFestivalFeed(primaryUrl);

  const now = new Date();

  return (data ?? [])
    .filter((f) => f.latitude != null && f.longitude != null)
    .map((f) => {
      const derivedStatus = getDerivedFestivalStatus(f, now);
      const daysUntilStart = getDaysUntilFestivalStart(f, now, derivedStatus);
      return {
        ...f,
        status: derivedStatus,
        daysUntilStart,
        lat: f.latitude,
        lng: f.longitude,
        subtitle:
          `${f.city ?? ""}${f.city && f.state ? ", " : ""}${f.state ?? ""}`.trim(),
        logoAssetUrl: getFestivalAssetUrl(f, "logo"),
        mapAssetUrl: getFestivalAssetUrl(f, "map"),
        campAssetUrl: getFestivalAssetUrl(f, "camp"),
        placeId: normalizeApplePlaceId(f.placeId ?? f.placeID),
      };
    });
}

// Persisted UI preferences for grouping/sorting and optional list indicators.
let showUpcomingDaysInList = false;
const SETTINGS_STORAGE_KEYS = {
  group: "renfo.group",
  sort: "renfo.sort",
  showUpcomingDaysInList: "renfo.showUpcomingDaysInList",
  theme: "renfo.theme",
};

function readStoredSetting(key) {
  try {
    return window.localStorage?.getItem(key) ?? null;
  } catch (_) {
    return null;
  }
}

function writeStoredSetting(key, value) {
  try {
    window.localStorage?.setItem(key, String(value));
  } catch (_) {}
}

function normalizeThemePreference(value) {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  return normalized === "light" || normalized === "dark" ? normalized : "system";
}

function getEffectiveTheme() {
  if (themePreference === "light" || themePreference === "dark") {
    return themePreference;
  }
  return systemThemeMedia?.matches ? "dark" : "light";
}

function applyThemePreference() {
  const effectiveTheme = getEffectiveTheme();
  const root = document.documentElement;
  root.dataset.theme = themePreference;
  root.dataset.effectiveTheme = effectiveTheme;
  root.style.colorScheme = effectiveTheme;

  if ($themeSelect && $themeSelect.value !== themePreference) {
    $themeSelect.value = themePreference;
  }

  if (activeMap) {
    try {
      const colorSchemes = window.mapkit?.Map?.ColorSchemes;
      if (colorSchemes) {
        activeMap.colorScheme =
          effectiveTheme === "dark" ? colorSchemes.Dark : colorSchemes.Light;
      }
    } catch (_) {}
  }
}

function setThemePreference(nextTheme) {
  themePreference = normalizeThemePreference(nextTheme);
  writeStoredSetting(SETTINGS_STORAGE_KEYS.theme, themePreference);
  applyThemePreference();
}

function getLucideIconMarkup(name) {
  return `<i data-lucide="${name}" aria-hidden="true"></i>`;
}

const WEATHER_ICON_COLORS = Object.freeze({
  sunCore: "#ffd66b",
  sunCoreStroke: "#ffc24a",
  sunRay: "#ffb739",
  moon: "#dce2ff",
  moonStroke: "#c1caf8",
  cloud: "#f8fbff",
  cloudShade: "#dce7f6",
  cloudStroke: "#cfdbed",
  rain: "#6ab9ff",
  lightning: "#ffd65a",
  lightningStroke: "#ffbf45",
  fog: "#ccd9eb",
  wind: "#d3dff2",
  snow: "#a8deff",
});

const WEATHER_ICON_PATHS = Object.freeze({
  cloudFull:
    "M7 18h8.9a3.9 3.9 0 0 0 .4-7.8 5.2 5.2 0 0 0-9.8.8A3.2 3.2 0 0 0 7 18Z",
  cloudCompact:
    "M7.2 18h8.5a3.7 3.7 0 0 0 .3-7.4 4.8 4.8 0 0 0-8.9.7A3.1 3.1 0 0 0 7.2 18Z",
  cloudLow:
    "M7.1 15.5h8.8a3.9 3.9 0 0 0 .4-7.8 5.2 5.2 0 0 0-9.8.8 3.2 3.2 0 0 0 .6 7Z",
});

function getWeatherCloudMarkup(pathData, strokeWidth = "1.35") {
  const c = WEATHER_ICON_COLORS;
  return `
      <path d="${pathData}" fill="${c.cloud}" stroke="${c.cloudStroke}" stroke-width="${strokeWidth}"></path>
      <ellipse cx="12.5" cy="16.6" rx="5.3" ry="1.45" fill="${c.cloudShade}" opacity="0.62"></ellipse>
  `;
}

function getWeatherIconSvg(name) {
  const iconName = String(name ?? "")
    .trim()
    .toLowerCase();
  const c = WEATHER_ICON_COLORS;

  if (iconName === "sun") {
    return `<svg class="weatherIconSvg" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="5.2" fill="${c.sunCore}" opacity="0.24"></circle>
      <circle cx="12" cy="12" r="4.1" fill="${c.sunCore}" stroke="${c.sunCoreStroke}" stroke-width="1.35"></circle>
      <circle cx="11.3" cy="11.3" r="1.95" fill="#fff2bd" opacity="0.55"></circle>
      <g stroke="${c.sunRay}" stroke-linecap="round" stroke-width="1.7">
        <path d="M12 2.4v2.2"></path>
        <path d="M12 19.4v2.2"></path>
        <path d="m4.9 4.9 1.6 1.6"></path>
        <path d="m17.5 17.5 1.6 1.6"></path>
        <path d="M2.4 12h2.2"></path>
        <path d="M19.4 12h2.2"></path>
        <path d="m4.9 19.1 1.6-1.6"></path>
        <path d="m17.5 6.5 1.6-1.6"></path>
      </g>
    </svg>`;
  }

  if (iconName === "moon") {
    return `<svg class="weatherIconSvg" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M15.6 3.4a8.8 8.8 0 1 0 5 14.9A9.5 9.5 0 0 1 15.6 3.4Z" fill="${c.moon}" stroke="${c.moonStroke}" stroke-width="1.35"></path>
      <circle cx="15.1" cy="8.1" r="1.1" fill="#edf0ff" opacity="0.62"></circle>
    </svg>`;
  }

  if (iconName === "cloud") {
    return `<svg class="weatherIconSvg" viewBox="0 0 24 24" aria-hidden="true">
      ${getWeatherCloudMarkup(WEATHER_ICON_PATHS.cloudFull, "1.35")}
    </svg>`;
  }

  if (iconName === "cloud-sun") {
    return `<svg class="weatherIconSvg" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="8.7" cy="8.5" r="3.3" fill="${c.sunCore}" opacity="0.22"></circle>
      <circle cx="8.7" cy="8.5" r="2.8" fill="${c.sunCore}" stroke="${c.sunCoreStroke}" stroke-width="1.15"></circle>
      <g stroke="${c.sunRay}" stroke-linecap="round" stroke-width="1.42">
        <path d="M8.7 3.6v1.5"></path>
        <path d="M8.7 12v1.5"></path>
        <path d="m5.2 5.1 1.1 1.1"></path>
        <path d="m11 10.9 1.1 1.1"></path>
        <path d="M3.8 8.5h1.5"></path>
        <path d="M12.1 8.5h1.5"></path>
      </g>
      ${getWeatherCloudMarkup(WEATHER_ICON_PATHS.cloudCompact, "1.28")}
    </svg>`;
  }

  if (iconName === "cloud-moon") {
    return `<svg class="weatherIconSvg" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M10.8 4.2a5.1 5.1 0 0 0 5.4 6.6 5.8 5.8 0 0 1-5.4-6.6Z" fill="${c.moon}" stroke="${c.moonStroke}" stroke-width="1.12"></path>
      ${getWeatherCloudMarkup(WEATHER_ICON_PATHS.cloudCompact, "1.28")}
    </svg>`;
  }

  if (iconName === "cloud-rain") {
    return `<svg class="weatherIconSvg" viewBox="0 0 24 24" aria-hidden="true">
      ${getWeatherCloudMarkup(WEATHER_ICON_PATHS.cloudLow, "1.35")}
      <g stroke="${c.rain}" stroke-linecap="round" stroke-width="1.68">
        <path d="m9 17.7-.9 2"></path>
        <path d="m13 17.7-.9 2"></path>
        <path d="m17 17.7-.9 2"></path>
      </g>
    </svg>`;
  }

  if (iconName === "cloud-lightning") {
    return `<svg class="weatherIconSvg" viewBox="0 0 24 24" aria-hidden="true">
      ${getWeatherCloudMarkup(WEATHER_ICON_PATHS.cloudLow, "1.35")}
      <path d="m11.5 15.8-1.4 3h2.1l-1.3 2.8 4-4.8h-2.1l1.3-3Z" fill="${c.lightning}" stroke="${c.lightningStroke}" stroke-width="1.02"></path>
    </svg>`;
  }

  if (iconName === "cloud-fog") {
    return `<svg class="weatherIconSvg" viewBox="0 0 24 24" aria-hidden="true">
      ${getWeatherCloudMarkup(WEATHER_ICON_PATHS.cloudLow, "1.35")}
      <g stroke="${c.fog}" stroke-linecap="round" stroke-width="1.5">
        <path d="M7.4 17.2h9.4"></path>
        <path d="M8.8 19.6h8"></path>
      </g>
    </svg>`;
  }

  if (iconName === "wind") {
    return `<svg class="weatherIconSvg" viewBox="0 0 24 24" aria-hidden="true">
      <g stroke="${c.wind}" stroke-linecap="round" stroke-width="1.9" fill="none">
        <path d="M3.6 8.7h9.7c2 0 2-3.1.1-3.1-.9 0-1.6.5-1.9 1.2"></path>
        <path d="M2.8 12.8h14.1c2.7 0 2.8 3.9.1 3.9-1.2 0-2.1-.7-2.5-1.6"></path>
        <path d="M4.7 17.1h7.5"></path>
      </g>
    </svg>`;
  }

  if (iconName === "snowflake") {
    return `<svg class="weatherIconSvg" viewBox="0 0 24 24" aria-hidden="true">
      <g stroke="${c.snow}" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7">
        <path d="M12 4.2v15.6"></path>
        <path d="M5.2 8.1 18.8 16"></path>
        <path d="M18.8 8.1 5.2 16"></path>
        <path d="m12 4.2 1.4 1.4"></path>
        <path d="m12 4.2-1.4 1.4"></path>
        <path d="m12 19.8 1.4-1.4"></path>
        <path d="m12 19.8-1.4-1.4"></path>
      </g>
    </svg>`;
  }

  return getLucideIconMarkup(iconName || "cloud");
}

function refreshLucideIcons() {
  if (!window.lucide?.createIcons) return;
  window.lucide.createIcons({
    attrs: { "stroke-width": "2.1" },
  });
}

window.addEventListener("load", refreshLucideIcons);

function getSocialIconSvg(platform) {
  if (platform === "facebook") {
    return getLucideIconMarkup("facebook");
  }
  if (platform === "instagram") {
    return getLucideIconMarkup("instagram");
  }
  if (platform === "youtube") {
    return getLucideIconMarkup("youtube");
  }
  return getLucideIconMarkup("twitter");
}

// ---------- UI elements ----------
const $search = document.getElementById("search");
const $searchClearBtn = document.getElementById("searchClearBtn");
const $list = document.getElementById("list");
const $group = document.getElementById("groupSelect");
const $sort = document.getElementById("sortSelect");
const $mobileSheetHost = document.getElementById("mobileSheetHost");
const $sidebar = document.getElementById("sidebar");
const $sidebarHeader = document.getElementById("sidebarHeader");
const $sidebarGrabber = document.getElementById("sidebarGrabber");
const $collapseBtn = document.getElementById("collapseBtn");
const $expandPill = document.getElementById("expandPill");
const $optionsBtn = document.getElementById("optionsBtn");
const $optionsMenu = document.getElementById("optionsMenu");
const $groupMenuRow = document.getElementById("groupMenuRow");
const $sortMenuRow = document.getElementById("sortMenuRow");
const $groupChoices = document.getElementById("groupChoices");
const $sortChoices = document.getElementById("sortChoices");
const $groupSummary = document.getElementById("groupSummary");
const $sortSummary = document.getElementById("sortSummary");
const $daysUntilToggleRow = document.getElementById("daysUntilToggleRow");
const $daysUntilToggleIcon = document.getElementById("daysUntilToggleIcon");
const $daysUntilToggleTitle = document.getElementById("daysUntilToggleTitle");
const $groupChoiceButtons = Array.from(
  document.querySelectorAll('.optionChoice[data-select="group"]'),
);
const $sortChoiceButtons = Array.from(
  document.querySelectorAll('.optionChoice[data-select="sort"]'),
);
const $detailSidebar = document.getElementById("detailSidebar");
const $detailHeader = document.getElementById("detailHeader");
const $detailHeaderLogo = document.getElementById("detailHeaderLogo");
const $detailHeaderTitle = document.getElementById("detailHeaderTitle");
const $detailHeaderEditTitle = document.getElementById("detailHeaderEditTitle");
const $detailHeaderActions = document.getElementById("detailHeaderActions");
const $detailMoreBtn = document.getElementById("detailMoreBtn");
const $detailCloseBtn = document.getElementById("detailCloseBtn");
const $detailOptionsMenu = document.getElementById("detailOptionsMenu");
const $detailOptionsEditBtn = document.getElementById("detailOptionsEditBtn");
const $detailBody = document.getElementById("detailBody");
const $detailContentView = document.getElementById("detailContentView");
const $detailEditView = document.getElementById("detailEditView");
const $detailEditNotice = document.getElementById("detailEditNotice");
const $detailHeroLogo = document.getElementById("detailHeroLogo");
const $detailTitle = document.getElementById("detailTitle");
const $detailMetaRow = document.getElementById("detailMetaRow");
const $detailMetaStatusItem = document.getElementById("detailMetaStatusItem");
const $detailMetaEstablishedItem = document.getElementById(
  "detailMetaEstablishedItem",
);
const $detailMetaAttendanceItem = document.getElementById(
  "detailMetaAttendanceItem",
);
const $detailMetaStatusValue = document.getElementById("detailMetaStatusValue");
const $detailMetaEstablishedValue = document.getElementById(
  "detailMetaEstablishedValue",
);
const $detailMetaAttendanceValue = document.getElementById(
  "detailMetaAttendanceValue",
);
const $detailMetaItems = Array.from(
  $detailMetaRow.querySelectorAll(".detailMetaItem"),
);
const $detailSocialCard = document.getElementById("detailSocialCard");
const $detailSocials = document.getElementById("detailSocials");
const $detailLastUpdated = document.getElementById("detailLastUpdated");
const $detailDescriptionCard = document.getElementById("detailDescriptionCard");
const $detailDesc = document.getElementById("detailDesc");
const $detailActionCall = document.getElementById("detailActionCall");
const $detailActionDirections = document.getElementById(
  "detailActionDirections",
);
const $detailActionWebsite = document.getElementById("detailActionWebsite");
const $detailDateValue = document.getElementById("detailDateValue");
const $detailTimeValue = document.getElementById("detailTimeValue");
const $detailWeatherCard = document.getElementById("detailWeatherCard");
const $detailWeatherStatus = document.getElementById("detailWeatherStatus");
const $detailWeatherRows = document.getElementById("detailWeatherRows");
const $detailAddressLine1 = document.getElementById("detailAddressLine1");
const $detailAddressLine2 = document.getElementById("detailAddressLine2");
const $detailAddressLine3 = document.getElementById("detailAddressLine3");
const $detailAddressOpenBtn = document.getElementById("detailAddressOpenBtn");
const $detailAppleOpenBtn = document.getElementById("detailAppleOpenBtn");
const $detailLookAroundCard = document.getElementById("detailLookAroundCard");
const $detailLookAroundViewport = document.getElementById(
  "detailLookAroundViewport",
);
const $detailResourcesCard = document.getElementById("detailResourcesCard");
const $detailResources = document.getElementById("detailResources");
const $detailEditForm = document.getElementById("detailEditForm");
const $detailEditFestivalName = document.getElementById("detailEditFestivalName");
const $detailEditDateBegin = document.getElementById("detailEditDateBegin");
const $detailEditDateEnd = document.getElementById("detailEditDateEnd");
const $detailEditTimeBegin = document.getElementById("detailEditTimeBegin");
const $detailEditTimeEnd = document.getElementById("detailEditTimeEnd");
const $detailEditAttendance = document.getElementById("detailEditAttendance");
const $detailEditEstablished = document.getElementById("detailEditEstablished");
const $detailEditStatusField = document.getElementById("detailEditStatusField");
const $detailEditAddress = document.getElementById("detailEditAddress");
const $detailEditCity = document.getElementById("detailEditCity");
const $detailEditState = document.getElementById("detailEditState");
const $detailEditZip = document.getElementById("detailEditZip");
const $detailEditWebsite = document.getElementById("detailEditWebsite");
const $detailEditTickets = document.getElementById("detailEditTickets");
const $detailEditEmail = document.getElementById("detailEditEmail");
const $detailEditPhone = document.getElementById("detailEditPhone");
const $detailEditLostAndFound = document.getElementById("detailEditLostAndFound");
const $detailEditFacebook = document.getElementById("detailEditFacebook");
const $detailEditInstagram = document.getElementById("detailEditInstagram");
const $detailEditX = document.getElementById("detailEditX");
const $detailEditYoutube = document.getElementById("detailEditYoutube");
const $detailEditDescription = document.getElementById("detailEditDescription");
const $detailEditSubmissionNotes = document.getElementById(
  "detailEditSubmissionNotes",
);
const $detailEditCancelBtn = document.getElementById("detailEditCancelBtn");
const $detailEditSubmitBtn = document.getElementById("detailEditSubmitBtn");
const $detailEditStatus = document.getElementById("detailEditStatus");
const $mobileMapControls = document.getElementById("mobileMapControls");
const $mobileMapStyleBtn = document.getElementById("mobileMapStyleBtn");
const $mobileUserLocationBtn = document.getElementById("mobileUserLocationBtn");
const $accountOpenBtn = document.getElementById("accountOpenBtn");
const $authModal = document.getElementById("authModal");
const $authDialog = document.getElementById("authDialog");
const $authBackdrop = document.getElementById("authBackdrop");
const $authCloseBtn = document.getElementById("authCloseBtn");
const $settingsPages = document.getElementById("settingsPages");
const $settingsRootView = document.getElementById("settingsRootView");
const $settingsAccountView = document.getElementById("settingsAccountView");
const $settingsAboutView = document.getElementById("settingsAboutView");
const $settingsProfileBtn = document.getElementById("settingsProfileBtn");
const $settingsProfileName = document.getElementById("settingsProfileName");
const $settingsProfileSubtitle = document.getElementById(
  "settingsProfileSubtitle",
);
const $accountAvatar = document.querySelector('[data-avatar-host="account"]');
const $settingsAvatar = document.querySelector('[data-avatar-host="settings"]');
const $authHeroAvatar = document.querySelector('[data-avatar-host="hero"]');
const $settingsReviewSection = document.getElementById("settingsReviewSection");
const $settingsReviewOpenBtn = document.getElementById("settingsReviewOpenBtn");
  const $settingsAboutBtn = document.getElementById("settingsAboutBtn");
  const $settingsAccountBackBtn = document.getElementById(
    "settingsAccountBackBtn",
  );
const $settingsAccountEditBtn = document.getElementById(
  "settingsAccountEditBtn",
);
const $settingsAccountTitle = document.getElementById("settingsAccountTitle");
const $settingsAboutBackBtn = document.getElementById("settingsAboutBackBtn");
const $settingsSubmissionsView = document.getElementById(
  "settingsSubmissionsView",
);
const $settingsSubmissionsBackBtn = document.getElementById(
  "settingsSubmissionsBackBtn",
);
const $settingsReviewView = document.getElementById("settingsReviewView");
const $settingsReviewBackBtn = document.getElementById(
  "settingsReviewBackBtn",
);
const $settingsThemeRow = document.getElementById("settingsThemeRow");
const $themeSelect = document.getElementById("themeSelect");
const $authSignedOutView = document.getElementById("authSignedOutView");
const $authSignedInView = document.getElementById("authSignedInView");
const $authModeSignInBtn = document.getElementById("authModeSignInBtn");
const $authModeSignUpBtn = document.getElementById("authModeSignUpBtn");
const $authDisplayNameRow = document.getElementById("authDisplayNameRow");
const $authDisplayName = document.getElementById("authDisplayName");
const $authEmail = document.getElementById("authEmail");
const $authPassword = document.getElementById("authPassword");
const $authForm = document.getElementById("authForm");
const $authSubmitBtn = document.getElementById("authSubmitBtn");
const $authHelperText = document.getElementById("authHelperText");
const $authHeroName = document.getElementById("authHeroName");
const $authHeroSubtitle = document.getElementById("authHeroSubtitle");
const $authUserEmail = document.getElementById("authUserEmail");
const $authUserRole = document.getElementById("authUserRole");
const $authAccountEditForm = document.getElementById("authAccountEditForm");
const $authAccountUsername = document.getElementById("authAccountUsername");
const $authAccountSaveBtn = document.getElementById("authAccountSaveBtn");
const $authAccountActions = document.getElementById("authAccountActions");
const $authSubmissionsOpenBtn = document.getElementById(
  "authSubmissionsOpenBtn",
);
const $authStatus = document.getElementById("authStatus");
const $authSignOutBtn = document.getElementById("authSignOutBtn");
const $submissionsRefreshBtn = document.getElementById("submissionsRefreshBtn");
const $submissionsStatus = document.getElementById("submissionsStatus");
const $submissionsEmptyState = document.getElementById(
  "submissionsEmptyState",
);
const $submissionsList = document.getElementById("submissionsList");
const $submissionsFilterAllBtn = document.getElementById(
  "submissionsFilterAllBtn",
);
const $submissionsFilterPendingBtn = document.getElementById(
  "submissionsFilterPendingBtn",
);
const $submissionsFilterApprovedBtn = document.getElementById(
  "submissionsFilterApprovedBtn",
);
const $submissionsFilterRejectedBtn = document.getElementById(
  "submissionsFilterRejectedBtn",
);
const $reviewRefreshBtn = document.getElementById("reviewRefreshBtn");
const $reviewStatus = document.getElementById("reviewStatus");
const $reviewEmptyState = document.getElementById("reviewEmptyState");
const $reviewList = document.getElementById("reviewList");

// Shared UI/runtime state.
let selectedFestivalId = null;
// Increments on each detail render request so async work can be ignored if stale.
let detailRenderVersion = 0;
let isDetailWeatherExpanded = false;
// Avoid repeated image probes for the same URL when building resource rows.
const resourceAssetExistsCache = new Map();
const applePlaceCache = new Map();
let activeAppleLookAround = null;
let appleLookAroundProbeHost = null;
const mobileMedia = window.matchMedia("(max-width: 640px)");
const systemThemeMedia =
  typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-color-scheme: dark)")
    : null;
const MOBILE_SHEET_STATES = ["peek", "mid", "full"];
let mobileSheetState = "peek";
let mobileSheetDrag = null;
let mobileSheetScrollRaf = null;
let mobileSheetAnimationRaf = null;
let syncMapChromeForViewport = null;
let detailHeaderTitleSyncRaf = null;
let authMode = "signIn";
let authSession = null;
let authProfile = null;
let authBusy = false;
let authAccountEditMode = false;
let selectedFestival = null;
let detailEditBusy = false;
let detailEditExpanded = false;
let detailEditOriginalValues = Object.create(null);
let submissionsBusy = false;
let reviewBusy = false;
let settingsRoute = "settings";
let themePreference = "system";
let activeMap = null;
let submissionsFilter = "all";
document.body.classList.toggle("standalone-app", isStandaloneApp());

if (systemThemeMedia) {
  const handleSystemThemeChange = () => {
    if (themePreference === "system") {
      applyThemePreference();
    }
  };

  if (typeof systemThemeMedia.addEventListener === "function") {
    systemThemeMedia.addEventListener("change", handleSystemThemeChange);
  } else if (typeof systemThemeMedia.addListener === "function") {
    systemThemeMedia.addListener(handleSystemThemeChange);
  }
}

const DETAIL_EDIT_FIELDS = [
  {
    key: "dateBegin",
    label: "start date",
    input: $detailEditDateBegin,
    readFestivalValue: (festival) =>
      normalizeEditDateInput(festival?.dateBegin ?? festival?.startDate),
    readInputValue: () => normalizeEditDateInput($detailEditDateBegin?.value),
    serializeValue: () => normalizeEditDateInput($detailEditDateBegin?.value),
  },
  {
    key: "dateEnd",
    label: "end date",
    input: $detailEditDateEnd,
    readFestivalValue: (festival) =>
      normalizeEditDateInput(festival?.dateEnd ?? festival?.endDate),
    readInputValue: () => normalizeEditDateInput($detailEditDateEnd?.value),
    serializeValue: () => normalizeEditDateInput($detailEditDateEnd?.value),
  },
  {
    key: "timeBegin",
    label: "start time",
    input: $detailEditTimeBegin,
    readFestivalValue: (festival) => normalizeEditTimeInput(festival?.timeBegin),
    readInputValue: () => normalizeEditTimeInput($detailEditTimeBegin?.value),
    serializeValue: () => serializeEditTimeValue($detailEditTimeBegin?.value),
  },
  {
    key: "timeEnd",
    label: "end time",
    input: $detailEditTimeEnd,
    readFestivalValue: (festival) => normalizeEditTimeInput(festival?.timeEnd),
    readInputValue: () => normalizeEditTimeInput($detailEditTimeEnd?.value),
    serializeValue: () => serializeEditTimeValue($detailEditTimeEnd?.value),
  },
  {
    key: "attendance",
    label: "attendance",
    input: $detailEditAttendance,
    readFestivalValue: (festival) => normalizeEditIntegerInput(festival?.attendance),
    readInputValue: () => normalizeEditIntegerInput($detailEditAttendance?.value),
    serializeValue: () => normalizeEditIntegerInput($detailEditAttendance?.value),
  },
  {
    key: "established",
    label: "established year",
    input: $detailEditEstablished,
    readFestivalValue: (festival) =>
      normalizeEditIntegerInput(festival?.established),
    readInputValue: () => normalizeEditIntegerInput($detailEditEstablished?.value),
    serializeValue: () => normalizeEditIntegerInput($detailEditEstablished?.value),
  },
  {
    key: "status",
    label: "status",
    input: $detailEditStatusField,
    readFestivalValue: (festival) => normalizeEditTextInput(festival?.status),
    readInputValue: () => normalizeEditTextInput($detailEditStatusField?.value),
    serializeValue: () => normalizeEditTextInput($detailEditStatusField?.value),
  },
  {
    key: "address",
    label: "street address",
    input: $detailEditAddress,
    readFestivalValue: (festival) => normalizeEditTextInput(festival?.address),
    readInputValue: () => normalizeEditTextInput($detailEditAddress?.value),
    serializeValue: () => normalizeEditTextInput($detailEditAddress?.value),
  },
  {
    key: "city",
    label: "city",
    input: $detailEditCity,
    readFestivalValue: (festival) => normalizeEditTextInput(festival?.city),
    readInputValue: () => normalizeEditTextInput($detailEditCity?.value),
    serializeValue: () => normalizeEditTextInput($detailEditCity?.value),
  },
  {
    key: "state",
    label: "state",
    input: $detailEditState,
    readFestivalValue: (festival) => normalizeEditStateInput(festival?.state),
    readInputValue: () => normalizeEditStateInput($detailEditState?.value),
    serializeValue: () => normalizeEditStateInput($detailEditState?.value),
  },
  {
    key: "zip",
    label: "zip code",
    input: $detailEditZip,
    readFestivalValue: (festival) => normalizeEditTextInput(festival?.zip),
    readInputValue: () => normalizeEditTextInput($detailEditZip?.value),
    serializeValue: () => normalizeEditTextInput($detailEditZip?.value),
  },
  {
    key: "website",
    label: "website",
    input: $detailEditWebsite,
    readFestivalValue: (festival) => normalizeEditTextInput(festival?.website),
    readInputValue: () => normalizeEditTextInput($detailEditWebsite?.value),
    serializeValue: () => normalizeEditTextInput($detailEditWebsite?.value),
  },
  {
    key: "tickets",
    label: "tickets link",
    input: $detailEditTickets,
    readFestivalValue: (festival) => normalizeEditTextInput(festival?.tickets),
    readInputValue: () => normalizeEditTextInput($detailEditTickets?.value),
    serializeValue: () => normalizeEditTextInput($detailEditTickets?.value),
  },
  {
    key: "email",
    label: "email",
    input: $detailEditEmail,
    readFestivalValue: (festival) => normalizeEditTextInput(festival?.email),
    readInputValue: () => normalizeEditTextInput($detailEditEmail?.value),
    serializeValue: () => normalizeEditTextInput($detailEditEmail?.value),
  },
  {
    key: "phone",
    label: "phone",
    input: $detailEditPhone,
    readFestivalValue: (festival) => normalizeEditTextInput(festival?.phone),
    readInputValue: () => normalizeEditTextInput($detailEditPhone?.value),
    serializeValue: () => normalizeEditTextInput($detailEditPhone?.value),
  },
  {
    key: "lostAndFound",
    label: "lost and found link",
    input: $detailEditLostAndFound,
    readFestivalValue: (festival) =>
      normalizeEditTextInput(festival?.lostAndFound),
    readInputValue: () => normalizeEditTextInput($detailEditLostAndFound?.value),
    serializeValue: () => normalizeEditTextInput($detailEditLostAndFound?.value),
  },
  {
    key: "facebook",
    label: "facebook",
    input: $detailEditFacebook,
    readFestivalValue: (festival) => normalizeEditTextInput(festival?.facebook),
    readInputValue: () => normalizeEditTextInput($detailEditFacebook?.value),
    serializeValue: () => normalizeEditTextInput($detailEditFacebook?.value),
  },
  {
    key: "instagram",
    label: "instagram",
    input: $detailEditInstagram,
    readFestivalValue: (festival) => normalizeEditTextInput(festival?.instagram),
    readInputValue: () => normalizeEditTextInput($detailEditInstagram?.value),
    serializeValue: () => normalizeEditTextInput($detailEditInstagram?.value),
  },
  {
    key: "x",
    label: "x profile",
    input: $detailEditX,
    readFestivalValue: (festival) => normalizeEditTextInput(festival?.x),
    readInputValue: () => normalizeEditTextInput($detailEditX?.value),
    serializeValue: () => normalizeEditTextInput($detailEditX?.value),
  },
  {
    key: "youtube",
    label: "youtube",
    input: $detailEditYoutube,
    readFestivalValue: (festival) => normalizeEditTextInput(festival?.youtube),
    readInputValue: () => normalizeEditTextInput($detailEditYoutube?.value),
    serializeValue: () => normalizeEditTextInput($detailEditYoutube?.value),
  },
  {
    key: "description",
    label: "description",
    input: $detailEditDescription,
    readFestivalValue: (festival) =>
      normalizeEditTextareaValue(festival?.description),
    readInputValue: () => normalizeEditTextareaValue($detailEditDescription?.value),
    serializeValue: () => normalizeEditTextareaValue($detailEditDescription?.value),
  },
];

const REVIEW_FIELD_ORDER = [
  "phone",
  "email",
  "website",
  "dateBegin",
  "dateEnd",
  "timeBegin",
  "timeEnd",
  "attendance",
  "established",
  "status",
  "address",
  "city",
  "state",
  "zip",
  "tickets",
  "lostAndFound",
  "facebook",
  "instagram",
  "x",
  "youtube",
  "description",
];
const REVIEW_FIELD_ORDER_INDEX = new Map(
  REVIEW_FIELD_ORDER.map((fieldName, index) => [fieldName, index]),
);

function getSelectLabel(selectEl) {
  return selectEl.options[selectEl.selectedIndex]?.textContent ?? "";
}

function setDetailHeaderTitleProgress(progress) {
  const clamped = Math.min(1, Math.max(0, progress));
  $detailSidebar.style.setProperty(
    "--detail-header-title-progress",
    clamped.toFixed(3),
  );
}

function syncDetailHeaderTitleProgress() {
  if ($detailSidebar.hidden || detailEditExpanded) {
    setDetailHeaderTitleProgress(0);
    return;
  }

  const headerRect = $detailHeader.getBoundingClientRect();
  const titleRect = $detailTitle.getBoundingClientRect();
  const fadeStart = 18;
  const fadeDistance = 44;
  const progress =
    (headerRect.bottom + fadeStart - titleRect.bottom) / fadeDistance;
  setDetailHeaderTitleProgress(progress);
}

function queueDetailHeaderTitleSync() {
  if (detailHeaderTitleSyncRaf != null) return;
  detailHeaderTitleSyncRaf = requestAnimationFrame(() => {
    detailHeaderTitleSyncRaf = null;
    syncDetailHeaderTitleProgress();
  });
}

function syncOptionsMenuState() {
  $groupSummary.textContent = getSelectLabel($group);
  $sortSummary.textContent = getSelectLabel($sort);
  $daysUntilToggleTitle.textContent = showUpcomingDaysInList
    ? "Hide Indicator"
    : "Show Indicator";
  $daysUntilToggleIcon.innerHTML = getLucideIconMarkup(
    showUpcomingDaysInList ? "eye-off" : "eye",
  );
  refreshLucideIcons();

  for (const button of $groupChoiceButtons) {
    button.classList.toggle("is-active", button.dataset.value === $group.value);
  }
  for (const button of $sortChoiceButtons) {
    button.classList.toggle("is-active", button.dataset.value === $sort.value);
  }
}

function syncOptionsMenuDirection() {
  if (!isMobileViewport()) {
    $optionsMenu.classList.remove("options-menu-up");
    $optionsMenu.classList.add("options-menu-down");
    return;
  }

  const sheetTop = $sidebar.getBoundingClientRect().top;
  const openDown = sheetTop <= window.innerHeight * 0.5;
  $optionsMenu.classList.toggle("options-menu-down", openDown);
  $optionsMenu.classList.toggle("options-menu-up", !openDown);
}

function positionOptionsMenu() {
  const headerRect = $sidebarHeader.getBoundingClientRect();
  const btnRect = $optionsBtn.getBoundingClientRect();
  const right = Math.max(8, Math.round(headerRect.right - btnRect.right));
  const openUp =
    isMobileViewport() && $optionsMenu.classList.contains("options-menu-up");
  const top = openUp
    ? Math.round(btnRect.bottom - headerRect.top)
    : Math.round(btnRect.top - headerRect.top);

  $optionsMenu.style.right = `${right}px`;
  $optionsMenu.style.top = `${top}px`;
}

function setChoicesOpen(type, open) {
  const isGroup = type === "group";
  const row = isGroup ? $groupMenuRow : $sortMenuRow;
  const choices = isGroup ? $groupChoices : $sortChoices;
  choices.hidden = !open;
  row.classList.toggle("is-open", open);
  row.setAttribute("aria-expanded", open ? "true" : "false");
}

function closeOptionsMenu() {
  $optionsMenu.hidden = true;
  $optionsBtn.classList.remove("is-menu-open");
  $sidebar.classList.remove("options-open");
  setChoicesOpen("group", false);
  setChoicesOpen("sort", false);
}

function toggleOptionsMenu() {
  const opening = $optionsMenu.hidden;
  if (!opening) {
    closeOptionsMenu();
    return;
  }

  syncOptionsMenuState();
  syncOptionsMenuDirection();
  positionOptionsMenu();
  $optionsMenu.hidden = false;
  $optionsBtn.classList.add("is-menu-open");
  $sidebar.classList.add("options-open");
}

function toggleChoices(type) {
  if (type === "group") {
    const opening = $groupChoices.hidden;
    setChoicesOpen("group", opening);
    setChoicesOpen("sort", false);
    return;
  }

  const opening = $sortChoices.hidden;
  setChoicesOpen("sort", opening);
  setChoicesOpen("group", false);
}

function closeDetailOptionsMenu() {
  if (!$detailOptionsMenu || !$detailMoreBtn) return;
  $detailOptionsMenu.hidden = true;
  $detailMoreBtn.classList.remove("is-menu-open");
}

function positionDetailOptionsMenu() {
  if (!$detailOptionsMenu || !$detailMoreBtn || !$detailHeader) return;

  const headerRect = $detailHeader.getBoundingClientRect();
  const btnRect = $detailMoreBtn.getBoundingClientRect();
  const right = Math.max(0, Math.round(headerRect.right - btnRect.right));
  const top = Math.max(0, Math.round(btnRect.top - headerRect.top));

  $detailOptionsMenu.style.right = `${right}px`;
  $detailOptionsMenu.style.top = `${top}px`;
}

function toggleDetailOptionsMenu() {
  if (!$detailOptionsMenu || !$detailMoreBtn || !selectedFestival || detailEditExpanded) {
    return;
  }

  const opening = $detailOptionsMenu.hidden;
  if (!opening) {
    closeDetailOptionsMenu();
    return;
  }

  positionDetailOptionsMenu();
  $detailOptionsMenu.hidden = false;
  $detailMoreBtn.classList.add("is-menu-open");
  refreshLucideIcons();
}

function getAuthDisplayName() {
  const explicit = String(authProfile?.username ?? "").trim();
  if (explicit) return explicit;

  const email = getCurrentAuthEmail();
  if (email.includes("@")) {
    return email.split("@")[0].trim();
  }

  return "Guest";
}

function getAvatarInitial(value) {
  const match = String(value ?? "")
    .trim()
    .match(/[a-z0-9]/i);
  return match ? match[0].toUpperCase() : "";
}

function syncAvatarHost(host, options = {}) {
  if (!host) return;
  const { signedIn = false, displayName = "" } = options;
  const $initial = host.querySelector(".avatarInitial");
  const initial = signedIn ? getAvatarInitial(displayName) : "";

  host.classList.toggle("has-initial", Boolean(initial));

  if ($initial) {
    $initial.textContent = initial;
  }
}

function syncAccountAvatars() {
  const signedIn = Boolean(authSession?.user);
  const displayName = getAuthDisplayName();

  for (const host of [$accountAvatar, $settingsAvatar, $authHeroAvatar]) {
    syncAvatarHost(host, { signedIn, displayName });
  }
}

function setSettingsRoute(nextRoute, options = {}) {
  const { focus = true } = options;
  settingsRoute =
    nextRoute === "account" ||
    nextRoute === "about" ||
    nextRoute === "submissions" ||
    nextRoute === "review"
      ? nextRoute
      : "settings";

  if (settingsRoute !== "account") {
    authAccountEditMode = false;
  }

  if ($settingsPages) {
    $settingsPages.dataset.route = settingsRoute;
  }

  if ($settingsRootView) {
    $settingsRootView.hidden = settingsRoute !== "settings";
  }
  if ($settingsAccountView) {
    $settingsAccountView.hidden = settingsRoute !== "account";
  }
  if ($settingsAboutView) {
    $settingsAboutView.hidden = settingsRoute !== "about";
  }
  if ($settingsSubmissionsView) {
    $settingsSubmissionsView.hidden = settingsRoute !== "submissions";
  }
  if ($settingsReviewView) {
    $settingsReviewView.hidden = settingsRoute !== "review";
  }

  if (!$authModal || $authModal.hidden || !focus) return;

  requestAnimationFrame(() => {
    if (settingsRoute === "settings") {
      $authCloseBtn?.focus();
      return;
    }

    if (settingsRoute === "account") {
      if (authSession?.user && authAccountEditMode) {
        $authAccountUsername?.focus();
      } else if (authSession?.user) {
        $settingsAccountBackBtn?.focus();
      } else if (authMode === "signUp" && !$authDisplayNameRow.hidden) {
        $authDisplayName?.focus();
      } else {
        $authEmail?.focus();
      }
      return;
    }

    if (settingsRoute === "review") {
      $settingsReviewBackBtn?.focus();
      return;
    }

    if (settingsRoute === "submissions") {
      $settingsSubmissionsBackBtn?.focus();
      return;
    }

    $settingsAboutBackBtn?.focus();
  });
}

function normalizeEditTextInput(value) {
  return String(value ?? "").trim();
}

function populateAuthAccountEditForm() {
  if (!$authAccountUsername) return;
  $authAccountUsername.value = authSession?.user ? getAuthDisplayName() : "";
}

function setAuthAccountEditMode(nextMode, options = {}) {
  const { focus = true } = options;
  authAccountEditMode =
    Boolean(nextMode) && Boolean(authSession?.user) && isAuthConfigured();

  if (authAccountEditMode) {
    populateAuthAccountEditForm();
  }

  syncAuthUi();

  if (!$authModal || $authModal.hidden || settingsRoute !== "account" || !focus) {
    return;
  }

  requestAnimationFrame(() => {
    if (authAccountEditMode) {
      $authAccountUsername?.focus();
    } else {
      $settingsAccountEditBtn?.focus();
    }
  });
}

function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char] ?? char,
  );
}

function normalizeEditTextareaValue(value) {
  return String(value ?? "").trim();
}

function normalizeEditIntegerInput(value) {
  const normalized = String(value ?? "").trim();
  return /^\d+$/.test(normalized) ? normalized : "";
}

function normalizeEditDateInput(value) {
  const normalized = String(value ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(normalized) ? normalized : "";
}

function normalizeEditTimeInput(value) {
  const match = String(value ?? "")
    .trim()
    .match(/^(\d{2}):(\d{2})/);
  return match ? `${match[1]}:${match[2]}` : "";
}

function serializeEditTimeValue(value) {
  const normalized = normalizeEditTimeInput(value);
  return normalized ? `${normalized}:00` : "";
}

function normalizeEditStateInput(value) {
  return String(value ?? "").trim().toUpperCase();
}

function setDetailEditStatus(message = "", variant = "default") {
  if (!$detailEditStatus) return;
  const text = String(message ?? "").trim();
  $detailEditStatus.textContent = text;
  $detailEditStatus.hidden = !text;
  $detailEditStatus.classList.toggle("is-error", variant === "error");
  $detailEditStatus.classList.toggle("is-success", variant === "success");
}

function setDetailEditNotice(message = "", variant = "default") {
  if (!$detailEditNotice) return;
  const text = String(message ?? "").trim();
  $detailEditNotice.textContent = text;
  $detailEditNotice.hidden = !text;
  $detailEditNotice.classList.toggle("is-error", variant === "error");
  $detailEditNotice.classList.toggle("is-success", variant === "success");
}

function setDetailEditBusy(nextBusy) {
  detailEditBusy = Boolean(nextBusy);
  for (const field of DETAIL_EDIT_FIELDS) {
    field.input?.toggleAttribute("disabled", detailEditBusy);
  }
  $detailEditSubmissionNotes?.toggleAttribute("disabled", detailEditBusy);
  $detailMoreBtn?.toggleAttribute("disabled", detailEditBusy);
  $detailOptionsEditBtn?.toggleAttribute("disabled", detailEditBusy);
  $detailEditCancelBtn?.toggleAttribute("disabled", detailEditBusy);
  $detailEditSubmitBtn?.toggleAttribute("disabled", detailEditBusy);
}

function populateDetailEditForm(festival) {
  detailEditOriginalValues = Object.create(null);
  if ($detailEditFestivalName) {
    $detailEditFestivalName.textContent = festival?.name ?? "Festival";
  }
  for (const field of DETAIL_EDIT_FIELDS) {
    const normalizedValue = field.readFestivalValue(festival);
    detailEditOriginalValues[field.key] = normalizedValue;
    if (field.input) {
      field.input.value = normalizedValue;
    }
  }
  if ($detailEditSubmissionNotes) {
    $detailEditSubmissionNotes.value = "";
  }
}

function resetDetailEditForm() {
  if (selectedFestival) {
    populateDetailEditForm(selectedFestival);
  } else {
    detailEditOriginalValues = Object.create(null);
    if ($detailEditFestivalName) {
      $detailEditFestivalName.textContent = "";
    }
    for (const field of DETAIL_EDIT_FIELDS) {
      if (field.input) field.input.value = "";
    }
    if ($detailEditSubmissionNotes) {
      $detailEditSubmissionNotes.value = "";
    }
  }
}

function syncDetailEditUi() {
  if (!$detailEditView || !$detailContentView) return;

  if (!selectedFestival) {
    detailEditExpanded = false;
    closeDetailOptionsMenu();
    setDetailEditBusy(false);
    setDetailEditStatus("", "default");
    setDetailEditNotice("", "default");
    $detailContentView.hidden = false;
    $detailEditView.hidden = true;
    $detailHeader.dataset.mode = "details";
    $detailHeaderLogo.hidden = false;
    $detailHeaderTitle.hidden = false;
    $detailHeaderEditTitle.hidden = true;
    $detailHeaderActions.hidden = false;
    $detailEditCancelBtn.hidden = true;
    $detailEditSubmitBtn.hidden = true;
    return;
  }

  const configured = isAuthConfigured();
  const signedIn = Boolean(authSession?.user);
  const canEdit = configured && signedIn;

  if (!canEdit) {
    detailEditExpanded = false;
  }

  $detailHeader.dataset.mode = detailEditExpanded ? "edit" : "details";
  $detailHeaderLogo.hidden = detailEditExpanded;
  $detailHeaderTitle.hidden = detailEditExpanded;
  $detailHeaderEditTitle.hidden = !detailEditExpanded;
  $detailHeaderActions.hidden = detailEditExpanded;
  $detailEditCancelBtn.hidden = !detailEditExpanded;
  $detailEditSubmitBtn.hidden = !detailEditExpanded;
  $detailContentView.hidden = detailEditExpanded;
  $detailEditView.hidden = !detailEditExpanded;

  if ($detailOptionsEditBtn) {
    $detailOptionsEditBtn.disabled = detailEditBusy;
    const $detailOptionsEditTitle =
      $detailOptionsEditBtn.querySelector(".optionsTitle");
    if ($detailOptionsEditTitle) {
      $detailOptionsEditTitle.textContent = canEdit
        ? "Edit Festival"
        : "Sign In to Edit";
    }
  }

  if ($detailEditFestivalName) {
    $detailEditFestivalName.textContent = selectedFestival?.name ?? "Festival";
  }

  if (!detailEditBusy) {
    setDetailEditBusy(false);
  }
}

async function getCurrentAccessToken() {
  const currentToken = String(authSession?.access_token ?? "").trim();
  if (currentToken) return currentToken;

  const session = await getCurrentSession();
  authSession = session;
  syncAuthUi();
  return String(session?.access_token ?? "").trim();
}

function buildFestivalEditPayload() {
  const proposedChanges = {};

  for (const field of DETAIL_EDIT_FIELDS) {
    const originalValue = String(detailEditOriginalValues[field.key] ?? "");
    const inputValue = field.readInputValue();

    if (!inputValue) {
      if (originalValue) {
        return {
          error: `Clearing the ${field.label} is not supported yet. Leave it unchanged or provide a replacement value.`,
        };
      }
      continue;
    }

    if (inputValue === originalValue) continue;
    proposedChanges[field.key] = field.serializeValue();
  }

  if (Object.keys(proposedChanges).length === 0) {
    return { error: "Change at least one field before submitting." };
  }

  return {
    payload: {
      festivalId: Number(selectedFestival?.id),
      proposedChanges,
      submissionNotes: normalizeEditTextareaValue($detailEditSubmissionNotes?.value),
    },
  };
}

async function submitFestivalEdit(payload) {
  const accessToken = await getCurrentAccessToken();
  if (!accessToken) {
    throw new Error("Sign in again before submitting an edit suggestion.");
  }

  const response = await fetch("/api/festival-edits", {
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
  });

  const responseText = await response.text();
  let parsed = null;
  try {
    parsed = responseText ? JSON.parse(responseText) : null;
  } catch (_) {}

  if (!response.ok) {
    throw new Error(
      String(
        parsed?.message ??
          parsed?.error ??
          `Festival edit submission failed with status ${response.status}.`,
      ),
    );
  }

  return parsed;
}

function normalizeRole(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

function isReviewerRole(role) {
  const normalized = normalizeRole(role);
  return normalized === "editor" || normalized === "admin";
}

function formatReviewFieldLabel(fieldName) {
  const labels = {
    dateBegin: "Start Date",
    dateEnd: "End Date",
    timeBegin: "Start Time",
    timeEnd: "End Time",
    website: "Website",
    tickets: "Tickets",
    email: "Email",
    phone: "Phone",
    lostAndFound: "Lost & Found",
    description: "Description",
    stateName: "State Name",
    placeId: "Apple Place ID",
  };
  return labels[fieldName] ?? fieldName;
}

function formatReviewFieldValue(value) {
  if (value == null || value === "") return "Not provided";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

function formatReviewTimestamp(value) {
  const parsed = new Date(String(value ?? ""));
  if (!Number.isFinite(parsed.getTime())) return "Unknown time";
  return parsed.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatSubmissionStatusLabel(status) {
  const normalized = String(status ?? "").trim().toLowerCase();
  if (!normalized) return "Unknown";
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

function normalizeSubmissionsFilter(value) {
  const normalized = String(value ?? "").trim().toLowerCase();
  return normalized === "pending" ||
    normalized === "approved" ||
    normalized === "rejected"
    ? normalized
    : "all";
}

function getOrderedReviewEntries(proposedChanges) {
  return Object.entries(proposedChanges ?? {}).sort(([fieldA], [fieldB]) => {
    const indexA = REVIEW_FIELD_ORDER_INDEX.get(fieldA);
    const indexB = REVIEW_FIELD_ORDER_INDEX.get(fieldB);

    if (indexA != null && indexB != null) return indexA - indexB;
    if (indexA != null) return -1;
    if (indexB != null) return 1;

    return fieldA.localeCompare(fieldB);
  });
}

function isReviewViewOpen() {
  return Boolean(isAuthModalOpen() && settingsRoute === "review");
}

function setReviewStatus(message = "", variant = "default") {
  if (!$reviewStatus) return;
  const text = String(message ?? "").trim();
  $reviewStatus.textContent = text;
  $reviewStatus.hidden = !text;
  $reviewStatus.classList.toggle("is-error", variant === "error");
  $reviewStatus.classList.toggle("is-success", variant === "success");
}

function setSubmissionsStatus(message = "", variant = "default") {
  if (!$submissionsStatus) return;
  const text = String(message ?? "").trim();
  $submissionsStatus.textContent = text;
  $submissionsStatus.hidden = !text;
  $submissionsStatus.classList.toggle("is-error", variant === "error");
  $submissionsStatus.classList.toggle("is-success", variant === "success");
}

function setSubmissionsBusy(nextBusy) {
  submissionsBusy = Boolean(nextBusy);
  $submissionsRefreshBtn?.toggleAttribute("disabled", submissionsBusy);
  for (const button of [
    $submissionsFilterAllBtn,
    $submissionsFilterPendingBtn,
    $submissionsFilterApprovedBtn,
    $submissionsFilterRejectedBtn,
  ]) {
    button?.toggleAttribute("disabled", submissionsBusy);
  }
}

function syncSubmissionsFilterUi() {
  const filters = [
    [$submissionsFilterAllBtn, "all"],
    [$submissionsFilterPendingBtn, "pending"],
    [$submissionsFilterApprovedBtn, "approved"],
    [$submissionsFilterRejectedBtn, "rejected"],
  ];

  for (const [button, value] of filters) {
    if (!button) continue;
    const isActive = submissionsFilter === value;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-selected", isActive ? "true" : "false");
  }
}

function getSubmissionsFilterLabel(filterValue = submissionsFilter) {
  switch (normalizeSubmissionsFilter(filterValue)) {
    case "pending":
      return "pending";
    case "approved":
      return "approved";
    case "rejected":
      return "rejected";
    default:
      return "";
  }
}

function setReviewBusy(nextBusy) {
  reviewBusy = Boolean(nextBusy);
  $reviewRefreshBtn?.toggleAttribute("disabled", reviewBusy);
  const actionButtons = $reviewList?.querySelectorAll(
    ".reviewApproveBtn, .reviewRejectBtn, textarea",
  );
  actionButtons?.forEach((element) => {
    element.toggleAttribute("disabled", reviewBusy);
  });
}

async function refreshAuthProfile() {
  if (!isAuthConfigured() || !authSession?.user) {
    authProfile = null;
    return;
  }

  authProfile = await getCurrentProfile();
}

async function fetchAdminFestivalEdits() {
  const accessToken = await getCurrentAccessToken();
  if (!accessToken) {
    throw new Error("Sign in again before reviewing edit submissions.");
  }

  const response = await fetch("/api/admin/festival-edits?status=pending", {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  const responseText = await response.text();
  let parsed = null;
  try {
    parsed = responseText ? JSON.parse(responseText) : null;
  } catch (_) {}

  if (!response.ok) {
    throw new Error(
      String(
        parsed?.message ??
          parsed?.error ??
          `Review request failed with status ${response.status}.`,
      ),
    );
  }

  return Array.isArray(parsed) ? parsed : [];
}

async function fetchUserFestivalEdits(status = "") {
  const accessToken = await getCurrentAccessToken();
  if (!accessToken) {
    throw new Error("Sign in again before viewing your submissions.");
  }

  const query = new URLSearchParams({ limit: "50" });
  if (status) {
    query.set("status", status);
  }

  const response = await fetch(`/api/festival-edits?${query.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  const responseText = await response.text();
  let parsed = null;
  try {
    parsed = responseText ? JSON.parse(responseText) : null;
  } catch (_) {}

  if (!response.ok) {
    throw new Error(
      String(
        parsed?.message ??
          parsed?.error ??
          `Submission request failed with status ${response.status}.`,
      ),
    );
  }

  return Array.isArray(parsed) ? parsed : [];
}

async function submitFestivalEditReview(submissionId, decision, reviewNotes = "") {
  const accessToken = await getCurrentAccessToken();
  if (!accessToken) {
    throw new Error("Sign in again before reviewing edit submissions.");
  }

  const response = await fetch(
    `/api/admin/festival-edits/${encodeURIComponent(submissionId)}/${encodeURIComponent(decision)}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        reviewNotes: normalizeEditTextareaValue(reviewNotes),
      }),
    },
  );

  const responseText = await response.text();
  let parsed = null;
  try {
    parsed = responseText ? JSON.parse(responseText) : null;
  } catch (_) {}

  if (!response.ok) {
    throw new Error(
      String(
        parsed?.message ??
          parsed?.error ??
          `Review action failed with status ${response.status}.`,
      ),
    );
  }

  return parsed;
}

function renderReviewList(submissions) {
  if (!$reviewList || !$reviewEmptyState) return;
  $reviewList.innerHTML = "";
  $reviewEmptyState.hidden = submissions.length > 0;

  for (const submission of submissions) {
    const card = document.createElement("section");
    card.className = "reviewCard glassOutline";
    card.dataset.submissionId = String(submission.id ?? "");

    const festivalName = submission?.festival?.name || "Unknown festival";
    const locationParts = [
      submission?.festival?.city,
      submission?.festival?.state,
    ].filter(Boolean);
    const submitterLabel =
      submission?.submitter?.username ||
      submission?.submitter?.email ||
      submission?.submittedBy ||
      "Unknown reviewer";

    const changesMarkup = getOrderedReviewEntries(submission?.proposedChanges)
      .map(
        ([fieldName, value]) => `
          <div class="reviewField">
            <span class="reviewFieldLabel">${escapeHtml(formatReviewFieldLabel(fieldName))}</span>
            <p class="reviewFieldValue">${escapeHtml(formatReviewFieldValue(value))}</p>
          </div>
        `,
      )
      .join("");

    card.innerHTML = `
      <div class="reviewCardHeader">
        <div>
          <p class="reviewCardTitle">${escapeHtml(festivalName)}</p>
          <p class="reviewCardMeta">${escapeHtml(locationParts.join(", ") || "Location unavailable")}</p>
        </div>
        <p class="reviewCardTimestamp">${escapeHtml(formatReviewTimestamp(submission?.createdAt))}</p>
      </div>
      <div class="reviewChanges">${changesMarkup}</div>
      ${
        submission?.submissionNotes
          ? `
            <div class="reviewCardNotes">
              <span class="reviewCardNotesLabel">Submission Notes</span>
              <p class="reviewCardNotesText">${escapeHtml(submission.submissionNotes)}</p>
            </div>
          `
          : ""
      }
      <div class="reviewCardActions">
        <textarea
          aria-label="Review notes for ${festivalName}"
          maxlength="2000"
          placeholder="Reviewer notes (optional)"
        ></textarea>
        <div class="reviewCardFooter">
          <p class="reviewCardSubmittedBy">Submitted By: ${escapeHtml(submitterLabel)}</p>
          <div class="reviewActionRow">
          <button type="button" class="reviewRejectBtn">Reject</button>
          <button type="button" class="reviewApproveBtn">Approve</button>
          </div>
        </div>
      </div>
    `;

    const notesField = card.querySelector("textarea");
    const approveBtn = card.querySelector(".reviewApproveBtn");
    const rejectBtn = card.querySelector(".reviewRejectBtn");

    approveBtn?.addEventListener("click", async () => {
      if (reviewBusy) return;
      setReviewStatus("", "default");
      setReviewBusy(true);
      try {
        await submitFestivalEditReview(
          submission.id,
          "approve",
          notesField?.value ?? "",
        );
        setReviewStatus("Approved and published.", "success");
        await loadReviewQueue();
      } catch (error) {
        setReviewStatus(String(error?.message ?? "Approval failed."), "error");
      } finally {
        setReviewBusy(false);
      }
    });

    rejectBtn?.addEventListener("click", async () => {
      if (reviewBusy) return;
      setReviewStatus("", "default");
      setReviewBusy(true);
      try {
        await submitFestivalEditReview(
          submission.id,
          "reject",
          notesField?.value ?? "",
        );
        setReviewStatus("Rejected.", "success");
        await loadReviewQueue();
      } catch (error) {
        setReviewStatus(String(error?.message ?? "Rejection failed."), "error");
      } finally {
        setReviewBusy(false);
      }
    });

    $reviewList.appendChild(card);
  }
}

function renderSubmissionsList(submissions) {
  if (!$submissionsList || !$submissionsEmptyState) return;
  $submissionsList.innerHTML = "";
  $submissionsEmptyState.hidden = submissions.length > 0;
  $submissionsEmptyState.textContent = `No ${getSubmissionsFilterLabel() || ""}${getSubmissionsFilterLabel() ? " " : ""}submissions yet.`;

  for (const submission of submissions) {
    const card = document.createElement("section");
    card.className = "reviewCard submissionCard glassOutline";
    card.dataset.submissionId = String(submission.id ?? "");

    const festivalName = submission?.festival?.name || "Unknown festival";
    const locationParts = [
      submission?.festival?.city,
      submission?.festival?.state,
    ].filter(Boolean);
    const changesMarkup = getOrderedReviewEntries(submission?.proposedChanges)
      .map(
        ([fieldName, value]) => `
          <div class="reviewField">
            <span class="reviewFieldLabel">${escapeHtml(formatReviewFieldLabel(fieldName))}</span>
            <p class="reviewFieldValue">${escapeHtml(formatReviewFieldValue(value))}</p>
          </div>
        `,
      )
      .join("");

    const statusLabel = formatSubmissionStatusLabel(submission?.status);
    const reviewMeta =
      submission?.status === "approved" || submission?.status === "rejected"
        ? formatReviewTimestamp(submission?.reviewedAt)
        : "Awaiting review";

    card.innerHTML = `
      <div class="reviewCardHeader submissionCardHeader">
        <div>
          <p class="reviewCardTitle">${escapeHtml(festivalName)}</p>
          <p class="reviewCardMeta">${escapeHtml(locationParts.join(", ") || "Location unavailable")}</p>
        </div>
        <div class="submissionCardHeaderMeta">
          <p class="reviewCardTimestamp">${escapeHtml(formatReviewTimestamp(submission?.createdAt))}</p>
        </div>
      </div>
      <div class="reviewChanges">${changesMarkup}</div>
      ${
        submission?.submissionNotes
          ? `
            <div class="reviewCardNotes">
              <span class="reviewCardNotesLabel">Your Notes</span>
              <p class="reviewCardNotesText">${escapeHtml(submission.submissionNotes)}</p>
            </div>
          `
          : ""
      }
      ${
        submission?.reviewNotes
          ? `
            <div class="reviewCardNotes reviewCardNotes--reviewer">
              <span class="reviewCardNotesLabel">Reviewer Notes</span>
              <p class="reviewCardNotesText">${escapeHtml(submission.reviewNotes)}</p>
            </div>
          `
          : ""
      }
      <div class="submissionCardFooter">
        <p class="reviewCardSubmittedBy">Status Updated: ${escapeHtml(reviewMeta)}</p>
        <p class="submissionStatusBadge" data-status="${escapeHtml(
          String(submission?.status ?? "").toLowerCase(),
        )}">${escapeHtml(statusLabel)}</p>
      </div>
    `;

    $submissionsList.appendChild(card);
  }
}

async function loadUserSubmissions() {
  if (!$submissionsList || !$submissionsEmptyState) return;

  setSubmissionsBusy(true);
  syncSubmissionsFilterUi();
  if (!$submissionsList.childElementCount) {
    setSubmissionsStatus("Loading your submissions...", "default");
  }

  try {
    const statusParam = submissionsFilter === "all" ? "" : submissionsFilter;
    const submissions = await fetchUserFestivalEdits(statusParam);
    renderSubmissionsList(submissions);
    const filterLabel = getSubmissionsFilterLabel();
    setSubmissionsStatus(
      submissions.length > 0
        ? `${submissions.length} ${filterLabel ? `${filterLabel} ` : ""}submission${submissions.length === 1 ? "" : "s"}.`
        : "",
      "default",
    );
  } catch (error) {
    renderSubmissionsList([]);
    setSubmissionsStatus(
      String(error?.message ?? "Unable to load your submissions."),
      "error",
    );
  } finally {
    setSubmissionsBusy(false);
  }
}

function openSubmissionsView() {
  if (!authSession?.user) return;
  setSettingsRoute("submissions");
  syncSubmissionsFilterUi();
  loadUserSubmissions().catch((error) => {
    setSubmissionsStatus(
      String(error?.message ?? "Unable to load your submissions."),
      "error",
    );
  });
}

async function setSubmissionsFilter(nextFilter) {
  const normalized = normalizeSubmissionsFilter(nextFilter);
  if (submissionsFilter === normalized && $submissionsList?.childElementCount) {
    syncSubmissionsFilterUi();
    return;
  }

  submissionsFilter = normalized;
  syncSubmissionsFilterUi();
  await loadUserSubmissions();
}

async function loadReviewQueue() {
  if (!$reviewList || !$reviewEmptyState) return;

  setReviewBusy(true);
  if (!$reviewList.childElementCount) {
    setReviewStatus("Loading pending submissions...", "default");
  }

  try {
    const submissions = await fetchAdminFestivalEdits();
    renderReviewList(submissions);
    setReviewStatus(
      submissions.length > 0
        ? `${submissions.length} pending submission${submissions.length === 1 ? "" : "s"}.`
        : "",
      "default",
    );
  } catch (error) {
    renderReviewList([]);
    setReviewStatus(
      String(error?.message ?? "Unable to load review submissions."),
      "error",
    );
  } finally {
    setReviewBusy(false);
  }
}

function openReviewView() {
  if (!isReviewerRole(authProfile?.role)) return;
  setSettingsRoute("review");
  loadReviewQueue().catch((error) => {
    setReviewStatus(String(error?.message ?? "Unable to load review queue."), "error");
  });
}

function closeReviewView(options = {}) {
  const { focus = true } = options;
  if (settingsRoute !== "review") return;
  setSettingsRoute("settings", { focus });
}

function isAuthModalOpen() {
  return Boolean($authModal && !$authModal.hidden);
}

function setAuthStatus(message = "", variant = "default") {
  if (!$authStatus) return;
  const text = String(message ?? "").trim();
  $authStatus.textContent = text;
  $authStatus.hidden = !text;
  $authStatus.classList.toggle("is-error", variant === "error");
  $authStatus.classList.toggle("is-success", variant === "success");
}

function setAuthBusy(nextBusy) {
  authBusy = nextBusy;
  const disabled = Boolean(nextBusy);
  for (const el of [
    $authModeSignInBtn,
    $authModeSignUpBtn,
    $authDisplayName,
    $authEmail,
    $authPassword,
    $authSubmitBtn,
    $settingsAccountEditBtn,
    $authAccountUsername,
    $authAccountSaveBtn,
    $authSubmissionsOpenBtn,
    $settingsReviewOpenBtn,
    $authSignOutBtn,
  ]) {
    if (!el) continue;
    el.disabled = disabled;
  }
}

function setAuthMode(nextMode) {
  authMode = nextMode === "signUp" ? "signUp" : "signIn";
  if ($authDisplayNameRow) {
    $authDisplayNameRow.hidden = authMode !== "signUp";
  }
  if ($authPassword) {
    $authPassword.autocomplete =
      authMode === "signUp" ? "new-password" : "current-password";
  }
  if ($authSubmitBtn) {
    $authSubmitBtn.textContent =
      authMode === "signUp" ? "Create Account" : "Sign In";
  }
  if ($authHelperText) {
    $authHelperText.hidden = true;
    $authHelperText.textContent = "";
  }
  if ($authModeSignInBtn) {
    $authModeSignInBtn.classList.toggle("is-active", authMode === "signIn");
    $authModeSignInBtn.setAttribute(
      "aria-selected",
      authMode === "signIn" ? "true" : "false",
    );
  }
  if ($authModeSignUpBtn) {
    $authModeSignUpBtn.classList.toggle("is-active", authMode === "signUp");
    $authModeSignUpBtn.setAttribute(
      "aria-selected",
      authMode === "signUp" ? "true" : "false",
    );
  }
}

function getCurrentAuthEmail() {
  return String(authSession?.user?.email ?? "").trim();
}

function syncAccountButtonState() {
  if (!$accountOpenBtn) return;
  const configured = isAuthConfigured();
  const signedIn = Boolean(authSession?.user);
  $accountOpenBtn.classList.toggle("is-authenticated", signedIn);
  $accountOpenBtn.setAttribute(
    "aria-label",
    configured ? "Open settings" : "Settings unavailable",
  );
  $accountOpenBtn.title = configured ? "Settings" : "Settings unavailable";
}

function syncAuthUi() {
  const configured = isAuthConfigured();
  const signedIn = Boolean(authSession?.user);
  const reviewer = isReviewerRole(authProfile?.role);
  const displayName = getAuthDisplayName();
  const email = getCurrentAuthEmail();

  if ((!configured || !signedIn) && authAccountEditMode) {
    authAccountEditMode = false;
  }

  if ((!configured || !signedIn) && settingsRoute === "submissions") {
    setSettingsRoute("account", { focus: false });
  }

  if ((!configured || !reviewer) && isReviewViewOpen()) {
    setSettingsRoute("settings", { focus: false });
  }

  syncAccountButtonState();
  syncAccountAvatars();

  if ($settingsProfileBtn) {
    $settingsProfileBtn.classList.toggle("is-authenticated", signedIn);
    $settingsProfileBtn.disabled = !configured;
  }
  if ($settingsProfileName) {
    $settingsProfileName.textContent = signedIn ? displayName : "Guest";
  }
  if ($settingsProfileSubtitle) {
    $settingsProfileSubtitle.textContent = signedIn
      ? email || "Account"
      : configured
        ? "Sign in"
        : "Account unavailable";
  }
  if ($settingsReviewSection) {
    $settingsReviewSection.hidden = !reviewer;
  }
  if ($authHeroName) {
    $authHeroName.hidden = signedIn && authAccountEditMode;
    $authHeroName.textContent = signedIn ? displayName : "Guest";
  }
  if ($authHeroSubtitle) {
    $authHeroSubtitle.hidden = true;
    $authHeroSubtitle.textContent = "";
  }
  if ($authUserEmail) {
    $authUserEmail.hidden = !signedIn || authAccountEditMode || !email;
    $authUserEmail.textContent = signedIn ? email || "" : "";
  }
  if ($authUserRole) {
    delete $authUserRole.dataset.role;
  }
  if ($settingsAccountTitle) {
    $settingsAccountTitle.textContent =
      signedIn && authAccountEditMode ? "Edit Account" : "Account";
  }
  if ($settingsAccountEditBtn) {
    $settingsAccountEditBtn.hidden = !signedIn;
    $settingsAccountEditBtn.textContent =
      signedIn && authAccountEditMode ? "Cancel" : "Edit";
  }

  if (!configured) {
    $authSignedOutView.hidden = false;
    $authSignedInView.hidden = true;
    $authUserRole.hidden = true;
    $settingsAccountEditBtn.hidden = true;
    $authAccountEditForm.hidden = true;
    $authAccountActions.hidden = true;
    $authSubmissionsOpenBtn.hidden = true;
    for (const el of [$authDisplayName, $authEmail, $authPassword, $authSubmitBtn]) {
      if (!el) continue;
      el.disabled = true;
    }
    setAuthStatus(
      "Supabase Auth is not configured yet. Add SUPABASE_PUBLISHABLE_KEY to config.js to enable sign in.",
      "error",
    );
    syncDetailEditUi();
    return;
  }

  for (const el of [$authDisplayName, $authEmail, $authPassword, $authSubmitBtn]) {
    if (!el) continue;
    el.disabled = authBusy;
  }

  if (signedIn) {
    $authSignedOutView.hidden = true;
    $authSignedInView.hidden = false;
    $authUserRole.hidden = !authProfile?.role || authAccountEditMode;
    $authUserRole.textContent = authProfile?.role
      ? normalizeRole(authProfile.role).toUpperCase()
      : "";
    if (authProfile?.role) {
      $authUserRole.dataset.role = normalizeRole(authProfile.role);
    }
    $authAccountEditForm.hidden = !authAccountEditMode;
    $authAccountActions.hidden = authAccountEditMode;
    $authSubmissionsOpenBtn.hidden = false;
    if (!$authStatus.classList.contains("is-error")) {
      setAuthStatus("", "default");
    }
    syncDetailEditUi();
    return;
  }

  $authSignedOutView.hidden = false;
  $authSignedInView.hidden = true;
  $authUserRole.hidden = true;
  delete $authUserRole.dataset.role;
  $settingsAccountEditBtn.hidden = true;
  $authAccountEditForm.hidden = true;
  $authAccountActions.hidden = true;
  $authSubmissionsOpenBtn.hidden = true;
  syncDetailEditUi();
}

function openAuthModal(options = {}) {
  const { route = "settings" } = options;
  if (!$authModal) return;
  closeOptionsMenu();
  authAccountEditMode = false;
  syncAuthUi();
  $authModal.hidden = false;
  document.body.classList.add("auth-open");
  setSettingsRoute(route, { focus: false });
  refreshLucideIcons();
  setSettingsRoute(route);
}

function closeAuthModal(options = {}) {
  const { restoreFocus = true } = options;
  if (!$authModal || $authModal.hidden) return;
  authAccountEditMode = false;
  $authModal.hidden = true;
  document.body.classList.remove("auth-open");
  if (restoreFocus) $accountOpenBtn?.focus();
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

async function initializeAuth() {
  setAuthMode("signIn");
  syncAuthUi();
  if (!isAuthConfigured()) return;

  try {
    authSession = await getCurrentSession();
    if (authSession?.user) {
      await ensureProfile(authSession.user);
      await refreshAuthProfile();
    }
    syncAuthUi();
  } catch (error) {
    console.error("Failed to initialize auth session.", error);
    setAuthStatus("Account unavailable right now.", "error");
  }

  onAuthStateChange(async (session) => {
    authSession = session;
    try {
      await refreshAuthProfile();
    } catch (error) {
      console.error("Failed to refresh auth profile.", error);
      authProfile = null;
    }
    syncAuthUi();
  });
}

function setSelectValue(selectEl, value) {
  if (selectEl.value === value) return;
  selectEl.value = value;
  selectEl.dispatchEvent(new Event("change"));
}

function applyStoredUiSettings() {
  // Apply only valid stored values so new option sets don't break UI state.
  const storedGroup = readStoredSetting(SETTINGS_STORAGE_KEYS.group);
  if (
    storedGroup &&
    Array.from($group.options).some((option) => option.value === storedGroup)
  ) {
    $group.value = storedGroup;
  }

  const storedSort = readStoredSetting(SETTINGS_STORAGE_KEYS.sort);
  if (
    storedSort &&
    Array.from($sort.options).some((option) => option.value === storedSort)
  ) {
    $sort.value = storedSort;
  }

  const storedShowUpcomingDays = readStoredSetting(
    SETTINGS_STORAGE_KEYS.showUpcomingDaysInList,
  );
  if (storedShowUpcomingDays != null) {
    showUpcomingDaysInList = storedShowUpcomingDays === "true";
  }

  themePreference = normalizeThemePreference(
    readStoredSetting(SETTINGS_STORAGE_KEYS.theme),
  );
  applyThemePreference();
}

function isMobileViewport() {
  return mobileMedia.matches;
}

function isStandaloneApp() {
  return (
    window.matchMedia?.("(display-mode: standalone)")?.matches === true ||
    window.navigator?.standalone === true
  );
}

function getMobileViewportHeight() {
  const vv = window.visualViewport;
  if (vv?.height) return Math.round(vv.height);
  return Math.round(
    window.innerHeight || document.documentElement?.clientHeight || 0,
  );
}

function readPxCustomProperty(element, propertyName) {
  if (!element) return 0;
  const raw = window.getComputedStyle(element).getPropertyValue(propertyName);
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) ? value : 0;
}

function getMobileSheetBottomGap() {
  return Math.max(
    0,
    Math.round(readPxCustomProperty(document.body, "--mobile-sheet-bottom-gap")),
  );
}

function getMobileSheetTopGap() {
  return Math.max(
    0,
    Math.round(readPxCustomProperty(document.body, "--mobile-sheet-top-gap")),
  );
}

function getMobileSheetMetrics() {
  const headerHeight = Math.round($sidebarHeader.getBoundingClientRect().height);
  const peekVisible = Math.max(96, headerHeight);
  const viewportHeight = getMobileViewportHeight();
  const bottomGap = getMobileSheetBottomGap();
  const topGap = getMobileSheetTopGap();
  const availableHeight = Math.max(
    peekVisible,
    viewportHeight - topGap - bottomGap,
  );
  const fullVisible = Math.max(peekVisible, Math.round(availableHeight));
  const midVisible = Math.max(
    peekVisible,
    Math.min(
      fullVisible - 88,
      Math.round(Math.max(peekVisible + 132, availableHeight * 0.42)),
    ),
  );
  const scrollRange = Math.max(0, fullVisible - peekVisible);
  document.documentElement.style.setProperty(
    "--mobile-sheet-peek-visible",
    `${peekVisible}px`,
  );
  document.documentElement.style.setProperty(
    "--mobile-sheet-mid-visible",
    `${midVisible}px`,
  );
  document.documentElement.style.setProperty(
    "--mobile-sheet-full-visible",
    `${fullVisible}px`,
  );
  document.documentElement.style.setProperty(
    "--mobile-sheet-scroll-range",
    `${scrollRange}px`,
  );
  return {
    fullVisible,
    peekVisible,
    midVisible,
    scrollRange,
    peek: 0,
    mid: Math.max(0, midVisible - peekVisible),
    full: scrollRange,
  };
}

function getCurrentMobileSheetScrollTop() {
  return Math.max(0, Math.round($mobileSheetHost?.scrollTop ?? 0));
}

function getNearestMobileSheetState(scrollTop, metrics) {
  let nearest = "peek";
  let nearestDist = Number.POSITIVE_INFINITY;
  for (const state of MOBILE_SHEET_STATES) {
    const dist = Math.abs(scrollTop - metrics[state]);
    if (dist < nearestDist) {
      nearestDist = dist;
      nearest = state;
    }
  }
  return nearest;
}

function getAdjacentMobileSheetState(state, direction) {
  const currentIndex = MOBILE_SHEET_STATES.indexOf(state);
  if (currentIndex === -1) return state;
  const nextIndex = Math.min(
    MOBILE_SHEET_STATES.length - 1,
    Math.max(0, currentIndex + direction),
  );
  return MOBILE_SHEET_STATES[nextIndex];
}

function syncMobileSheetFromHostScroll() {
  if (!isMobileViewport()) return;
  const metrics = getMobileSheetMetrics();
  const clamped = Math.min(
    Math.max(getCurrentMobileSheetScrollTop(), metrics.peek),
    metrics.full,
  );
  const visibleHeight = Math.min(
    metrics.fullVisible,
    Math.max(metrics.peekVisible, metrics.peekVisible + clamped),
  );
  const nextState = getNearestMobileSheetState(clamped, metrics);
  const stateChanged = mobileSheetState !== nextState;

  $sidebar.style.setProperty(
    "--mobile-sheet-visible-height",
    `${visibleHeight}px`,
  );
  mobileSheetState = nextState;
  syncMobileSheetMetaVisibility();

  if (stateChanged && typeof syncMapChromeForViewport === "function") {
    syncMapChromeForViewport();
  }
}

function syncMobileSheetMetaVisibility() {
  const show =
    isMobileViewport() &&
    mobileSheetState === "peek" &&
    !document.body.classList.contains("mobile-detail-open");
  document.body.classList.toggle("mobile-sheet-peek", show);
}

function stopMobileSheetAnimation() {
  if (mobileSheetAnimationRaf != null) {
    cancelAnimationFrame(mobileSheetAnimationRaf);
    mobileSheetAnimationRaf = null;
  }
  $mobileSheetHost?.classList.remove("is-animating");
}

function animateMobileSheetTo(target) {
  if (!$mobileSheetHost) return;
  stopMobileSheetAnimation();

  const start = getCurrentMobileSheetScrollTop();
  const distance = target - start;
  if (Math.abs(distance) <= 1) {
    $mobileSheetHost.scrollTop = target;
    syncMobileSheetFromHostScroll();
    return;
  }

  const duration = Math.max(180, Math.min(280, Math.abs(distance) * 1.1));
  const startTime = performance.now();
  $mobileSheetHost.classList.add("is-animating");

  const step = (now) => {
    const elapsed = now - startTime;
    const progress = Math.min(1, elapsed / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    $mobileSheetHost.scrollTop = start + distance * eased;
    syncMobileSheetFromHostScroll();

    if (progress < 1) {
      mobileSheetAnimationRaf = requestAnimationFrame(step);
      return;
    }

    $mobileSheetHost.scrollTop = target;
    syncMobileSheetFromHostScroll();
    $mobileSheetHost.classList.remove("is-animating");
    mobileSheetAnimationRaf = null;
  };

  mobileSheetAnimationRaf = requestAnimationFrame(step);
}

function setMobileSheetState(nextState, options = {}) {
  if (!isMobileViewport()) return;
  const { animate = true } = options;
  const { full, mid, peek } = getMobileSheetMetrics();
  const target = nextState === "full" ? full : nextState === "mid" ? mid : peek;
  if (animate) {
    animateMobileSheetTo(target);
    return;
  }
  stopMobileSheetAnimation();
  if ($mobileSheetHost) {
    $mobileSheetHost.scrollTop = target;
  }
  syncMobileSheetFromHostScroll();
}

function settleMobileSheetOnRelease() {
  if (!isMobileViewport()) return;
  const metrics = getMobileSheetMetrics();
  const currentScrollTop = getCurrentMobileSheetScrollTop();
  const nearest = getNearestMobileSheetState(currentScrollTop, metrics);
  const releaseVelocity = mobileSheetDrag?.velocityY ?? 0;
  const flingThreshold = 0.35;
  let targetState = nearest;

  if (Math.abs(releaseVelocity) >= flingThreshold) {
    targetState =
      releaseVelocity < 0
        ? getAdjacentMobileSheetState(nearest, 1)
        : getAdjacentMobileSheetState(nearest, -1);
  }

  setMobileSheetState(targetState, { animate: true });
}

function syncMobileModeClasses() {
  const mobile = isMobileViewport();
  document.body.classList.toggle("mobile-mode", mobile);
  document.body.classList.toggle("standalone-app", isStandaloneApp());
  if (!mobile) {
    document.body.classList.remove("mobile-detail-open");
    document.body.classList.remove("mobile-sheet-peek");
    stopMobileSheetAnimation();
    $mobileSheetHost?.classList.remove("is-dragging");
    $sidebar.style.removeProperty("--mobile-sheet-visible-height");
    document.documentElement.style.removeProperty("--mobile-sheet-peek-visible");
    document.documentElement.style.removeProperty("--mobile-sheet-mid-visible");
    document.documentElement.style.removeProperty("--mobile-sheet-full-visible");
    document.documentElement.style.removeProperty("--mobile-sheet-scroll-range");
    syncOptionsMenuDirection();
    positionOptionsMenu();
    if (!$detailOptionsMenu.hidden) positionDetailOptionsMenu();
    if (typeof syncMapChromeForViewport === "function")
      syncMapChromeForViewport();
    return;
  }
  setMobileSheetState(mobileSheetState, { animate: false });
  if (!$optionsMenu.hidden) {
    syncOptionsMenuDirection();
    positionOptionsMenu();
  }
  if (!$detailOptionsMenu.hidden) {
    positionDetailOptionsMenu();
  }
}

function syncMobileDetailSheetState(isOpen) {
  if (!isMobileViewport()) {
    document.body.classList.remove("mobile-detail-open");
    document.body.classList.remove("mobile-sheet-peek");
    stopMobileSheetAnimation();
    $mobileSheetHost?.classList.remove("is-dragging");
    return;
  }
  if (isOpen) {
    stopMobileSheetAnimation();
    $mobileSheetHost?.classList.remove("is-dragging");
    document.body.classList.add("mobile-detail-open");
    syncMobileSheetMetaVisibility();
    if (typeof syncMapChromeForViewport === "function")
      syncMapChromeForViewport();
    return;
  }

  document.body.classList.remove("mobile-detail-open");
  syncMobileSheetMetaVisibility();
  if (typeof syncMapChromeForViewport === "function")
    syncMapChromeForViewport();
}

function updateSearchClearVisibility() {
  $searchClearBtn.hidden = !$search.value;
}

function setCollapsed(collapsed) {
  if (isMobileViewport()) return;
  $sidebar.classList.toggle("is-collapsed", collapsed);
  $expandPill.classList.toggle("show", collapsed);
  document.body.classList.toggle("list-collapsed", collapsed);
  if (collapsed) closeOptionsMenu();
}

$collapseBtn.addEventListener("click", () => setCollapsed(true));
$expandPill.addEventListener("click", () => setCollapsed(false));
$optionsBtn.addEventListener("click", (event) => {
  event.stopPropagation();
  toggleOptionsMenu();
});
$optionsMenu.addEventListener("click", (event) => event.stopPropagation());
$groupMenuRow.addEventListener("click", () => toggleChoices("group"));
$sortMenuRow.addEventListener("click", () => toggleChoices("sort"));
document.addEventListener("click", closeOptionsMenu);
document.addEventListener("click", closeDetailOptionsMenu);
$accountOpenBtn?.addEventListener("click", (event) => {
  event.stopPropagation();
  openAuthModal({ route: "settings" });
});
$settingsProfileBtn?.addEventListener("click", () => {
  if ($settingsProfileBtn.disabled) return;
  setAuthStatus("", "default");
  setSettingsRoute("account");
});
$settingsAboutBtn?.addEventListener("click", () => {
  setSettingsRoute("about");
});
$settingsReviewOpenBtn?.addEventListener("click", () => {
  if (authBusy) return;
  openReviewView();
});
$settingsAccountBackBtn?.addEventListener("click", () => {
  setAuthStatus("", "default");
  authAccountEditMode = false;
  setSettingsRoute("settings");
});
$settingsAboutBackBtn?.addEventListener("click", () => {
  setSettingsRoute("settings");
});
$settingsSubmissionsBackBtn?.addEventListener("click", () => {
  if (submissionsBusy) return;
  setSettingsRoute("account");
});
$settingsReviewBackBtn?.addEventListener("click", () => {
  if (reviewBusy) return;
  closeReviewView();
});
$settingsAccountEditBtn?.addEventListener("click", () => {
  if (authBusy || !authSession?.user) return;
  setAuthStatus("", "default");
  setAuthAccountEditMode(!authAccountEditMode);
});
$themeSelect?.addEventListener("change", () => {
  setThemePreference($themeSelect.value);
});
$settingsThemeRow?.addEventListener("click", (event) => {
  if (!$themeSelect) return;
  const target = event.target;
  if (!(target instanceof Node)) return;
  if (target === $themeSelect || $themeSelect.contains(target)) return;
  event.preventDefault();
  triggerThemeSelectPicker();
});
$authCloseBtn?.addEventListener("click", () => {
  closeAuthModal();
});
$authBackdrop?.addEventListener("click", () => {
  closeAuthModal();
});
$authDialog?.addEventListener("click", (event) => event.stopPropagation());
$detailMoreBtn?.addEventListener("click", (event) => {
  event.stopPropagation();
  toggleDetailOptionsMenu();
});
$detailOptionsMenu?.addEventListener("click", (event) => event.stopPropagation());
$detailAppleOpenBtn?.addEventListener("click", () => {
  closeDetailOptionsMenu();
  const href = String($detailAppleOpenBtn.dataset.href ?? "").trim();
  if (!href) return;
  const openInNewTab = $detailAppleOpenBtn.dataset.openInNewTab !== "false";
  if (openInNewTab) {
    window.open(href, "_blank", "noopener,noreferrer");
    return;
  }
  window.location.assign(href);
});
$detailOptionsEditBtn?.addEventListener("click", () => {
  closeDetailOptionsMenu();
  if (detailEditBusy || !selectedFestival) return;
  if (!isAuthConfigured()) {
    setDetailEditNotice("Account sign-in is not configured yet.", "error");
    return;
  }
  if (!authSession?.user) {
    openAuthModal({ route: "account" });
    return;
  }

  detailEditExpanded = true;
  resetDetailEditForm();
  setDetailEditStatus("", "default");
  setDetailEditNotice("", "default");
  syncDetailEditUi();
  requestAnimationFrame(() => {
    $detailEditPhone?.focus();
  });
});
$reviewRefreshBtn?.addEventListener("click", async () => {
  if (reviewBusy) return;
  await loadReviewQueue();
});
$submissionsRefreshBtn?.addEventListener("click", async () => {
  if (submissionsBusy) return;
  await loadUserSubmissions();
});
$submissionsFilterAllBtn?.addEventListener("click", async () => {
  if (submissionsBusy) return;
  await setSubmissionsFilter("all");
});
$submissionsFilterPendingBtn?.addEventListener("click", async () => {
  if (submissionsBusy) return;
  await setSubmissionsFilter("pending");
});
$submissionsFilterApprovedBtn?.addEventListener("click", async () => {
  if (submissionsBusy) return;
  await setSubmissionsFilter("approved");
});
$submissionsFilterRejectedBtn?.addEventListener("click", async () => {
  if (submissionsBusy) return;
  await setSubmissionsFilter("rejected");
});
$authModeSignInBtn?.addEventListener("click", () => {
  if (authBusy) return;
  setAuthStatus("", "default");
  setAuthMode("signIn");
});
$authModeSignUpBtn?.addEventListener("click", () => {
  if (authBusy) return;
  setAuthStatus("", "default");
  setAuthMode("signUp");
});
$authForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (authBusy) return;
  if (!isAuthConfigured()) {
    syncAuthUi();
    return;
  }
  if (!$authForm.reportValidity()) return;

  setAuthStatus("", "default");
  setAuthBusy(true);

  try {
    const email = $authEmail.value;
    const password = $authPassword.value;
    if (authMode === "signUp") {
      const data = await signUpWithPassword({
        email,
        password,
        displayName: $authDisplayName?.value ?? "",
      });
      if (data.session) {
        authSession = data.session;
        syncAuthUi();
        setSettingsRoute("account");
      } else {
        setAuthStatus(
          "Account created. Check your email to confirm your account before signing in.",
          "success",
        );
        setAuthMode("signIn");
      }
    } else {
      const data = await signInWithPassword({ email, password });
      authSession = data.session ?? authSession;
      syncAuthUi();
      setSettingsRoute("account");
    }
    $authPassword.value = "";
  } catch (error) {
    setAuthStatus(formatAuthError(error), "error");
  } finally {
    setAuthBusy(false);
  }
});
$authSignOutBtn?.addEventListener("click", async () => {
  if (authBusy) return;
  setAuthStatus("", "default");
  setAuthBusy(true);
  try {
    await signOut();
    authSession = null;
    authProfile = null;
    authAccountEditMode = false;
    setAuthMode("signIn");
    syncAuthUi();
    setAuthStatus("Signed out.", "success");
    setSettingsRoute("account");
  } catch (error) {
    setAuthStatus(formatAuthError(error), "error");
  } finally {
    setAuthBusy(false);
  }
});
$authSubmissionsOpenBtn?.addEventListener("click", () => {
  if (authBusy || !authSession?.user) return;
  setAuthStatus("", "default");
  openSubmissionsView();
});
$authAccountEditForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (authBusy || !authSession?.user) return;

  const username = normalizeEditTextInput($authAccountUsername?.value);
  if (!username) {
    setAuthStatus("Enter a username before saving.", "error");
    $authAccountUsername?.focus();
    return;
  }

  setAuthStatus("", "default");
  setAuthBusy(true);
  try {
    authProfile = await updateCurrentProfile({ username });
    setAuthAccountEditMode(false, { focus: false });
    setAuthStatus("Account updated.", "success");
  } catch (error) {
    setAuthStatus(String(error?.message ?? "Unable to update account."), "error");
  } finally {
    setAuthBusy(false);
  }
});
$detailEditCancelBtn?.addEventListener("click", () => {
  if (detailEditBusy) return;
  detailEditExpanded = false;
  resetDetailEditForm();
  setDetailEditStatus("", "default");
  syncDetailEditUi();
});
$detailEditSubmitBtn?.addEventListener("click", () => {
  if (detailEditBusy || !$detailEditForm) return;
  $detailEditForm.requestSubmit();
});
$detailEditForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (detailEditBusy || !selectedFestival) return;
  if (!authSession?.user) {
    openAuthModal({ route: "account" });
    return;
  }
  if (!$detailEditForm.reportValidity()) return;

  const { payload, error } = buildFestivalEditPayload();
  if (error) {
    setDetailEditStatus(error, "error");
    return;
  }

  setDetailEditStatus("", "default");
  setDetailEditBusy(true);

  try {
    await submitFestivalEdit(payload);
    detailEditExpanded = false;
    resetDetailEditForm();
    setDetailEditStatus("", "default");
    setDetailEditNotice(
      "Suggestion submitted for review. It will appear after approval.",
      "success",
    );
  } catch (submissionError) {
    setDetailEditStatus(
      String(
        submissionError?.message ??
          "Unable to submit your edit suggestion right now.",
      ),
      "error",
    );
  } finally {
    setDetailEditBusy(false);
    syncDetailEditUi();
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (isAuthModalOpen()) {
    if (settingsRoute === "submissions") {
      setAuthStatus("", "default");
      setSettingsRoute("account");
    } else if (settingsRoute !== "settings") {
      setAuthStatus("", "default");
      setSettingsRoute("settings");
    } else {
      closeAuthModal();
    }
    return;
  }
  closeOptionsMenu();
});
$searchClearBtn.addEventListener("click", () => {
  if (!$search.value) return;
  $search.value = "";
  $search.dispatchEvent(new Event("input", { bubbles: true }));
  $search.focus();
});
$detailBody.addEventListener("scroll", queueDetailHeaderTitleSync, {
  passive: true,
});
window.addEventListener("resize", queueDetailHeaderTitleSync);

function scheduleMobileSheetScrollSync() {
  if (mobileSheetScrollRaf != null) return;
  mobileSheetScrollRaf = requestAnimationFrame(() => {
    mobileSheetScrollRaf = null;
    syncMobileSheetFromHostScroll();
  });
}

function handleMobileSheetPointerDown(event) {
  if (!isMobileViewport()) return;
  if (document.body.classList.contains("mobile-detail-open")) return;
  if (event.target.closest("button, a, input, select, textarea, label")) return;
  if (event.pointerType === "mouse" && event.button !== 0) return;
  if (!$mobileSheetHost) return;

  stopMobileSheetAnimation();
  mobileSheetDrag = {
    pointerId: event.pointerId,
    startY: event.clientY,
    startScrollTop: getCurrentMobileSheetScrollTop(),
    lastY: event.clientY,
    lastTime: event.timeStamp,
    velocityY: 0,
  };
  $mobileSheetHost.classList.add("is-dragging");
  document.body.classList.remove("mobile-sheet-peek");
  $sidebarHeader.setPointerCapture?.(event.pointerId);
  event.preventDefault();
}

function handleMobileSheetPointerMove(event) {
  if (!mobileSheetDrag) return;
  if (event.pointerId !== mobileSheetDrag.pointerId) return;
  const metrics = getMobileSheetMetrics();
  const delta = event.clientY - mobileSheetDrag.startY;
  const elapsed = Math.max(1, event.timeStamp - mobileSheetDrag.lastTime);
  const deltaY = event.clientY - mobileSheetDrag.lastY;
  const nextScrollTop = Math.min(
    Math.max(mobileSheetDrag.startScrollTop - delta, metrics.peek),
    metrics.full,
  );
  mobileSheetDrag.velocityY = deltaY / elapsed;
  mobileSheetDrag.lastY = event.clientY;
  mobileSheetDrag.lastTime = event.timeStamp;
  $mobileSheetHost.scrollTop = nextScrollTop;
  syncMobileSheetFromHostScroll();
  event.preventDefault();
}

function handleMobileSheetPointerUp(event) {
  if (!mobileSheetDrag) return;
  if (event.pointerId !== mobileSheetDrag.pointerId) return;
  $mobileSheetHost?.classList.remove("is-dragging");
  settleMobileSheetOnRelease();
  mobileSheetDrag = null;
}

$mobileSheetHost?.addEventListener("scroll", scheduleMobileSheetScrollSync, {
  passive: true,
});
$sidebarGrabber.addEventListener("pointerdown", handleMobileSheetPointerDown);
$sidebarHeader.addEventListener("pointerdown", handleMobileSheetPointerDown);
window.addEventListener("pointermove", handleMobileSheetPointerMove, {
  passive: false,
});
window.addEventListener("pointerup", handleMobileSheetPointerUp);
window.addEventListener("pointercancel", handleMobileSheetPointerUp);
if (mobileMedia.addEventListener) {
  mobileMedia.addEventListener("change", syncMobileModeClasses);
} else if (mobileMedia.addListener) {
  mobileMedia.addListener(syncMobileModeClasses);
}
window.addEventListener("resize", () => syncMobileModeClasses());
window.addEventListener("orientationchange", () => syncMobileModeClasses());
if (window.visualViewport) {
  window.visualViewport.addEventListener("resize", syncMobileModeClasses);
}

for (const button of $groupChoiceButtons) {
  button.addEventListener("click", () => {
    setSelectValue($group, button.dataset.value);
    closeOptionsMenu();
  });
}

for (const button of $sortChoiceButtons) {
  button.addEventListener("click", () => {
    setSelectValue($sort, button.dataset.value);
    closeOptionsMenu();
  });
}

/**
 * @param {Festival[]} items
 * @param {string} groupMode
 * @param {(festival: Festival) => void} onSelect
 */
function renderListGrouped(items, groupMode, onSelect) {
  $list.innerHTML = "";

  const grouped = new Map();
  for (const f of items) {
    const key = getGroupKey(f, groupMode);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(f);
  }

  const groupKeys =
    groupMode === "none"
      ? ["All"]
      : sortGroupKeys(Array.from(grouped.keys()), groupMode);

  for (const key of groupKeys) {
    const groupItems = grouped.get(key) ?? items;
    if (groupMode !== "none") {
      const header = document.createElement("div");
      header.className = "sectionHeader";
      header.textContent = key;
      $list.appendChild(header);
    } else {
      const spacer = document.createElement("div");
      spacer.className = "sectionHeader sectionHeaderSpacer";
      spacer.textContent = " ";
      spacer.setAttribute("aria-hidden", "true");
      $list.appendChild(spacer);
    }

    const sectionGroup = document.createElement("div");
    sectionGroup.className = "sectionGroup";

    for (const f of groupItems) {
      const row = document.createElement("div");
      row.className = "row";
      row.dataset.id = String(f.id);
      if (
        selectedFestivalId != null &&
        String(f.id) === String(selectedFestivalId)
      ) {
        row.classList.add("is-selected");
      }

      const rowMain = document.createElement("div");
      rowMain.className = "rowMain";

      const logo = document.createElement("img");
      logo.className = "rowLogo";
      logo.alt = "";
      logo.setAttribute("aria-hidden", "true");
      setImageWithFallback(logo, f.logoAssetUrl);

      const title = document.createElement("p");
      title.className = "rowTitle";
      title.textContent = f.name ?? "Untitled";

      rowMain.append(logo, title);
      row.appendChild(rowMain);

      const indicatorData = getListIndicatorData(f, showUpcomingDaysInList);
      if (indicatorData?.type === "days") {
        const daysWrap = document.createElement("div");
        daysWrap.className = "rowDaysUntil";
        const dayLabel = indicatorData.daysUntilStart === 1 ? "day" : "days";
        daysWrap.setAttribute(
          "aria-label",
          `${indicatorData.daysUntilStart} ${dayLabel} until start`,
        );

        const daysValue = document.createElement("span");
        daysValue.className = "rowDaysUntilValue";
        daysValue.textContent = String(indicatorData.daysUntilStart);

        const daysLabel = document.createElement("span");
        daysLabel.className = "rowDaysUntilLabel";
        daysLabel.textContent = dayLabel;

        daysWrap.append(daysValue, daysLabel);
        row.appendChild(daysWrap);
      } else if (indicatorData?.type === "status") {
        const statusWrap = document.createElement("div");
        statusWrap.className = `rowStatusIndicator rowStatusIndicator--${indicatorData.variant}`;
        statusWrap.setAttribute("aria-label", indicatorData.ariaLabel);

        if (indicatorData.icon) {
          statusWrap.innerHTML = `<span class="rowStatusIndicatorIcon">${getLucideIconMarkup(indicatorData.icon)}</span>`;
        } else {
          const statusText = document.createElement("span");
          statusText.className = "rowStatusIndicatorText";
          statusText.textContent = indicatorData.text;
          statusWrap.appendChild(statusText);
        }

        row.appendChild(statusWrap);
      }

      row.addEventListener("click", () => onSelect(f));
      sectionGroup.appendChild(row);
    }

    $list.appendChild(sectionGroup);

    if (groupMode === "none") break;
  }

  refreshLucideIcons();
}

function setDetailActionLink(el, href, openInNewTab = false) {
  if (!el) return;

  if (!href) {
    el.removeAttribute("href");
    el.removeAttribute("target");
    el.removeAttribute("rel");
    el.setAttribute("aria-disabled", "true");
    el.classList.add("is-disabled");
    return;
  }

  el.href = href;
  el.removeAttribute("aria-disabled");
  el.classList.remove("is-disabled");
  if (openInNewTab) {
    el.target = "_blank";
    el.rel = "noopener noreferrer";
  } else {
    el.removeAttribute("target");
    el.removeAttribute("rel");
  }
}

function setDetailOptionAction(el, href, openInNewTab = false) {
  if (!el) return;
  const normalizedHref = String(href ?? "").trim();
  if (!normalizedHref) {
    delete el.dataset.href;
    delete el.dataset.openInNewTab;
    el.setAttribute("aria-disabled", "true");
    el.classList.add("is-disabled");
    return;
  }

  el.dataset.href = normalizedHref;
  el.dataset.openInNewTab = openInNewTab ? "true" : "false";
  el.removeAttribute("aria-disabled");
  el.classList.remove("is-disabled");
}

function triggerThemeSelectPicker() {
  if (!$themeSelect || $themeSelect.disabled) return;
  if (typeof $themeSelect.showPicker === "function") {
    try {
      $themeSelect.showPicker();
      return;
    } catch (_) {}
  }
  $themeSelect.focus();
  $themeSelect.click();
}

function renderWeatherStatus(message) {
  const text = String(message ?? "").trim();
  $detailWeatherStatus.textContent = text;
  $detailWeatherStatus.hidden = !text;
}

function syncDetailWeatherToggle(dayCount = 0) {
  const hasExpandableForecast = dayCount > 1;
  $detailWeatherRows.classList.toggle(
    "is-collapsed",
    hasExpandableForecast && !isDetailWeatherExpanded,
  );
  const toggleRow = $detailWeatherRows.querySelector(
    ".detailWeatherRow.is-expandable",
  );
  if (!toggleRow) return;
  const isExpanded = hasExpandableForecast && isDetailWeatherExpanded;
  toggleRow.setAttribute("aria-expanded", String(isExpanded));
  const buttonLabel =
    isExpanded ? "Collapse forecast" : "Expand forecast";
  toggleRow.setAttribute("aria-label", buttonLabel);
  toggleRow.title = buttonLabel;
}

function resetDetailWeatherToggle() {
  isDetailWeatherExpanded = false;
  syncDetailWeatherToggle(0);
}

function waitForNextFrame() {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });
}

function waitForDelay(delayMs) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, delayMs);
  });
}

function getAppleLookAroundProbeHost() {
  if (appleLookAroundProbeHost?.isConnected) return appleLookAroundProbeHost;

  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.position = "fixed";
  host.style.left = "-200vw";
  host.style.top = "0";
  host.style.width = "320px";
  host.style.height = "184px";
  host.style.opacity = "0";
  host.style.pointerEvents = "none";
  host.style.overflow = "hidden";
  host.style.zIndex = "-1";
  document.body.appendChild(host);
  appleLookAroundProbeHost = host;
  return host;
}

function destroyDetailAppleEmbeds() {
  if (typeof activeAppleLookAround?.destroy === "function") {
    try {
      activeAppleLookAround.destroy();
    } catch (_) {}
  }
  activeAppleLookAround = null;
  $detailLookAroundViewport.innerHTML = "";
}

function clearDetailApplePanels() {
  destroyDetailAppleEmbeds();
  $detailLookAroundCard.hidden = true;
  if ($detailAppleOpenBtn) {
    $detailAppleOpenBtn.hidden = true;
  }
  setDetailOptionAction($detailAppleOpenBtn, null, true);
}

function buildAppleMapsHref(f) {
  const placeId = normalizeApplePlaceId(f?.placeId ?? f?.placeID);
  if (placeId) {
    return `https://maps.apple.com/place?place-id=${encodeURIComponent(placeId)}`;
  }

  const q = [f?.name, f?.address, f?.city, f?.state, f?.zip]
    .filter(Boolean)
    .join(", ");
  if (q) return `https://maps.apple.com/?q=${encodeURIComponent(q)}`;
  return buildDirectionsHref(f);
}

function buildAppleSearchRegion(lat, lng) {
  if (
    typeof window.mapkit?.Coordinate !== "function" ||
    typeof window.mapkit?.CoordinateSpan !== "function" ||
    typeof window.mapkit?.CoordinateRegion !== "function"
  ) {
    return null;
  }
  return new window.mapkit.CoordinateRegion(
    new window.mapkit.Coordinate(lat, lng),
    new window.mapkit.CoordinateSpan(0.08, 0.08),
  );
}

function computeAppleCoordinateDistance(place, f) {
  const lat = place?.coordinate?.latitude;
  const lng = place?.coordinate?.longitude;
  if (
    typeof lat !== "number" ||
    !Number.isFinite(lat) ||
    typeof lng !== "number" ||
    !Number.isFinite(lng)
  ) {
    return Number.POSITIVE_INFINITY;
  }
  return Math.hypot(lat - f.lat, lng - f.lng);
}

function scoreApplePlaceSearchMatch(place, f) {
  const placeName = normalize(place?.name ?? "");
  const festivalName = normalize(f?.name ?? "");
  let score = 0;

  if (placeName && festivalName) {
    if (placeName === festivalName) score += 100;
    if (placeName.includes(festivalName) || festivalName.includes(placeName)) {
      score += 50;
    }

    const festivalTokens = festivalName
      .split(" ")
      .map((token) => token.trim())
      .filter((token) => token.length >= 4);
    for (const token of festivalTokens) {
      if (placeName.includes(token)) score += 8;
    }
  }

  const distancePenalty = Math.min(
    40,
    Math.round(computeAppleCoordinateDistance(place, f) * 300),
  );
  return score - distancePenalty;
}

function pickBestAppleSearchPlace(places, f) {
  const ranked = [...places]
    .filter(Boolean)
    .map((place) => ({ place, score: scoreApplePlaceSearchMatch(place, f) }))
    .sort((a, b) => b.score - a.score);
  if (ranked.length === 0) return null;
  if (ranked[0].score < 12) return null;
  return ranked[0].place;
}

function lookupApplePlaceById(placeId) {
  if (
    !placeId ||
    typeof window.mapkit?.PlaceLookup !== "function"
  ) {
    return Promise.resolve(null);
  }

  return new Promise((resolve, reject) => {
    const lookup = new window.mapkit.PlaceLookup();
    lookup.getPlace(placeId, (error, place) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(place ?? null);
    });
  });
}

function searchApplePlaceForFestival(f) {
  if (
    typeof window.mapkit?.Search !== "function" ||
    typeof f?.lat !== "number" ||
    typeof f?.lng !== "number"
  ) {
    return Promise.resolve(null);
  }

  const region = buildAppleSearchRegion(f.lat, f.lng);
  const searchOptions = region ? { region } : {};
  const regionPriority = window.mapkit?.Search?.RegionPriority?.Required;
  if (regionPriority) {
    searchOptions.regionPriority = regionPriority;
  }

  return new Promise((resolve, reject) => {
    const search = new window.mapkit.Search(searchOptions);
    search.search(f.name ?? "", (error, data) => {
      if (error) {
        reject(error);
        return;
      }
      const places = Array.isArray(data?.places) ? data.places : [];
      resolve(pickBestAppleSearchPlace(places, f));
    });
  });
}

async function resolveFestivalApplePlace(f) {
  const placeId = normalizeApplePlaceId(f?.placeId ?? f?.placeID);

  if (placeId) {
    try {
      const place = await lookupApplePlaceById(placeId);
      if (place) return place;
    } catch (_) {}
  }

  try {
    const place = await searchApplePlaceForFestival(f);
    if (place) return place;
  } catch (_) {}

  return null;
}

function getFestivalApplePlace(f) {
  const placeId = normalizeApplePlaceId(f?.placeId ?? f?.placeID);
  const key = placeId
    ? `place:${placeId}`
    : `festival:${String(f?.id ?? "")}:${String(f?.lat ?? "")}:${String(f?.lng ?? "")}`;

  if (applePlaceCache.has(key)) return applePlaceCache.get(key);

  const promise = resolveFestivalApplePlace(f).catch((error) => {
    applePlaceCache.delete(key);
    throw error;
  });
  applePlaceCache.set(key, promise);
  return promise;
}

function getLookAroundLocationKey(location) {
  if (typeof location?.id === "string" && location.id.trim()) {
    return `place:${location.id.trim()}`;
  }

  const lat = location?.coordinate?.latitude ?? location?.latitude;
  const lng = location?.coordinate?.longitude ?? location?.longitude;
  if (
    typeof lat === "number" &&
    Number.isFinite(lat) &&
    typeof lng === "number" &&
    Number.isFinite(lng)
  ) {
    return `coord:${lat.toFixed(6)},${lng.toFixed(6)}`;
  }

  return null;
}

function getLookAroundLocationCandidates(f, place = null) {
  const candidates = [];
  const seen = new Set();
  const appendCandidate = (location) => {
    if (!location) return;
    const key = getLookAroundLocationKey(location);
    if (key && seen.has(key)) return;
    if (key) seen.add(key);
    candidates.push(location);
  };

  if (place) {
    appendCandidate(place);
  }

  if (
    typeof window.mapkit?.Coordinate === "function" &&
    typeof f?.lat === "number" &&
    Number.isFinite(f.lat) &&
    typeof f?.lng === "number" &&
    Number.isFinite(f.lng)
  ) {
    appendCandidate(new window.mapkit.Coordinate(f.lat, f.lng));
  }

  return candidates;
}

async function probeLookAroundAvailability(location, renderVersion) {
  if (typeof window.mapkit?.LookAround !== "function") return false;

  const probeHost = getAppleLookAroundProbeHost();
  probeHost.innerHTML = "";

  return new Promise((resolve) => {
    let probe = null;
    let isSettled = false;
    const finish = (isAvailable) => {
      if (isSettled) return;
      isSettled = true;
      if (typeof probe?.destroy === "function") {
        try {
          probe.destroy();
        } catch (_) {}
      }
      probeHost.innerHTML = "";
      resolve(renderVersion === detailRenderVersion && isAvailable);
    };

    try {
      probe = new window.mapkit.LookAround(probeHost, location, {
        showsDialogControl: false,
      });
      probe.addEventListener?.("load", () => finish(true));
      probe.addEventListener?.("error", () => finish(false));
      probe.addEventListener?.("readystatechange", () => {
        if (probe?.readyState === "complete") {
          finish(true);
          return;
        }
        if (probe?.readyState === "error") {
          finish(false);
        }
      });
      waitForDelay(5000).then(() => finish(false));
    } catch (_) {
      finish(false);
    }
  });
}

async function mountDetailLookAround(location, renderVersion) {
  $detailLookAroundCard.hidden = false;
  await waitForNextFrame();
  if (renderVersion !== detailRenderVersion) return false;

  try {
    if (typeof window.mapkit?.LookAroundPreview !== "function") {
      $detailLookAroundCard.hidden = true;
      return false;
    }
    activeAppleLookAround = new window.mapkit.LookAroundPreview(
      $detailLookAroundViewport,
      location,
    );
    return true;
  } catch (_) {
    $detailLookAroundCard.hidden = true;
    $detailLookAroundViewport.innerHTML = "";
    activeAppleLookAround = null;
    return false;
  }
}

async function renderDetailAppleMaps(f, renderVersion) {
  clearDetailApplePanels();

  if (!f || (f.lat == null && !normalizeApplePlaceId(f.placeId ?? f.placeID))) {
    return;
  }

  const mapsHref = buildAppleMapsHref(f);
  if ($detailAppleOpenBtn) {
    $detailAppleOpenBtn.hidden = false;
  }
  setDetailOptionAction($detailAppleOpenBtn, mapsHref, true);

  if (
    typeof window.mapkit?.LookAround !== "function" ||
    typeof window.mapkit?.LookAroundPreview !== "function" ||
    !$detailLookAroundViewport
  ) {
    return;
  }

  let place = null;
  try {
    place = await getFestivalApplePlace(f);
  } catch (_) {}
  if (renderVersion !== detailRenderVersion) return;

  const lookAroundCandidates = getLookAroundLocationCandidates(f, place);
  for (const candidate of lookAroundCandidates) {
    const isAvailable = await probeLookAroundAvailability(
      candidate,
      renderVersion,
    );
    if (renderVersion !== detailRenderVersion) return;
    if (!isAvailable) continue;

    const didMount = await mountDetailLookAround(candidate, renderVersion);
    if (renderVersion !== detailRenderVersion) return;
    if (didMount) break;
  }
}

async function renderDetailWeather(f, renderVersion) {
  $detailWeatherRows.innerHTML = "";
  resetDetailWeatherToggle();

  if (!f || f.lat == null || f.lng == null) {
    renderWeatherStatus("");
    $detailWeatherCard.hidden = true;
    return;
  }

  $detailWeatherCard.hidden = false;
  renderWeatherStatus("Loading forecast...");

  try {
    const weather = await getWeatherForecast(f.lat, f.lng);
    // A newer selection may have rendered while this request was in flight.
    if (renderVersion !== detailRenderVersion) return;
    renderWeatherStatus("");

    if (!Array.isArray(weather?.days) || weather.days.length === 0) {
      if (!$detailWeatherStatus.textContent) {
        renderWeatherStatus("Forecast unavailable.");
      }
      syncDetailWeatherToggle(0);
      return;
    }

    $detailWeatherRows.innerHTML = "";
    for (const [index, day] of weather.days.entries()) {
      const row = document.createElement("div");
      row.className = "detailWeatherRow";
      const isExpandableRow = index === 0 && weather.days.length > 1;
      if (isExpandableRow) {
        row.classList.add("is-expandable");
        row.setAttribute("role", "button");
        row.setAttribute("tabindex", "0");
        row.setAttribute("aria-controls", "detailWeatherRows");
        const toggleForecastExpansion = () => {
          isDetailWeatherExpanded = !isDetailWeatherExpanded;
          syncDetailWeatherToggle($detailWeatherRows.childElementCount);
        };
        row.addEventListener("click", toggleForecastExpansion);
        row.addEventListener("keydown", (event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          toggleForecastExpansion();
        });
      }

      const iconWrap = document.createElement("span");
      iconWrap.className = "detailWeatherIconWrap";

      const icon = document.createElement("span");
      icon.className = "detailWeatherIcon";
      icon.setAttribute("aria-hidden", "true");
      icon.innerHTML = getWeatherIconSvg(day.icon);
      iconWrap.append(icon);

      if (
        typeof day.precipChancePercent === "number" &&
        Number.isFinite(day.precipChancePercent) &&
        day.precipChancePercent > 0
      ) {
        row.classList.add("has-precip");
        const precipChance = document.createElement("span");
        precipChance.className = "detailWeatherPrecip";
        precipChance.textContent = `${Math.round(day.precipChancePercent)}%`;
        iconWrap.append(precipChance);
      }

      const main = document.createElement("div");
      main.className = "detailWeatherMain";

      const dayLabel = document.createElement("p");
      dayLabel.className = "detailWeatherDay";
      const dayLabelText = document.createElement("span");
      dayLabelText.className = "detailWeatherDayText";
      dayLabelText.textContent = day.dayLabel;
      dayLabel.append(dayLabelText);

      if (day.dateLabel) {
        const dayDateDivider = document.createElement("span");
        dayDateDivider.className = "detailWeatherDayDivider";
        dayDateDivider.textContent = "\u00B7";

        const dayDateLabel = document.createElement("span");
        dayDateLabel.className = "detailWeatherDate";
        dayDateLabel.textContent = day.dateLabel;

        dayLabel.append(dayDateDivider, dayDateLabel);
      }
      main.append(dayLabel);

      const temps = document.createElement("p");
      temps.className = "detailWeatherTemps";
      const tempHigh = document.createElement("span");
      tempHigh.className = "detailWeatherTempHigh";
      tempHigh.textContent = day.tempHigh;

      const tempDivider = document.createElement("span");
      tempDivider.className = "detailWeatherTempDivider";
      tempDivider.textContent = " / ";

      const tempLow = document.createElement("span");
      tempLow.className = "detailWeatherTempLow";
      tempLow.textContent = day.tempLow;

      temps.append(tempHigh, tempDivider, tempLow);
      row.append(iconWrap, main, temps);

      if (isExpandableRow) {
        const toggleIcon = document.createElement("span");
        toggleIcon.className = "detailWeatherToggle";
        toggleIcon.setAttribute("aria-hidden", "true");
        toggleIcon.innerHTML = `
          <span class="detailWeatherToggleIcon" aria-hidden="true">
            ${getLucideIconMarkup("chevron-right")}
          </span>
        `;
        row.append(toggleIcon);
      }

      $detailWeatherRows.appendChild(row);
    }
    syncDetailWeatherToggle(weather.days.length);
    refreshLucideIcons();
  } catch (error) {
    // Same stale-guard for error responses from in-flight requests.
    if (renderVersion !== detailRenderVersion) return;

    $detailWeatherRows.innerHTML = "";
    syncDetailWeatherToggle(0);
    if (error?.code === "missing_token") {
      renderWeatherStatus(
        "Weather unavailable. Set WEATHER_API_URL (recommended) or WEATHERKIT_TOKEN in config.js.",
      );
      return;
    }

    if (error?.status === 401 || error?.status === 403) {
      if (error?.source === "proxy") {
        renderWeatherStatus(
          "Weather unavailable. Weather proxy is not authorized with WeatherKit.",
        );
      } else {
        renderWeatherStatus(
          "Weather unavailable. WeatherKit token is not authorized for this origin.",
        );
      }
      return;
    }

    if (error?.status === 429) {
      renderWeatherStatus("Weather unavailable right now due to rate limits.");
      return;
    }

    renderWeatherStatus("Weather unavailable right now.");
  }
}

function getResourceIconSvg(type) {
  if (type === "camp") {
    return getLucideIconMarkup("tent");
  }
  if (type === "tickets") {
    return getLucideIconMarkup("ticket");
  }
  if (type === "lostFound") {
    return getLucideIconMarkup("shield-question-mark");
  }
  return getLucideIconMarkup("map");
}

function checkImageAssetExists(url) {
  if (!url) return Promise.resolve(false);
  if (resourceAssetExistsCache.has(url))
    return resourceAssetExistsCache.get(url);

  const probe = new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = url;
  });

  resourceAssetExistsCache.set(url, probe);
  return probe;
}

async function renderDetailResources(f, renderVersion) {
  const resourceEntries = getResourceEntries(f);
  if (resourceEntries.length === 0) {
    $detailResources.innerHTML = "";
    $detailResourcesCard.hidden = true;
    return;
  }

  const exists = await Promise.all(
    resourceEntries.map((item) =>
      item.probeImage
        ? checkImageAssetExists(item.href)
        : Promise.resolve(true),
    ),
  );
  // Ignore async results if detail panel has moved on to another festival.
  if (renderVersion !== detailRenderVersion) return;

  $detailResources.innerHTML = "";

  for (let i = 0; i < resourceEntries.length; i++) {
    if (!exists[i]) continue;
    const resource = resourceEntries[i];
    const link = document.createElement("a");
    link.className = "detailResourceBtn";
    link.href = resource.href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.setAttribute("aria-label", resource.label);
    link.innerHTML = `
      <span class="detailResourceIcon">${getResourceIconSvg(resource.type)}</span>
      <span class="detailResourceLabel">${resource.label}</span>
      <span class="detailResourceChevron" aria-hidden="true">${getLucideIconMarkup("chevron-right")}</span>
    `;
    $detailResources.appendChild(link);
  }

  $detailResourcesCard.hidden = $detailResources.childElementCount === 0;
  refreshLucideIcons();
}

/** @param {Festival|null} f */
function updateDetailPanel(f) {
  // Every render attempt gets a new version to guard async weather/resource updates.
  const renderVersion = ++detailRenderVersion;
  selectedFestival = f ?? null;
  if (!f) {
    detailEditExpanded = false;
    closeDetailOptionsMenu();
    $detailWeatherRows.innerHTML = "";
    $detailWeatherStatus.textContent = "";
    $detailWeatherStatus.hidden = true;
    resetDetailWeatherToggle();
    $detailWeatherCard.hidden = true;
    clearDetailApplePanels();
    $detailResources.innerHTML = "";
    $detailResourcesCard.hidden = true;
    $detailMetaStatusValue.textContent = "";
    $detailMetaStatusValue.classList.remove("is-active", "is-discontinued");
    $detailMetaEstablishedValue.textContent = "";
    $detailMetaAttendanceValue.textContent = "";
    $detailLastUpdated.textContent = "";
    $detailLastUpdated.hidden = true;
    for (const item of $detailMetaItems) {
      item.hidden = true;
      item.classList.remove("has-visible-predecessor");
    }
    $detailHeaderTitle.textContent = "";
    setDetailHeaderTitleProgress(0);
    $detailMetaRow.hidden = true;
    $detailSidebar.hidden = true;
    resetDetailEditForm();
    setDetailEditNotice("", "default");
    syncDetailEditUi();
    syncMobileDetailSheetState(false);
    return;
  }

  detailEditExpanded = false;
  closeDetailOptionsMenu();
  populateDetailEditForm(f);
  setDetailEditStatus("", "default");
  setDetailEditNotice("", "default");
  syncDetailEditUi();

  setImageWithFallback($detailHeroLogo, f.logoAssetUrl);
  setImageWithFallback($detailHeaderLogo, f.logoAssetUrl);
  const detailTitleText = f.name ?? "Untitled";
  $detailTitle.textContent = detailTitleText;
  $detailHeaderTitle.textContent = detailTitleText;

  const establishedYear = getEstablishedYear(f.established);
  const statusText = String(f.status ?? "").trim();
  $detailMetaStatusValue.classList.remove("is-active", "is-discontinued");

  if (statusText) {
    $detailMetaStatusValue.textContent = statusText;
    $detailMetaStatusItem.hidden = false;
    const normalizedStatus = statusText.toLowerCase();
    if (normalizedStatus === "active") {
      $detailMetaStatusValue.classList.add("is-active");
    } else if (normalizedStatus === "discontinued") {
      $detailMetaStatusValue.classList.add("is-discontinued");
    }
  } else {
    $detailMetaStatusValue.textContent = "";
    $detailMetaStatusItem.hidden = true;
  }

  if (establishedYear) {
    $detailMetaEstablishedValue.textContent = String(establishedYear);
    $detailMetaEstablishedItem.hidden = false;
  } else {
    $detailMetaEstablishedValue.textContent = "";
    $detailMetaEstablishedItem.hidden = true;
  }

  const attendance = formatAttendance(f.attendance);
  if (attendance) {
    $detailMetaAttendanceValue.textContent = attendance;
    $detailMetaAttendanceItem.hidden = false;
  } else {
    $detailMetaAttendanceValue.textContent = "";
    $detailMetaAttendanceItem.hidden = true;
  }

  for (const item of $detailMetaItems) {
    const valueEl = item.querySelector(".detailMetaValue");
    if (!valueEl) continue;
    item.hidden = !String(valueEl.textContent ?? "").trim();
    item.classList.remove("has-visible-predecessor");
  }

  let hasVisibleMetaItem = false;
  for (const item of $detailMetaItems) {
    if (item.hidden) continue;
    if (hasVisibleMetaItem) {
      item.classList.add("has-visible-predecessor");
    }
    hasVisibleMetaItem = true;
  }
  $detailMetaRow.hidden = $detailMetaItems.every((item) => item.hidden);

  const dateRange = formatDateRange(f);
  $detailDateValue.textContent = dateRange;
  $detailTimeValue.textContent = formatTimeRange(f);

  $detailWeatherRows.innerHTML = "";
  $detailWeatherStatus.textContent = "";
  $detailWeatherStatus.hidden = true;
  resetDetailWeatherToggle();
  $detailWeatherCard.hidden = true;
  clearDetailApplePanels();

  const cityState = [f.city, f.state].filter(Boolean).join(", ");
  const line2 = [cityState, f.zip].filter(Boolean).join(" ").trim();
  $detailAddressLine1.textContent = f.address || "Address unavailable";
  $detailAddressLine2.textContent = line2 || "Location unavailable";
  $detailAddressLine3.textContent = "United States";

  const aboutText = f.description?.trim() || "";
  if (aboutText) {
    $detailDesc.textContent = aboutText;
    $detailDescriptionCard.hidden = false;
  } else {
    $detailDesc.textContent = "";
    $detailDescriptionCard.hidden = true;
  }

  const lastUpdatedText = formatLastUpdated(f.modified);
  if (lastUpdatedText) {
    $detailLastUpdated.textContent = lastUpdatedText;
    $detailLastUpdated.hidden = false;
  } else {
    $detailLastUpdated.textContent = "";
    $detailLastUpdated.hidden = true;
  }

  const telValue = String(f.phone ?? "").replace(/[^\d+]/g, "");
  const callHref = telValue ? `tel:${telValue}` : null;
  const directionsHref = buildDirectionsHref(f);
  const websiteHref = f.website || null;

  setDetailActionLink($detailActionCall, callHref, false);
  setDetailActionLink($detailActionDirections, directionsHref, true);
  setDetailActionLink($detailAddressOpenBtn, directionsHref, true);
  setDetailActionLink($detailActionWebsite, websiteHref, true);

  const socials = getSocialEntries(f);
  $detailSocials.innerHTML = "";
  if (socials.length > 0) {
    for (const social of socials) {
      const a = document.createElement("a");
      a.className = "detailSocialBtn";
      a.href = social.href;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.setAttribute("aria-label", social.label);
      a.title = social.label;
      a.innerHTML = `
        <span class="detailSocialIcon" aria-hidden="true">${getSocialIconSvg(social.platform)}</span>
      `;
      $detailSocials.appendChild(a);
    }
    $detailSocialCard.hidden = false;
    refreshLucideIcons();
  } else {
    $detailSocialCard.hidden = true;
  }

  $detailResources.innerHTML = "";
  $detailResourcesCard.hidden = true;
  renderDetailWeather(f, renderVersion);
  renderDetailAppleMaps(f, renderVersion);
  renderDetailResources(f, renderVersion);
  $detailSidebar.hidden = false;
  syncDetailEditUi();
  syncMobileDetailSheetState(true);
  queueDetailHeaderTitleSync();
}

// ---------- Map ----------
function makeMarker(f) {
  const coord = new mapkit.Coordinate(f.lat, f.lng);
  const statusText = String(f?.status ?? "")
    .trim()
    .toLowerCase();
  const isActiveFestival = statusText === "active";
  const crownGlyphImage = {
    1: "/assets/images/crown.png",
    2: "/assets/images/crown.png",
    3: "/assets/images/crown.png",
  };

  const marker = new mapkit.MarkerAnnotation(coord, {
    title: f.name,
    subtitle: f.subtitle,
    glyphImage: crownGlyphImage,
    selectedGlyphImage: crownGlyphImage,
    ...(isActiveFestival
      ? {
          color: "#34c759",
          selectedColor: "#34c759",
        }
      : {}),
  });

  // clustering
  marker.clusteringIdentifier = "festival";

  marker.data = f;
  return marker;
}

// ---------- Main ----------
async function main() {
  applyStoredUiSettings();
  refreshLucideIcons();
  await initializeAuth();
  await waitForMapKit();

  const map = new mapkit.Map("map", {
    showsCompass: getMapFeatureVisibility("Visible"),
    showsZoomControl: true,
    showsUserLocationControl: false,
  });

  const mapTypes = mapkit?.Map?.MapTypes ?? null;
  const mapTypeByStyle = {
    standard: mapTypes?.Standard ?? "standard",
    hybrid: mapTypes?.Hybrid ?? "hybrid",
    satellite: mapTypes?.Satellite ?? "satellite",
  };

  function getMapStyleForType(type) {
    if (type === mapTypeByStyle.hybrid || normalize(type) === "hybrid")
      return "hybrid";
    if (type === mapTypeByStyle.satellite || normalize(type) === "satellite")
      return "satellite";
    return "standard";
  }

  function syncMobileMapStyleButtonState() {
    if (!$mobileMapStyleBtn) return;
    const currentStyle = getMapStyleForType(map.mapType);
    const iconName = currentStyle === "hybrid" ? "layers-3" : "map";
    $mobileMapStyleBtn.classList.remove("is-active");
    $mobileMapStyleBtn.innerHTML = getLucideIconMarkup(iconName);
    refreshLucideIcons();
  }

  function getMobileLocationIconMarkup(isTracking) {
    if (isTracking) {
      return `
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path fill="currentColor" d="M3 11.5 21 3l-8.5 18-1.95-7.55z"></path>
        </svg>
      `;
    }
    return `
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="M3 11.5 21 3l-8.5 18-1.95-7.55z"></path>
      </svg>
    `;
  }

  function syncMobileMapButtonState() {
    if (!$mobileUserLocationBtn) return;
    const tracking = !!map.tracksUserLocation;
    $mobileUserLocationBtn.innerHTML = getMobileLocationIconMarkup(tracking);
    $mobileUserLocationBtn.setAttribute(
      "aria-pressed",
      tracking ? "true" : "false",
    );
  }

  syncMapChromeForViewport = () => {
    const isAtFullHeight = mobileSheetState === "full";
    const isMobileDetailOpen =
      isMobileViewport() &&
      document.body.classList.contains("mobile-detail-open");
    const hideMapControlsOnMobile =
      isMobileViewport() && (isAtFullHeight || isMobileDetailOpen);

    if ($mobileMapControls) {
      $mobileMapControls.hidden = hideMapControlsOnMobile;
    }

    try {
      map.showsMapTypeControl = false;
      map.showsUserLocationControl = false;
    } catch (_) {}

    // Controls can be re-added during internal relayout; enforce hidden state once more.
    setTimeout(() => {
      try {
        map.showsMapTypeControl = false;
        map.showsUserLocationControl = false;
      } catch (_) {}
    }, 120);

    syncMobileMapButtonState();
    syncMobileMapStyleButtonState();
  };

  if ($mobileMapStyleBtn) {
    $mobileMapStyleBtn.addEventListener("click", () => {
      const currentStyle = getMapStyleForType(map.mapType);
      map.mapType =
        currentStyle === "hybrid"
          ? mapTypeByStyle.standard
          : mapTypeByStyle.hybrid;
      syncMobileMapStyleButtonState();
    });
  }

  if ($mobileUserLocationBtn) {
    $mobileUserLocationBtn.addEventListener("click", () => {
      try {
        map.showsUserLocation = true;
        map.tracksUserLocation = !map.tracksUserLocation;
      } catch (_) {}
      syncMobileMapButtonState();
    });
  }

  syncMapChromeForViewport();
  activeMap = map;
  applyThemePreference();

  const allFestivals = await loadFestivals();

  // Create annotations + lookup
  const annotations = allFestivals.map(makeMarker);
  const byId = new Map();
  for (const a of annotations) {
    if (a?.data?.id != null) byId.set(String(a.data.id), a);
  }

  map.addAnnotations(annotations);
  map.showItems(annotations, {
    animate: false,
    padding: getMapPadding(60, 60, 60, 60),
  });

  let selectedAnnotation = null;
  let pendingMapSelectionTimer = null;

  function clearPendingMapSelection() {
    if (!pendingMapSelectionTimer) return;
    clearTimeout(pendingMapSelectionTimer);
    pendingMapSelectionTimer = null;
  }

  function clearFestivalSelection() {
    clearPendingMapSelection();
    selectedFestivalId = null;
    updateDetailPanel(null);
    rerender();

    if (selectedAnnotation) {
      try {
        map.deselectAnnotation(selectedAnnotation);
      } catch (_) {}
    }
    selectedAnnotation = null;
  }

  function selectFestival(f, options = {}) {
    if (!f) return;
    const { zoomToFestival = false, annotation = null } = options;
    const ann = annotation ?? byId.get(String(f.id)) ?? null;
    clearPendingMapSelection();

    selectedFestivalId = f.id;
    updateDetailPanel(f);
    rerender();

    if (!ann) return;

    if (selectedAnnotation && selectedAnnotation !== ann) {
      try {
        map.deselectAnnotation(selectedAnnotation);
      } catch (_) {}
    }

    selectedAnnotation = ann;
    if (zoomToFestival) {
      map.showItems([ann], {
        animate: true,
        padding: getMapPadding(90, 90, 90, 90),
      });
    }

    if (!annotation) {
      const applyMapSelection = () => {
        try {
          map.selectAnnotation(ann);
        } catch (_) {}
      };

      if (zoomToFestival) {
        // Delay selection slightly so camera animation finishes first.
        pendingMapSelectionTimer = setTimeout(() => {
          pendingMapSelectionTimer = null;
          applyMapSelection();
        }, 260);
      } else {
        applyMapSelection();
      }
    }
  }

  $detailCloseBtn.addEventListener("click", clearFestivalSelection);

  // Clicking a cluster zooms in to expand
  map.addEventListener("select", (event) => {
    const a = event.annotation;
    if (!a) return;

    if (Array.isArray(a.memberAnnotations) && a.memberAnnotations.length > 1) {
      map.showItems(a.memberAnnotations, {
        animate: true,
        padding: getMapPadding(60, 60, 60, 60),
      });
      map.deselectAnnotation(a);
      return;
    }

    const festivalId = a?.data?.id;
    if (festivalId == null || !byId.has(String(festivalId))) {
      // Ignore non-festival annotations (for example user location).
      return;
    }

    selectFestival(a.data, { annotation: a });
  });

  function focusFestival(f) {
    selectFestival(f, { zoomToFestival: true });
  }

  function getFilteredAndSorted() {
    const q = normalize($search.value).trim();
    const groupMode = $group.value;
    const sortMode = $sort.value;

    const filtered = !q
      ? allFestivals
      : allFestivals.filter((f) => {
          const hay =
            `${f.name ?? ""} ${f.city ?? ""} ${f.state ?? ""} ${f.stateName ?? ""} ${f.status ?? ""}`.toLowerCase();
          return hay.includes(q);
        });

    const sorted = sortFestivals(filtered, sortMode);

    return { items: sorted, groupMode };
  }

  function rerender() {
    const { items, groupMode } = getFilteredAndSorted();
    renderListGrouped(items, groupMode, focusFestival);
    if (isMobileViewport()) {
      setMobileSheetState(mobileSheetState, { animate: false });
    }
  }

  // Initial render
  rerender();
  syncOptionsMenuState();
  updateSearchClearVisibility();
  updateDetailPanel(null);
  syncMobileModeClasses();

  // Controls
  $search.addEventListener("input", () => {
    updateSearchClearVisibility();
    rerender();
  });
  $group.addEventListener("change", () => {
    writeStoredSetting(SETTINGS_STORAGE_KEYS.group, $group.value);
    syncOptionsMenuState();
    closeOptionsMenu();
    rerender();
  });
  $sort.addEventListener("change", () => {
    writeStoredSetting(SETTINGS_STORAGE_KEYS.sort, $sort.value);
    syncOptionsMenuState();
    closeOptionsMenu();
    rerender();
  });
  $daysUntilToggleRow.addEventListener("click", () => {
    showUpcomingDaysInList = !showUpcomingDaysInList;
    writeStoredSetting(
      SETTINGS_STORAGE_KEYS.showUpcomingDaysInList,
      showUpcomingDaysInList,
    );
    syncOptionsMenuState();
    closeOptionsMenu();
    rerender();
  });
}

main().catch((err) => {
  console.error(err);
  document.body.innerHTML = `<pre style="padding:16px;white-space:pre-wrap">Error:\n${err?.message || err}</pre>`;
});
