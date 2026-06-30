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
  cloudFull: "M7 18h8.9a3.9 3.9 0 0 0 .4-7.8 5.2 5.2 0 0 0-9.8.8A3.2 3.2 0 0 0 7 18Z",
  cloudCompact:
    "M7.2 18h8.5a3.7 3.7 0 0 0 .3-7.4 4.8 4.8 0 0 0-8.9.7A3.1 3.1 0 0 0 7.2 18Z",
  cloudLow: "M7.1 15.5h8.8a3.9 3.9 0 0 0 .4-7.8 5.2 5.2 0 0 0-9.8.8 3.2 3.2 0 0 0 .6 7Z",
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

function getSocialIconSvg(platform) {
  const paths = {
    facebook:
      '<path fill="currentColor" stroke="none" d="M13.7 21v-8h2.7l.4-3.1h-3.1v-2c0-.9.3-1.5 1.6-1.5H17V3.6c-.8-.1-1.6-.2-2.4-.2-2.4 0-4.1 1.5-4.1 4.2v2.3H7.8V13h2.7v8h3.2Z"></path>',
    instagram:
      '<rect x="3.5" y="3.5" width="17" height="17" rx="5"></rect><circle cx="12" cy="12" r="4"></circle><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"></circle>',
    twitter:
      '<path fill="currentColor" stroke="none" d="M23.4 4.8c-.8.4-1.7.6-2.6.7a4.5 4.5 0 0 0 2-2.5c-.9.5-1.9.9-2.9 1.1A4.5 4.5 0 0 0 12.1 7c0 .4 0 .7.1 1A12.8 12.8 0 0 1 3 3.3a4.5 4.5 0 0 0 1.4 6 4.4 4.4 0 0 1-2-.6v.1c0 2.2 1.6 4 3.6 4.4a4.6 4.6 0 0 1-2 .1 4.5 4.5 0 0 0 4.2 3.1A9 9 0 0 1 2.6 18c-.4 0-.7 0-1.1-.1A12.7 12.7 0 0 0 8.4 20c8.3 0 12.8-6.8 12.8-12.8v-.6c.9-.6 1.6-1.4 2.2-2.3v.5Z"></path>',
    youtube:
      '<path d="M21.6 7.2a2.7 2.7 0 0 0-1.9-1.9C18 4.8 12 4.8 12 4.8s-6 0-7.7.5a2.7 2.7 0 0 0-1.9 1.9A28 28 0 0 0 2 12a28 28 0 0 0 .4 4.8 2.7 2.7 0 0 0 1.9 1.9c1.7.5 7.7.5 7.7.5s6 0 7.7-.5a2.7 2.7 0 0 0 1.9-1.9A28 28 0 0 0 22 12a28 28 0 0 0-.4-4.8Z"></path><path d="m10 15 5-3-5-3v6Z"></path>',
  };
  const icon = paths[platform] ?? paths.twitter;

  return `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>`;
}

function getResourceIconSvg(type) {
  if (type === "camp") {
    return getLucideIconMarkup("tent");
  }
  if (type === "tickets") {
    return getLucideIconMarkup("ticket");
  }
  if (type === "lostAndFound") {
    return getLucideIconMarkup("shield-question-mark");
  }
  return getLucideIconMarkup("map");
}

export { getLucideIconMarkup, getResourceIconSvg, getSocialIconSvg, getWeatherIconSvg };
