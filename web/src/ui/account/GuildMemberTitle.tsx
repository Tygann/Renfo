import { useEffect, useRef, useState } from "react";
import { GuildComposeDialog } from "./GuildComposeDialog";
import {
  GuildRequestError,
  type GuildCommand,
  type GuildResponse,
  type Member,
} from "./Guilds";

export function normalizeMemberTitle(value: string): string | null | undefined {
  const title = value.replace(/^\p{Zs}+|\p{Zs}+$/gu, "");
  if (!title) return null;
  if ([...title].length > 24 || /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(title))
    return undefined;
  return title;
}
export function memberTitle(value: unknown): string | null {
  return typeof value === "string" && normalizeMemberTitle(value) === value
    ? value
    : null;
}

type Run = (command: GuildCommand, signal: AbortSignal) => Promise<GuildResponse>;

export function GuildMemberTitleEditor({
  guildId,
  member,
  after,
  run,
  onUpdated,
  onClose,
  onAccessLost,
}: {
  guildId: string;
  member: Member;
  after?: string;
  run: Run;
  onUpdated: (member: Member) => void;
  onClose: () => void;
  onAccessLost: (message: string) => void;
}) {
  const [expected, setExpected] = useState(memberTitle(member.title));
  const [draft, setDraft] = useState(expected ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const [pending, setPending] = useState<GuildCommand | null>(null);
  const [receipt, setReceipt] = useState<GuildCommand | null>(null);
  const active = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      active.current?.abort();
    };
  }, []);
  const title = normalizeMemberTitle(draft);
  const ready =
    !busy && !pending && !receipt && !stale && title !== undefined && title !== expected;
  async function work(action: (signal: AbortSignal) => Promise<void>) {
    if (active.current || !mounted.current) return;
    const controller = new AbortController();
    active.current = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
    setBusy(true);
    setError("");
    try {
      await action(signal);
    } catch (err) {
      if (mounted.current && !controller.signal.aborted) {
        if (err instanceof GuildRequestError && [401, 403, 404].includes(err.status)) {
          onAccessLost("Guild membership or permissions changed. Refresh Guilds.");
        } else
          setError(
            err instanceof Error
              ? err.message
              : "Could not confirm the title. Try again.",
          );
      }
    } finally {
      if (mounted.current && active.current === controller) {
        active.current = null;
        setBusy(false);
      }
    }
  }
  async function getLatest(signal: AbortSignal) {
    const result = await run({ op: "detail", guildId, after }, signal);
    if (signal.aborted) throw Error("Title refresh interrupted.");
    if (result.guild?.id !== guildId || result.guild.role !== "owner") {
      throw new GuildRequestError("Permission unavailable.", 403);
    }
    const latest = result.members?.find((row) => row.id === member.id);
    if (!latest) throw new GuildRequestError("Member unavailable.", 404);
    return latest;
  }
  async function finish(command: GuildCommand, signal: AbortSignal) {
    const latest = await getLatest(signal);
    if (!mounted.current || signal.aborted) return;
    const current = memberTitle(latest.title);
    onUpdated(latest);
    setReceipt(null);
    if (current === command.title) {
      onClose();
    } else {
      setExpected(current);
      setStale(false);
      setError(
        "The update was confirmed, but the member has a different latest title. Review before saving again.",
      );
    }
  }
  function submit(command: GuildCommand) {
    void work(async (signal) => {
      try {
        const result = await run(command, signal);
        if (result.ok !== true || result.guildId !== guildId)
          throw Error("Could not confirm the title update.");
      } catch (err) {
        if (mounted.current && !active.current?.signal.aborted) {
          if (
            !(err instanceof GuildRequestError) ||
            err.status >= 500 ||
            err.status === 408
          )
            setPending(command);
          else {
            setPending(null);
            if (err.status === 409) setStale(true);
          }
        }
        throw err;
      }
      if (!mounted.current || active.current?.signal.aborted) return;
      if (signal.aborted) {
        setPending(command);
        throw Error("Title response interrupted. Retry the same update.");
      }
      setPending(null);
      setReceipt(command);
      await finish(command, signal);
    });
  }
  return (
    <GuildComposeDialog
      title={`Title for ${member.username}`}
      blocked={busy || !!pending || !!receipt}
      onCancel={onClose}
    >
      <p aria-label="Current title">Current title: {expected ?? "None"}</p>
      <p>
        Optional cosmetic title. Only guild members can see it; it never changes
        permissions.
      </p>
      <form
        className="guildTitleForm"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready)
            submit({
              op: "set_member_title",
              guildId,
              targetId: member.id,
              requestId: crypto.randomUUID(),
              title: title!,
              expectedTitle: expected,
            });
        }}
      >
        <label>
          Title{" "}
          <input
            value={draft}
            disabled={busy || !!pending || !!receipt || stale}
            onChange={(e) => setDraft(e.target.value)}
            aria-invalid={title === undefined || undefined}
            aria-describedby="guildTitleHelp"
            placeholder="Optional"
          />
        </label>
        <p id="guildTitleHelp">
          {title === undefined
            ? "Use up to 24 characters, without control characters or line breaks."
            : "Up to 24 characters. Leave blank to clear."}
        </p>
        <div className="guildTitlePreview" aria-label="Title preview">
          <span>{member.username}</span>
          {title && <span className="guildMemberTitle">{title}</span>}
        </div>
        {error && <p role="alert">{error}</p>}
        {busy && <p role="status">Updating title…</p>}
        {stale && (
          <button
            type="button"
            className="toolbarButton"
            disabled={busy}
            onClick={() =>
              void work(async (signal) => {
                const latest = await getLatest(signal);
                if (signal.aborted || !mounted.current) return;
                onUpdated(latest);
                setExpected(memberTitle(latest.title));
                setStale(false);
                setError("Latest title loaded. Review your draft before saving.");
              })
            }
          >
            Refresh latest title
          </button>
        )}
        {pending && (
          <button
            type="button"
            className="toolbarButton"
            disabled={busy}
            onClick={() => submit(pending)}
          >
            Retry same title update
          </button>
        )}
        {receipt && (
          <button
            type="button"
            className="toolbarButton"
            disabled={busy}
            onClick={() => void work((signal) => finish(receipt, signal))}
          >
            Refresh confirmed title
          </button>
        )}
        <button className="toolbarButton" disabled={!ready}>
          Save Title
        </button>
        <button
          type="button"
          className="toolbarButton"
          disabled={busy || !!pending || !!receipt}
          onClick={onClose}
        >
          Cancel
        </button>
      </form>
    </GuildComposeDialog>
  );
}
