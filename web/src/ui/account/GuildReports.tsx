import { useRef, useState } from "react";
import { GuildPrivatePhoto, type GuildPhotoRun } from "./GuildPhoto";
export type ReportKind = "guild" | "member" | "post" | "comment" | "event" | "badge";
type Reason = "harassment" | "objectionable" | "spam" | "other";
export type GuildReportCommand = {
  op?: "report" | "report_badge" | "list" | "resolve";
  guildId?: string;
  kind?: ReportKind;
  targetId?: string;
  requestId?: string;
  reason?: Reason;
  observedTag?: string;
  reportId?: string;
  action?: "dismiss" | "remove";
};
export type GuildReportItem = {
  id: string;
  kind: ReportKind;
  reason: Reason;
  createdAt: string;
  guildName: string;
  content: string | null;
  badgeOnly?: boolean;
};
type Result = { ok?: boolean; id?: string; items?: GuildReportItem[] };
export type GuildReportRun = (
  command: GuildReportCommand,
  signal: AbortSignal,
) => Promise<Result>;
const reasons = {
  harassment: "Harassment or threats",
  objectionable: "Objectionable content",
  spam: "Spam",
  other: "Other",
};
export function GuildReportButton({
  guildId,
  kind,
  targetId,
  targetLabel,
  observedTag,
  run,
}: {
  guildId?: string;
  kind: ReportKind;
  targetId: string;
  targetLabel?: string;
  observedTag?: string;
  run: GuildReportRun;
}) {
  const [opened, setOpened] = useState(false),
    [reason, setReason] = useState<Reason>("harassment"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [done, setDone] = useState(false);
  const pending = useRef<GuildReportCommand | null>(null),
    lock = useRef(false);
  async function send() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    const command = pending.current ?? {
      op: kind === "badge" ? "report_badge" : "report",
      guildId,
      observedTag,
      kind,
      targetId,
      requestId: crypto.randomUUID(),
      reason,
    };
    pending.current = command;
    try {
      const result = await run(command, AbortSignal.timeout(10000));
      if (!result.ok || !result.id) throw Error("Report not confirmed.");
      setDone(true);
      setOpened(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Report couldn't be sent. Try again.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <div>
      {done ? (
        <p role="status">Report submitted for review.</p>
      ) : opened ? (
        <div role="group" aria-label={`Report ${kind}`}>
          <label>
            Reason{" "}
            <select
              value={reason}
              disabled={busy || !!pending.current}
              onChange={(e) => setReason(e.target.value as Reason)}
            >
              {Object.entries(reasons).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <p>
            Reports are private. Contact{" "}
            <a href="mailto:support@renfo.app">support@renfo.app</a> if you need help.
          </p>
          {error && <p role="alert">{error}</p>}
          <button disabled={busy} onClick={() => void send()}>
            {busy ? "Sending…" : pending.current ? "Retry Report" : "Submit Report"}
          </button>
          <button
            disabled={busy}
            onClick={() => {
              setOpened(false);
              setError("");
            }}
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          aria-label={targetLabel ? `Report ${targetLabel}` : undefined}
          onClick={() => setOpened(true)}
        >
          Report {kind === "badge" ? "guild badge" : kind}
        </button>
      )}
    </div>
  );
}
const moderationAction = (kind: ReportKind, badgeOnly?: boolean) =>
  badgeOnly
    ? "Clear Reported Guild Tag"
    : kind === "guild"
      ? "Clear Flagged Guild Text"
      : kind === "member"
        ? "Remove Member from Guild"
        : `Remove Reported ${kind}`;
const moderationConfirmation = (kind: ReportKind, badgeOnly?: boolean) =>
  badgeOnly
    ? "Clear only the reported guild tag and its badge visibility if it is still current? Guild text, content and membership stay unchanged."
    : kind === "guild"
      ? "Clear the reported guild name and description, and the flagged tag if it is still current? The guild and its members will remain."
      : kind === "member"
        ? "Remove the reported member from this guild and revoke their guild invitations?"
        : `Remove the reported ${kind}? This affects everyone in that guild.`;
export function GuildModerationQueue({
  run,
  photos,
}: {
  run: GuildReportRun;
  photos?: GuildPhotoRun;
}) {
  const [reviewPhoto, setReviewPhoto] = useState<string | null>(null);
  const [items, setItems] = useState<GuildReportItem[] | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [confirm, setConfirm] = useState<GuildReportItem | null>(null);
  const lock = useRef(false);
  async function work(command: GuildReportCommand) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const res = await run(command, AbortSignal.timeout(10000));
      if (command.op === "resolve") {
        if (!res.ok || res.id !== command.reportId)
          throw Error("Resolution not confirmed.");
        setConfirm(null);
        setReviewPhoto(null);
        setNotice("Report resolved.");
        const next = await run({ op: "list" }, AbortSignal.timeout(10000));
        if (!Array.isArray(next.items)) throw Error("Queue unavailable.");
        setItems(next.items);
      } else {
        if (!Array.isArray(res.items)) throw Error("Queue unavailable.");
        setItems(res.items);
      }
    } catch (err) {
      setItems(null);
      setError(err instanceof Error ? err.message : "Queue unavailable.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <section aria-label="Guild moderation">
      <h4>Guild Reports</h4>
      <button disabled={busy} onClick={() => void work({ op: "list" })}>
        Load Reports
      </button>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {busy && <p role="status">Loading reports…</p>}
      {items?.length === 0 && <p>No pending reports.</p>}
      {items?.map((r) => (
        <article key={r.id}>
          <h5>
            {r.guildName} · {r.badgeOnly ? "guild badge" : r.kind}
          </h5>
          <p>{reasons[r.reason]}</p>
          <p>Reported text at the time of the report</p>
          <p style={{ overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}>
            {r.content ?? "Content no longer available"}
          </p>
          {r.kind === "post" && photos && (
            <>
              <button
                disabled={busy}
                onClick={() =>
                  setReviewPhoto((previous) => (previous === r.id ? null : r.id))
                }
              >
                {reviewPhoto === r.id ? "Hide Reported Photo" : "Check Reported Photo"}
              </button>
              {reviewPhoto === r.id && (
                <GuildPrivatePhoto key={r.id} id={r.id} run={photos} report />
              )}
            </>
          )}
          <button
            disabled={busy}
            onClick={() =>
              void work({ op: "resolve", reportId: r.id, action: "dismiss" })
            }
          >
            Dismiss Report
          </button>
          <button disabled={busy} onClick={() => setConfirm(r)}>
            {moderationAction(r.kind, r.badgeOnly)}
          </button>
        </article>
      ))}
      {confirm && (
        <div role="group" aria-label="Confirm moderation">
          <p>{moderationConfirmation(confirm.kind, confirm.badgeOnly)}</p>
          <button
            disabled={busy}
            onClick={() =>
              void work({ op: "resolve", reportId: confirm.id, action: "remove" })
            }
          >
            {confirm.badgeOnly
              ? "Confirm Clearing Tag"
              : confirm.kind === "guild"
                ? "Confirm Clearing Text"
                : "Confirm Removal"}
          </button>
          <button disabled={busy} onClick={() => setConfirm(null)}>
            Cancel
          </button>
        </div>
      )}
    </section>
  );
}
