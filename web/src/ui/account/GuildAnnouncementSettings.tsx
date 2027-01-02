import { useEffect, useRef, useState } from "react";

type Preference = { enabled: boolean; revision: number; membershipEpoch: string };
export type AnnouncementCommand = {
  op: "read" | "enable" | "disable";
  guildId: string;
  requestId?: string;
  revision?: number;
  membershipEpoch?: string;
};
export type GuildAnnouncementRun = (
  command: AnnouncementCommand,
  signal: AbortSignal,
) => Promise<Preference>;
export class AnnouncementError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export function GuildAnnouncementSettings({
  guildId,
  run,
}: {
  guildId: string;
  run: GuildAnnouncementRun;
}) {
  const [expanded, setExpanded] = useState(false),
    [preference, setPreference] = useState<Preference | null>(null),
    [pending, setPending] = useState<AnnouncementCommand | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const active = useRef<AbortController | null>(null),
    mounted = useRef(true),
    latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      active.current?.abort();
      active.current = null;
    };
  }, [guildId]);
  async function perform(command: AnnouncementCommand) {
    if (active.current || !mounted.current) return;
    const ctrl = new AbortController();
    active.current = ctrl;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await latest.current(
        command,
        AbortSignal.any([ctrl.signal, AbortSignal.timeout(15000)]),
      );
      if (!mounted.current || ctrl.signal.aborted) return;
      if (
        typeof result.enabled !== "boolean" ||
        !Number.isSafeInteger(result.revision) ||
        result.revision < 0 ||
        typeof result.membershipEpoch !== "string" ||
        (command.op !== "read" && result.enabled !== (command.op === "enable"))
      )
        throw Error("Could not confirm preference.");
      setPreference(result);
      setPending(null);
      if (command.op !== "read")
        setNotice(
          result.enabled
            ? "Announcement alerts enabled."
            : "Announcement alerts disabled.",
        );
    } catch (err) {
      if (!mounted.current || ctrl.signal.aborted) return;
      if (err instanceof AnnouncementError && err.status < 500) {
        setPending(null);
        setPreference(null);
      } else setPending(command.op === "read" ? null : command);
      setError(
        err instanceof Error
          ? err.message
          : "Announcement preference unavailable. Try again.",
      );
    } finally {
      if (mounted.current && active.current === ctrl) {
        active.current = null;
        setBusy(false);
      }
    }
  }
  function show() {
    setExpanded(true);
    void perform({ op: "read", guildId });
  }
  function change(value: boolean) {
    if (!preference) return;
    void perform({
      op: value ? "enable" : "disable",
      guildId,
      requestId: crypto.randomUUID(),
      ...(value
        ? { revision: preference.revision, membershipEpoch: preference.membershipEpoch }
        : {}),
    });
  }
  return (
    <section aria-label="Announcement Notifications">
      <button
        type="button"
        className="toolbarButton toolbarButton--text"
        aria-expanded={expanded}
        disabled={busy}
        onClick={() => {
          if (expanded) {
            setExpanded(false);
            setPreference(null);
            setPending(null);
            setError("");
            setNotice("");
          } else show();
        }}
      >
        Announcement Notifications
      </button>
      {expanded && (
        <>
          {preference ? (
            <label>
              <input
                type="checkbox"
                checked={preference.enabled}
                disabled={busy || !!pending}
                onChange={(e) => change(e.target.checked)}
              />{" "}
              Guild Announcement Alerts
            </label>
          ) : (
            !error && <p role="status">Loading Notification Preference…</p>
          )}
          <p>
            Receive alerts for new pinned posts. Delivery requires notifications enabled
            on a registered device; this preference does not share your location.
          </p>
          {busy && preference && <p role="status">Updating…</p>}
          {error && <p role="alert">{error}</p>}
          {notice && <p role="status">{notice}</p>}
          {pending ? (
            <>
              <button
                className="toolbarButton toolbarButton--text"
                disabled={busy}
                onClick={() => void perform(pending)}
              >
                Retry same update
              </button>
              {pending.op === "enable" && (
                <button
                  className="toolbarButton toolbarButton--text"
                  disabled={busy}
                  onClick={() =>
                    void perform({
                      op: "disable",
                      guildId,
                      requestId: crypto.randomUUID(),
                    })
                  }
                >
                  Turn Alerts Off
                </button>
              )}
            </>
          ) : (
            error && (
              <button
                className="toolbarButton toolbarButton--text"
                disabled={busy}
                onClick={() => void perform({ op: "read", guildId })}
              >
                Reload Preference
              </button>
            )
          )}
        </>
      )}
    </section>
  );
}
