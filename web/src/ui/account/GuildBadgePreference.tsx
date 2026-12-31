import { useEffect, useRef, useState } from "react";
import { GlassSwitch } from "@tygann/glasskit/react";
import {
  crestPresets,
  GuildBadge,
  validGuildTag,
  type GuildBadgeValue,
} from "./GuildIdentity";
import { GuildRequestError, type GuildCommand, type GuildResponse } from "./Guilds";
import { useSocialBackAction } from "./SocialPresentation";

type Preference = {
  primary: string | null;
  visible: boolean;
  badge: GuildBadgeValue | null;
};
type Run = (body: GuildCommand, signal: AbortSignal) => Promise<GuildResponse>;

/** This surface owns only the badge privacy preference, not primary-guild selection.
 * No private guild information is persisted or reused for a different account. */
export function GuildBadgePreference({
  owner,
  run,
  onBack,
}: {
  owner: string;
  run: Run;
  onBack: () => void;
}) {
  const [value, setValue] = useState<Preference | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState<GuildCommand | null>(null);
  const [refreshOnly, setRefreshOnly] = useState(false);
  const active = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const latest = useRef(run);
  latest.current = run;
  async function read(signal: AbortSignal) {
    const list = await latest.current({ op: "list" }, signal);
    if (typeof list.badgeVisible !== "boolean")
      throw Error("Badge preference unavailable.");
    const primary = list.primaryGuildId ?? null;
    if (
      (primary !== null && typeof primary !== "string") ||
      (primary === null && list.badgeVisible)
    )
      throw Error("Badge preference unavailable.");
    let guild = list.guilds?.find((g) => g.id === primary);
    if (primary && !guild) {
      const detail = await latest.current({ op: "detail", guildId: primary }, signal);
      if (
        detail.guild?.id !== primary ||
        detail.primaryGuildId !== primary ||
        detail.badgeVisible !== list.badgeVisible
      )
        throw Error("Primary guild changed. Refresh your badge preference.");
      guild = detail.guild;
    }
    if (signal.aborted || !mounted.current) return;
    const badge =
      guild?.tag &&
      validGuildTag(guild.tag) &&
      guild.crest &&
      Object.hasOwn(crestPresets, guild.crest)
        ? { ...guild, tag: guild.tag, crest: guild.crest }
        : null;
    setValue({ primary, visible: list.badgeVisible, badge });
    setRefreshOnly(false);
  }
  async function work(command?: GuildCommand) {
    if (active.current || !mounted.current) return;
    const ctrl = new AbortController();
    active.current = ctrl;
    const signal = AbortSignal.any([ctrl.signal, AbortSignal.timeout(15000)]);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (command) {
        try {
          const result = await latest.current(command, signal);
          if (
            result.ok !== true ||
            !result.guildId ||
            (command.visible && result.guildId !== command.guildId)
          )
            throw Error("Badge update could not be confirmed. Retry the same request.");
          if (signal.aborted)
            throw Error("Badge response interrupted. Retry the same request.");
        } catch (err) {
          if (mounted.current && !ctrl.signal.aborted) {
            if (
              !(err instanceof GuildRequestError) ||
              err.status >= 500 ||
              err.status === 408
            )
              setPending(command);
            else {
              setPending(null);
              setValue(null);
              setRefreshOnly(true);
            }
          }
          throw err;
        }
        if (!mounted.current || signal.aborted) return;
        setPending(null);
        setValue(null);
        setRefreshOnly(true);
      }
      await read(signal);
      if (command && mounted.current && !signal.aborted)
        setNotice("Guild badge preference refreshed.");
    } catch (err) {
      if (mounted.current && !ctrl.signal.aborted) {
        if (!command) setValue(null);
        if (err instanceof GuildRequestError && [401, 403, 404].includes(err.status)) {
          setValue(null);
          setPending(null);
        }
        setError(
          err instanceof Error ? err.message : "Guild badge preference unavailable.",
        );
      }
    } finally {
      if (mounted.current && active.current === ctrl) {
        active.current = null;
        setBusy(false);
      }
    }
  }
  useEffect(() => {
    mounted.current = true;
    void work();
    const resume = () => {
      if (document.visibilityState === "visible" && !active.current) void work();
    };
    // Refresh only when safe; pending writes require explicit same-ID retry.
    const listener = () => {
      if (!pendingRef.current) resume();
    };
    document.addEventListener("visibilitychange", listener);
    window.addEventListener("online", listener);
    return () => {
      mounted.current = false;
      active.current?.abort();
      active.current = null;
      document.removeEventListener("visibilitychange", listener);
      window.removeEventListener("online", listener);
    };
    // Component keyed by authenticated owner.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner]);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  useSocialBackAction(
    true,
    () => {
      if (!busy && !pending) onBack();
    },
    "Guild Badge",
  );
  const canChange =
    !!value?.primary &&
    (!!value.badge || value.visible) &&
    !busy &&
    !pending &&
    !refreshOnly &&
    !error;
  return (
    <div className="socialContent" aria-busy={busy}>
      <section className="socialEditor" aria-label="Guild badge privacy">
        {value?.badge && (
          <div className="guildBadgePreferencePreview">
            <GuildBadge badge={value.badge} />
            <p>Badge preview</p>
          </div>
        )}
        <div className="panelSurface detailCard sectionList">
          <div className="socialPreferenceRow">
            <span id="guildBadgePreferenceLabel">Show Guild Badge</span>
            {value || error ? (
              <GlassSwitch
                aria-labelledby="guildBadgePreferenceLabel"
                checked={value?.visible === true}
                disabled={!canChange}
                onCheckedChange={(visible) => {
                  if (canChange && value?.primary && value.visible !== visible)
                    void work({
                      op: "set_badge_visibility",
                      guildId: value.primary,
                      visible,
                      requestId: crypto.randomUUID(),
                    });
                }}
              />
            ) : (
              <span role="status">Loading…</span>
            )}
          </div>
        </div>
        <p className="detailEditHelpText">
          Only accepted friends can see your badge. Changing your primary guild turns
          sharing off. This never shares your location.
        </p>
        {value && !value.primary && (
          <p className="detailEditHelpText">
            Choose a primary guild in Guilds before sharing your badge.
          </p>
        )}
        {value?.primary && !value.badge && (
          <p className="detailEditHelpText">
            Your primary guild needs a claimed tag and crest to display its badge.
          </p>
        )}
        {busy && <p role="status">Updating guild badge preference…</p>}
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
        {pending ? (
          <button
            type="button"
            className="toolbarButton"
            disabled={busy}
            onClick={() => void work(pending)}
          >
            Retry Badge Update
          </button>
        ) : (
          (error || refreshOnly) && (
            <button
              type="button"
              className="toolbarButton"
              disabled={busy}
              onClick={() => void work()}
            >
              Refresh Guild Badge
            </button>
          )
        )}
      </section>
    </div>
  );
}
