import { meetupRpc, purgeMeetups, purgePeople } from "./meetups.js";
import { purgeFriendReceipts } from "./friends.js";
import { purgeGuildPhotos } from "./guild-photos.js";

const tasks = [
  ["parties", purgeMeetups],
  ["people", purgePeople],
  ["friend_receipts", purgeFriendReceipts],
  ["attendance", (env) => meetupRpc(env, "renfo_purge_attendance", {})],
  ["guild_photos", purgeGuildPhotos],
  ["messages", env => meetupRpc(env, "renfo_purge_messages", {})],
  ["notifications", env => meetupRpc(env, "renfo_purge_notifications", {})],
];
const HOUR_MS = 60 * 60 * 1000;
const MARKER_TTL_SECONDS = 48 * 60 * 60;

/** Run every independent privacy purge even when another fails. The private
 * operational marker contains only fixed job names, outcomes and UTC times.
 * A missing marker is unknown, not success. No upstream exception is logged. */
export async function runPrivacyCleanup(env, scheduledTime) {
  const settled = await Promise.allSettled(
    tasks.map(([, run]) => Promise.resolve().then(() => run(env))),
  );
  const jobs = Object.fromEntries(tasks.map(([name], index) => [
    name,
    settled[index].status === "fulfilled" ? "success" : "failure",
  ]));
  try {
    if (!Number.isSafeInteger(scheduledTime) || scheduledTime < 0) throw new Error();
    const scheduledAt = new Date(scheduledTime).toISOString();
    const hour = Math.floor(scheduledTime / HOUR_MS) * HOUR_MS;
    const store = env.FESTIVAL_SNAPSHOT_KV;
    if (typeof store?.put !== "function") throw new Error();
    await store.put(`privacy-cleanup:v1:${hour}`, JSON.stringify({
      scheduledAt,
      completedAt: new Date().toISOString(),
      jobs,
    }), { expirationTtl: MARKER_TTL_SECONDS });
  } catch {
    // Sanitized failure makes cron status non-green without copying sensitive
    // error text. Purges have already settled and no monitor job was blocked.
    throw new Error("Renfo privacy cleanup marker unavailable");
  }
  if (settled.some((result) => result.status === "rejected")) {
    throw new Error("Renfo privacy cleanup failed");
  }
}
