import { getIconMarkup } from "./app-icons";

const WEATHER_NAMES = new Set([
  "sun",
  "moon",
  "cloud",
  "cloud-sun",
  "cloud-moon",
  "cloud-rain",
  "cloud-lightning",
  "cloud-fog",
  "wind",
  "snowflake",
]);
function getWeatherIconSvg(name) {
  const normalized = String(name ?? "")
    .trim()
    .toLowerCase();
  const key = WEATHER_NAMES.has(normalized) ? normalized : "cloud";
  return getIconMarkup(key, "duotone", "weatherIconSvg weatherIconSvg--" + key);
}

function getSocialIconSvg(platform) {
  const paths = {
    facebook:
      '<path fill="currentColor" stroke="none" d="M13.7 21v-8h2.7l.4-3.1h-3.1v-2c0-.9.3-1.5 1.6-1.5H17V3.6c-.8-.1-1.6-.2-2.4-.2-2.4 0-4.1 1.5-4.1 4.2v2.3H7.8V13h2.7v8h3.2Z"></path>',
    instagram:
      '<path fill="currentColor" fill-rule="evenodd" stroke="none" d="M7.5 2h9A5.5 5.5 0 0 1 22 7.5v9a5.5 5.5 0 0 1-5.5 5.5h-9A5.5 5.5 0 0 1 2 16.5v-9A5.5 5.5 0 0 1 7.5 2Zm0 2.2a3.3 3.3 0 0 0-3.3 3.3v9a3.3 3.3 0 0 0 3.3 3.3h9a3.3 3.3 0 0 0 3.3-3.3v-9a3.3 3.3 0 0 0-3.3-3.3h-9ZM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 2.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6Zm5.4-3.6a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4Z"></path>',
    twitter:
      '<path fill="currentColor" fill-rule="evenodd" stroke="none" transform="translate(12 12) scale(.82) translate(-12 -12)" d="M18.9 1.2h3.7l-8 9.2L24 22.8h-7.4l-5.8-7.6-6.6 7.6H.5L9.1 13 0 1.2h7.6l5.2 6.9 6.1-6.9Zm-1.3 19.4h2L6.5 3.2H4.3l13.3 17.4Z"></path>',
    youtube:
      '<path fill="currentColor" fill-rule="evenodd" stroke="none" d="M7 5h10a5 5 0 0 1 5 5v4a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5v-4a5 5 0 0 1 5-5Zm3 3.6v6.8l5.8-3.4L10 8.6Z"></path>',
  };
  const icon = paths[platform] ?? paths.twitter;

  return `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>`;
}

function getResourceIconSvg(type) {
  if (type === "camp") {
    return getIconMarkup("tent");
  }
  if (type === "tickets") {
    return getIconMarkup("ticket");
  }
  if (type === "lostAndFound") {
    return getIconMarkup("shield-question-mark");
  }
  return getIconMarkup("map");
}

export { getIconMarkup, getResourceIconSvg, getSocialIconSvg, getWeatherIconSvg };
