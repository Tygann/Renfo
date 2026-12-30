// Display-only mirror of the API icon allowlist. Never render arbitrary URLs or SVG.
export const scheduleIcons = [
  "calendar-days",
  "beer",
  "anchor",
  "shield",
  "crown",
  "sparkles",
  "tree-pine",
  "music",
  "tent",
  "swords",
  "ghost",
  "flag",
];
export function scheduleIconName(value) {
  return scheduleIcons.includes(value) ? value : "calendar-days";
}

// Presentation-only mapping: retain API and editor icon IDs, plus explicit theme artwork.
export function scheduleDisplayIconName(value) {
  const name = scheduleIconName(value);
  return name === "calendar-days" ? "schedule-calendar" : name;
}
