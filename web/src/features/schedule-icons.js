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
