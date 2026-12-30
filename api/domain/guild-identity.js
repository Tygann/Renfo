import { meetupRpc } from "./meetups.js";

export const guildCrests = new Set(["oak", "crown", "stag", "rose", "moon", "sun"]);
export const validGuildTag = value => typeof value === "string" && /^[A-Za-z][A-Za-z0-9]{2,5}$/.test(value) && !/[^A-Za-z0-9]/.test(value);
export function projectGuildBadge(value) {
  return validGuildTag(value?.tag) && value.tag === value.tag.toUpperCase() && guildCrests.has(value.crest)
    ? { tag: value.tag, crest: value.crest } : null;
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
