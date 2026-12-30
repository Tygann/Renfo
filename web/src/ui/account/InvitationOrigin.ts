const canonicalOrigin = "https://web.renfo.app";
const previewOrigin = "https://dev.renfo.app";

// Preview clients should open their own staged UI, not send testers to the
// production UI that has not shipped these features. Never trust arbitrary hosts.
export function invitationOrigin(origin = globalThis.location?.origin): string {
  return origin === previewOrigin ? previewOrigin : canonicalOrigin;
}
export function isInvitationOrigin(origin: string): boolean {
  return origin === canonicalOrigin || origin === previewOrigin;
}
