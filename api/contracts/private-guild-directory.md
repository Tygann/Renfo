# Private Guild directory / join requests

The directory is **not** a public web catalog. `/api/guild-directory` accepts authenticated, non-anonymous Renfo users only (POST JSON; `Cache-Control: no-store`), and its version-specific RPC requires the migration. The Worker derives the actor from the verified session; caller-supplied user/owner/role data never authorizes anything. The service-only, invoker RPC uses an empty search path; clients cannot access the underlying tables. No current guild is listed by migration: `discoverable` defaults to false. Existing invitation code, member access, and all location-sharing permissions remain independent.

- **Discoverable** is an explicit current-owner setting. A guild needs a valid tag/emblem. A new owner must opt in again; resignation, tag removal, moderator guild-content removal, and switching discovery off atomically unlist and clear pending requests. A user who has blocked or been blocked by the owner cannot see or request the guild. Do not infer hidden membership by testing all members' relationships.
- A directory card contains exactly `id`, `name`, `tag`, `crest`, `emblemColor`, `emblemShape`, and active `memberCount`. A detail response adds only description and the requesting user's own pending ID. No owner identifiers, member lists, email, locations, feed, events, private activity or membership history are returned. Existing members use their normal Guilds route instead.
- Search accepts trimmed literal case-insensitive **prefix** matches in name or tag (empty query browses opted-in guilds); no SQL wildcard semantics. UUID cursor pages are deterministic, capped at 20 plus `hasMore`; use the last returned ID. A concurrent privacy change may remove previously seen results and a subsequent detail/action will fail closed. Do not use stale cached results to authorize an action.
- Requests are explicit and do not grant membership. A request is pending until applicant withdrawal, current owner/admin approval or decline, unlisting/owner change, owner block, joining through an existing invitation, or account deletion. No hidden pending expiration. Manager queue hides blocked applicants and inactive accounts. For a decision, the specific pending UUID is required, so a stale approval cannot accept a new request. The existing membership path stays authoritative and existing invitation acceptance atomically clears a pending application.
- Current owner/admin decisions revalidate role, applicant active account, the owner relationship and both block directions under actor31 → guild32 → ordered pair4 transaction locks. The owner-block cleanup trigger never acquires a guild advisory lock while holding a social pair lock; approval accesses the pending row again after obtaining pair locks. A committed block, unlisting, demotion, withdrawal or ownership change wins over a later decision. A membership commit preceding a block remains a real accepted membership; existing Guild block filtering applies and no location grant is created.
- Reporting is limited to a currently visible directory guild card (same private moderation queue, report-time name/tag/description snapshot; no arbitrary private guild or member report). Moderator guild-content removal unlists atomically. Hide is a private per-viewer choice, also withdraws that viewer's pending request; hidden list only exposes still-opted-in eligible cards, and never a hidden guild's subsequently private details. Unhide releases that personal choice only; it does not override reciprocal user blocks or change guild visibility.

## Operations

All IDs are UUIDs. The following are reads; all pages use `after` optionally. Every write includes unique `requestId` (retry the same ID, not a new mutation). Write success `{ok:true,guildId}` is an acknowledgement; re-read the current state after an interrupted operation or success, especially if ownership or privacy changed. One pending applicant/guild row and existing 24h command receipts prevent duplication. New request IDs after a pending request already exists return refresh-required. Limits: 20 pending requests per applicant, 100 per guild, 500 personal hides, 60 directory calls per 15 minutes per account (withdrawal/hide/unhide/decline and disabling discovery remain available; reporting uses existing moderation quota). Account deletion cascades private records.

| `op` | Input beyond op | Result |
|---|---|---|
| `search` | `query` optional, `after` optional | `{items:[card],hasMore}` (cursor `id`) |
| `detail` | `guildId` | `{guild:{...card,description},joinRequestId:null or uuid}` |
| `visibility` | `guildId` | `{discoverable:boolean}` owner only |
| `set_discoverable` | `guildId,requestId,discoverable:boolean` | acknowledgement owner only |
| `request` | `guildId,requestId` | acknowledgement (requestId identifies new pending row) |
| `my_requests` | `after` optional | `{items:[{joinRequestId,createdAt,guild:card}],hasMore}` |
| `withdraw` | `guildId,requestId,joinRequestId` | acknowledgement only own pending row |
| `pending` | `guildId,after` optional | `{items:[{joinRequestId,applicantId,username,createdAt}],hasMore}` current owner/admin only |
| `approve`, `decline` | `guildId,requestId,joinRequestId` | acknowledgement current owner/admin only |
| `hide`, `unhide` | `guildId,requestId` | acknowledgement |
| `hidden` | `after` optional | `{items:[card],hasMore}` (cursor `id`) |
| `report` | `guildId,requestId,reason` (`harassment`, `objectionable`, `spam`, `other`) | acknowledgement |

Generic 404 unavailable prevents probing private, revoked, blocked, or nonexistent targets; 401 sign-in, 400 invalid input, 409 refresh-needed/limit/tag-required, 429 rate-limit, 503 service failure (including a missing migration). No automatic fallback to legacy invitation or membership mutations. Clients should show initial/loading, empty, error/retry, disabled submitting, confirmed success and interrupted-operation recovery. Offline reads/actions fail clearly with no speculative membership. Existing invitation codes remain a secondary, explicit way to join an invite-only guild.
