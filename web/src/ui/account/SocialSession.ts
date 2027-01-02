// Only user-entered drafts and explicit mutation receipts belong here. Never
// retain server rows, account credentials, live location coordinates or location grants.
// Explicit, manually entered guild-event meeting points may be part of an event draft or retry receipt.
export class SocialSession {
  readonly drafts = new Map<string, unknown>();
  constructor(readonly owner: string) {}
  read<T>(key: string): T | null {
    return (this.drafts.get(key) as T | undefined) ?? null;
  }
  write<T>(key: string, value: T | null) {
    if (!isSocialSessionCurrent(this)) return;
    if (value === null) this.drafts.delete(key);
    else this.drafts.set(key, structuredClone(value));
  }
  clear(prefix: string) {
    for (const key of this.drafts.keys())
      if (key.startsWith(prefix)) this.drafts.delete(key);
  }
}
let current: SocialSession | null = null;
export function syncSocialSession(owner: string | null) {
  if (current?.owner === owner) return;
  current?.drafts.clear();
  current = owner ? new SocialSession(owner) : null;
}
export function socialSession(owner: string) {
  return current?.owner === owner ? current : null;
}
export function isSocialSessionCurrent(scope: SocialSession | null) {
  return !!scope && current === scope;
}
export const guildScope = (id: string) => `guild:${id}:`;
export function clearGuildSession(scope: SocialSession | null, guildId: string) {
  scope?.clear(guildScope(guildId));
  if (scope?.read<{ id: string }>("guild:route")?.id === guildId)
    scope.write("guild:route", null);
  if (scope?.read<{ guildId?: string }>("guild:pending")?.guildId === guildId)
    scope.write("guild:pending", null);
}
export function rememberGuildActivity(
  scope: SocialSession | null,
  guildId: string,
  tab: "feed" | "events",
) {
  scope?.write("guild:route", { id: guildId, tab });
}
export function clearGuildActivityRoute(
  scope: SocialSession | null,
  guildId: string,
  tab: "feed" | "events",
) {
  const route = scope?.read<{ id: string; tab: string }>("guild:route");
  if (
    route?.id === guildId &&
    route.tab === tab &&
    !scope?.read(`${guildScope(guildId)}${tab}:pending`) &&
    !scope?.read(`${guildScope(guildId)}${tab}:draft`)
  )
    scope?.write("guild:route", null);
}
