import { getFestivalBadgeLogoUrl } from "./badges.js";
import { getFestivalAssetUrl, setImageWithFallback } from "../lib/festival-utils.js";

const MEDAL_ASSETS = new Map([
  ["1", "badges/texas-enamel-v1.png"],
  ["2", "badges/sherwood-enamel-v1.png"],
  ["6", "badges/new-braunfels-enamel-v1.png"],
]);

export function createFestivalBadgeMedallion(
  badge,
  variant = "mini",
  festivals = new Map(),
) {
  const medallion = document.createElement("span");
  medallion.className = `festivalBadgeMedallion festivalBadgeMedallion--${variant}`;
  medallion.innerHTML = `
    <span class="festivalBadgeMedallionInner" aria-hidden="true">
      <span class="festivalBadgeBevel"></span>
      <span class="festivalBadgeEnamel"></span>
      <img class="festivalBadgeLogo" alt="" decoding="async" draggable="false" />
    </span>`;
  const logo = medallion.querySelector("img");
  const artwork = MEDAL_ASSETS.get(String(badge.festivalId));
  if (artwork) {
    const original = getFestivalAssetUrl({ badgeKey: artwork }, "badge");
    const source = new URL(original);
    const width = variant === "mini" ? 276 : 780;
    source.pathname = `/cdn-cgi/image/width=${width},format=auto,onerror=redirect${source.pathname}`;
    const inner = medallion.firstElementChild;
    inner.classList.add("festivalBadgeMedallionInner--artwork");
    logo.onerror = () => {
      inner.classList.remove("festivalBadgeMedallionInner--artwork");
      setImageWithFallback(logo, getFestivalBadgeLogoUrl(badge, festivals));
    };
    logo.src = source.href;
  } else {
    setImageWithFallback(logo, getFestivalBadgeLogoUrl(badge, festivals));
  }
  return medallion;
}

export function renderBadgeAttendance(container, summary, badge) {
  const years = badge.attendanceYears;
  summary.textContent = `${years.length} ${years.length === 1 ? "year" : "years"} attended`;
  summary.hidden = false;
  container.replaceChildren();
  const date = document.createElement("p");
  date.className = "badgeDetailCheckInDate";
  date.setAttribute("aria-live", "polite");
  const buttons = years.map((year) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "badgeDetailYearChip";
    button.textContent = String(year);
    button.setAttribute("aria-label", `View ${year} check-in date`);
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => {
      for (const item of buttons)
        item.setAttribute("aria-pressed", String(item === button));
      const checkIn = badge.checkIns?.find(
        (item) => Number(item.attendanceYear) === Number(year),
      );
      const localDate = checkIn?.checkedInLocalDate;
      const checkedInAt = new Date(
        localDate ? `${localDate}T12:00:00Z` : (checkIn?.checkedInAt ?? ""),
      );
      date.textContent = Number.isNaN(checkedInAt.getTime())
        ? `${year}: Check-in date unavailable.`
        : `Checked in ${new Intl.DateTimeFormat(undefined, {
            month: "long",
            day: "numeric",
            year: "numeric",
            timeZone: "UTC",
          }).format(checkedInAt)}${localDate ? "" : " (UTC)"}`;
    });
    return button;
  });
  container.append(...buttons, date);
  buttons[0]?.click();
}
