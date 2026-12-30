import { meetupRpc } from "./meetups.js";

export const guildCrests = new Set(["oak", "crown", "stag", "rose", "moon", "sun"]);
// These semantic IDs are shared with the native and web renderers. Never
// accept arbitrary colors, CSS, symbols, URLs, or user-supplied artwork.
export const guildEmblemColors = new Set(["forest", "gold", "russet", "crimson", "indigo", "amber", "ocean", "slate"]);
export const guildEmblemShapes = new Set(["shield", "circle", "hexagon"]);
const legacyEmblemColors = Object.freeze({ oak: "forest", crown: "gold", stag: "russet", rose: "crimson", moon: "indigo", sun: "amber" });
export function projectGuildEmblem(value) {
  if (!guildCrests.has(value?.crest)) return null;
  const { crest, emblemColor, emblemShape } = value;
  if (!Object.hasOwn(value, "emblemColor") && !Object.hasOwn(value, "emblemShape")) {
    return { crest, emblemColor: legacyEmblemColors[crest], emblemShape: "shield" };
  }
  return guildEmblemColors.has(emblemColor) && guildEmblemShapes.has(emblemShape)
    ? { crest, emblemColor, emblemShape } : null;
}
export const validGuildTag = value => typeof value === "string" && /^[A-Za-z][A-Za-z0-9]{2,5}$/.test(value) && !/[^A-Za-z0-9]/.test(value);
export function projectGuildBadge(value) {
  const emblem = projectGuildEmblem(value);
  return validGuildTag(value?.tag) && value.tag === value.tag.toUpperCase() && emblem
    ? { tag: value.tag, ...emblem } : null;
}
export async function enrichFriendGuildBadges(env, actor, people) {
  // Only accepted friends on the existing card/list surface are candidates.
  // Database independently verifies that relationship and current consent.
  const targets = people.filter(person => person.status === "friend").map(person => person.id);
  if (!targets.length || targets.length > 500) return;
  try {
    const badges = await meetupRpc(env, "renfo_guild_badges", { actor, targets });
    for (const person of people) {
      if (person.status !== "friend") continue;
      const badge = projectGuildBadge(badges?.[person.id]);
      if (badge) person.guildBadge = badge;
    }
  } catch {
    // Optional profile affiliation fails closed, not the existing Friends UI.
  }
}
