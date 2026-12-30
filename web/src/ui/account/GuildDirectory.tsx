import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  GlassMenu,
  GlassMenuItem,
  GlassMenuPopup,
  GlassMenuTrigger,
  GlassToolbarButton,
  GlassSwitch,
  GlassSearchField,
} from "@tygann/glasskit/react";
import { glassMenuProfiles } from "@tygann/glasskit/theme";
import { AppIcon } from "../shared/AppIcon";
import { TouchToolbar } from "../shared/TouchToolbar";
import {
  StockMenuGlyph,
  StockMenuTriggerGlyph,
  StockToolbarGlyph,
} from "../shared/StockToolbarGlyph";
import { GuildBadge, GuildEmblem } from "./GuildIdentity";
import { SocialAction, SocialRefresh, useSocialBackAction } from "./SocialPresentation";
import {
  DirectoryError,
  directoryCursor,
  isDirectoryMutation,
  normalizeDirectoryQuery,
  type DirectoryCard,
  type DirectoryCommand,
  type DirectoryDetail,
  type DirectoryOwnRequest,
  type DirectoryPage,
  type DirectoryPendingRequest,
  type DirectoryReason,
  type DirectoryResult,
  type DirectoryRun,
} from "./GuildDirectoryApi";

const foreground = () => document.visibilityState === "visible" && navigator.onLine;
const interrupted = "Connection interrupted. Retry when online.";
const scopeError = (error: unknown) =>
  error instanceof DirectoryError && [401, 403, 404].includes(error.status);
type WriteCommand = Extract<DirectoryCommand, { requestId: string }>;
type WriteInput = {
  [K in WriteCommand["op"]]: Omit<Extract<WriteCommand, { op: K }>, "requestId">;
}[WriteCommand["op"]];

// A single scoped transport prevents stale reads and duplicate writes. Only
// uncertain writes retain the original command/key; confirmed rejections require a fresh read.
function useDirectoryTask(run: DirectoryRun, scrub: () => void, onAuthLost: () => void) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [retry, setRetry] = useState<WriteCommand | null>(null);
  const [online, setOnline] = useState(foreground),
    [epoch, setEpoch] = useState(0);
  const active = useRef<{
      controller: AbortController;
      command: DirectoryCommand;
    } | null>(null),
    mounted = useRef(false),
    retryRef = useRef<WriteCommand | null>(null);
  const runRef = useRef(run),
    scrubRef = useRef(scrub),
    authLostRef = useRef(onAuthLost);
  runRef.current = run;
  scrubRef.current = scrub;
  authLostRef.current = onAuthLost;
  function retain(command: WriteCommand | null) {
    retryRef.current = command;
    setRetry(command);
  }
  function cancelRead() {
    if (active.current && !isDirectoryMutation(active.current.command)) {
      active.current.controller.abort();
      active.current = null;
      setBusy(false);
    }
  }
  function clearError() {
    setError("");
  }
  useEffect(() => {
    mounted.current = true;
    const reconcile = () => {
      const ready = foreground();
      setOnline(ready);
      if (!ready) {
        const pending = active.current;
        active.current = null;
        if (pending) {
          pending.controller.abort();
          if ("requestId" in pending.command) {
            retain(pending.command);
            setError(interrupted);
          }
        }
        setBusy(false);
        scrubRef.current();
      } else setEpoch((n) => n + 1);
    };
    document.addEventListener("visibilitychange", reconcile);
    window.addEventListener("online", reconcile);
    window.addEventListener("offline", reconcile);
    return () => {
      mounted.current = false;
      active.current?.controller.abort();
      active.current = null;
      document.removeEventListener("visibilitychange", reconcile);
      window.removeEventListener("online", reconcile);
      window.removeEventListener("offline", reconcile);
    };
  }, []);
  async function execute<T extends DirectoryCommand>(
    command: T,
  ): Promise<DirectoryResult<T["op"]> | null> {
    const mutation = isDirectoryMutation(command);
    if (!mounted.current || !foreground()) {
      setError(interrupted);
      return null;
    }
    if (
      retryRef.current &&
      (!mutation ||
        !("requestId" in command) ||
        command.requestId !== retryRef.current.requestId)
    )
      return null;
    if (active.current) {
      if (mutation || isDirectoryMutation(active.current.command)) return null;
      active.current.controller.abort();
    }
    const controller = new AbortController(),
      record = { controller, command };
    active.current = record;
    setBusy(true);
    setError("");
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]);
    try {
      const result = await runRef.current(command, signal);
      if (
        !mounted.current ||
        active.current !== record ||
        signal.aborted ||
        !foreground()
      )
        return null;
      if (mutation) retain(null);
      return result;
    } catch (err) {
      if (!mounted.current || active.current !== record || controller.signal.aborted)
        return null;
      if ("requestId" in command) {
        const uncertain =
          !(err instanceof DirectoryError) || err.status >= 500 || err.status === 408;
        retain(uncertain ? command : null);
      }
      if (scopeError(err)) scrubRef.current();
      if (err instanceof DirectoryError && [401, 403].includes(err.status))
        authLostRef.current();
      setError(
        signal.aborted
          ? interrupted
          : err instanceof Error
            ? err.message
            : "Guild directory unavailable. Try again.",
      );
      return null;
    } finally {
      if (mounted.current && active.current === record) {
        active.current = null;
        setBusy(false);
      }
    }
  }
  return { busy, error, retry, online, epoch, execute, cancelRead, clearError };
}

function LoadMore({
  ready,
  disabled,
  onClick,
  label = "Load More Guilds",
}: {
  ready: boolean;
  disabled: boolean;
  onClick: () => void;
  label?: string;
}) {
  return ready ? (
    <button
      type="button"
      className="toolbarButton toolbarButton--text"
      disabled={disabled}
      onClick={onClick}
    >
      {label}
    </button>
  ) : null;
}
function Status({
  busy,
  error,
  retry,
  online,
  onRetry,
  onRefresh,
}: {
  busy: boolean;
  error: string;
  retry: WriteCommand | null;
  online: boolean;
  onRetry: () => void;
  onRefresh: () => void;
}) {
  return (
    <>
      {!online && <p role="status">Guild directory is unavailable offline.</p>}
      {busy && <p role="status">Updating Guilds…</p>}
      {error && (
        <div role="alert" className="directoryError">
          <p>{error}</p>
          <button
            type="button"
            className="toolbarButton toolbarButton--text"
            disabled={busy || !online}
            onClick={retry ? onRetry : onRefresh}
          >
            {retry ? "Retry Update" : "Retry"}
          </button>
        </div>
      )}
    </>
  );
}
function GuildCardRow({
  card,
  onOpen,
  disabled,
  children,
}: {
  card: DirectoryCard;
  onOpen?: () => void;
  disabled: boolean;
  children?: ReactNode;
}) {
  const body = (
    <>
      <GuildEmblem emblem={card} />
      <span className="directoryCardCopy">
        <strong>{card.name}</strong>
        <span>
          {card.tag} · {card.memberCount} {card.memberCount === 1 ? "member" : "members"}
        </span>
      </span>
      {onOpen && <StockToolbarGlyph name="chevron-right" />}
    </>
  );
  return (
    <li className="directoryCardRow">
      {onOpen ? (
        <button
          type="button"
          className="directoryCardButton"
          aria-label={card.name + ", " + card.tag + ", " + card.memberCount + " members"}
          disabled={disabled}
          onClick={onOpen}
        >
          {body}
        </button>
      ) : (
        <div className="directoryCardButton">{body}</div>
      )}
      {children && <div className="friendsActions">{children}</div>}
    </li>
  );
}
function NavigationRow({
  label,
  icon,
  disabled,
  onClick,
}: {
  label: string;
  icon: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="settingsRow panelRow panelRow--interactive sectionRow"
      disabled={disabled}
      onClick={onClick}
    >
      <span className="settingsRowIcon panelRowIcon sectionRowIcon" aria-hidden="true">
        <AppIcon name={icon} weight="regular" width={18} height={18} />
      </span>
      <span className="settingsRowCopy panelRowCopy sectionRowBody">
        <span className="settingsRowLabel panelRowLabel sectionRowTitle">{label}</span>
      </span>
      <span
        className="settingsChevron panelRowTrailing sectionRowTrailing"
        aria-hidden="true"
      >
        <StockToolbarGlyph name="chevron-right" />
      </span>
    </button>
  );
}
function More({
  disabled,
  hide,
  report,
}: {
  disabled: boolean;
  hide: () => void;
  report: () => void;
}) {
  const host = document.getElementById("socialHeaderAction"),
    profile = glassMenuProfiles.actions;
  return host
    ? createPortal(
        <TouchToolbar menuTrigger aria-label="Guild actions">
          <GlassMenu>
            <GlassMenuTrigger
              render={<GlassToolbarButton />}
              aria-label="Open guild actions"
              disabled={disabled}
            >
              <StockMenuTriggerGlyph name="ellipsis" />
            </GlassMenuTrigger>
            <GlassMenuPopup
              side="auto"
              align="end"
              aria-label="Guild actions"
              container={document.getElementById("authDialog")}
              style={profile.popup as CSSProperties}
            >
              <GlassMenuItem
                label="Hide Guild"
                icon={<StockMenuGlyph name="eye-off" />}
                style={profile.row}
                onSelect={hide}
              >
                <span style={profile.label}>Hide Guild</span>
              </GlassMenuItem>
              <GlassMenuItem
                label="Report Guild"
                icon={<StockMenuGlyph name="flag" />}
                style={profile.row}
                onSelect={report}
              >
                <span style={profile.label}>Report Guild</span>
              </GlassMenuItem>
            </GlassMenuPopup>
          </GlassMenu>
        </TouchToolbar>,
        host,
      )
    : null;
}
function combine<T extends DirectoryCard | DirectoryOwnRequest | DirectoryPendingRequest>(
  old: DirectoryPage<T> | null,
  next: DirectoryPage<T>,
  append: boolean,
) {
  return {
    items:
      append && old
        ? [
            ...new Map(
              [...old.items, ...next.items].map((x) => [directoryCursor(x), x]),
            ).values(),
          ]
        : next.items,
    hasMore: next.hasMore,
  };
}
const reasons: Record<DirectoryReason, string> = {
  harassment: "Harassment or threats",
  objectionable: "Objectionable content",
  spam: "Spam",
  other: "Other",
};
type DirectoryScreen = "discover" | "detail" | "requests" | "hidden";
export function GuildDirectoryView({
  run,
  onBack,
  onInvite,
  onAuthLost,
}: {
  run: DirectoryRun;
  onBack: () => void;
  onInvite: () => void;
  onAuthLost: () => void;
}) {
  const [screen, setScreen] = useState<DirectoryScreen>("discover"),
    [query, setQuery] = useState(""),
    [detailId, setDetailId] = useState<string | null>(null);
  const [from, setFrom] = useState<"discover" | "requests">("discover");
  const [cards, setCards] = useState<DirectoryPage<DirectoryCard> | null>(null),
    [requests, setRequests] = useState<DirectoryPage<DirectoryOwnRequest> | null>(null),
    [hidden, setHidden] = useState<DirectoryPage<DirectoryCard> | null>(null),
    [detail, setDetail] = useState<DirectoryDetail | null>(null);
  const [notice, setNotice] = useState(""),
    [confirmHide, setConfirmHide] = useState(false),
    [reportOpen, setReportOpen] = useState(false),
    [reason, setReason] = useState<DirectoryReason>("harassment");
  const scrub = () => {
    setCards(null);
    setRequests(null);
    setHidden(null);
    setDetail(null);
    setConfirmHide(false);
    setReportOpen(false);
  };
  const task = useDirectoryTask(run, scrub, onAuthLost);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const normalized = normalizeDirectoryQuery(query),
    disabled = task.busy || !!task.retry || !task.online;
  const lastRead = useRef<() => void>(() => {});
  async function read(append = false) {
    if (!task.online) return;
    if (screen === "discover" && normalized !== null) {
      const result = await task.execute({
        op: "search",
        query: normalized,
        ...(append && cards?.items.length
          ? { after: directoryCursor(cards.items.at(-1)!) }
          : {}),
      });
      if (result) setCards((old) => combine(old, result, append));
    } else if (screen === "requests") {
      const result = await task.execute({
        op: "my_requests",
        ...(append && requests?.items.length
          ? { after: directoryCursor(requests.items.at(-1)!) }
          : {}),
      });
      if (result) setRequests((old) => combine(old, result, append));
    } else if (screen === "hidden") {
      const result = await task.execute({
        op: "hidden",
        ...(append && hidden?.items.length
          ? { after: directoryCursor(hidden.items.at(-1)!) }
          : {}),
      });
      if (result) setHidden((old) => combine(old, result, append));
    } else if (screen === "detail" && detailId) {
      const result = await task.execute({ op: "detail", guildId: detailId });
      if (result) setDetail(result);
    }
  }
  lastRead.current = () => void read();
  useEffect(() => {
    if (!task.online) return;
    const timer = window.setTimeout(
      () => lastRead.current(),
      screen === "discover" && normalized ? 650 : 0,
    );
    return () => window.clearTimeout(timer);
  }, [screen, normalized, detailId, task.epoch, task.online]);
  function navigate(next: DirectoryScreen) {
    task.cancelRead();
    task.clearError();
    setNotice("");
    setReportOpen(false);
    setConfirmHide(false);
    setScreen(next);
  }
  function open(card: DirectoryCard, source: "discover" | "requests") {
    setDetail(null);
    setDetailId(card.id);
    setFrom(source);
    navigate("detail");
  }
  function back() {
    if (task.retry || task.busy) return;
    if (reportOpen) {
      setReportOpen(false);
      return;
    }
    if (confirmHide) {
      setConfirmHide(false);
      return;
    }
    if (screen === "detail") {
      setDetail(null);
      navigate(from);
    } else if (screen !== "discover") navigate("discover");
    else onBack();
  }
  useSocialBackAction(
    true,
    back,
    screen === "discover"
      ? "Join Guild"
      : screen === "detail"
        ? (detail?.guild.name ?? "Guild")
        : screen === "requests"
          ? "My Join Requests"
          : "Hidden Guilds",
  );
  async function mutate(command: WriteCommand) {
    const result = await task.execute(command);
    if (!result) return;
    if (command.op === "report") {
      setReportOpen(false);
      setNotice("Report submitted for review.");
      return;
    }
    if (command.op === "hide") {
      setCards(null);
      setRequests(null);
      setDetail(null);
      navigate("discover");
      return;
    }
    // An acknowledged write is never retried merely because the authoritative read fails.
    // Hide the now-stale affected controls until that read confirms current state.
    if (command.op === "request" || command.op === "withdraw") {
      if (screen === "detail") setDetail(null);
      else setRequests(null);
    }
    if (command.op === "unhide") setHidden(null);
    setNotice(
      command.op === "request"
        ? "Join request sent."
        : command.op === "withdraw"
          ? "Join request withdrawn."
          : "Guild unhidden.",
    );
    await read();
  }
  const retry = () => task.retry && void mutate(task.retry);
  const write = (command: WriteInput) =>
    void mutate({ ...command, requestId: crypto.randomUUID() } as WriteCommand);
  // Keep actual data offscreen on background/offline. Search changes clear stale cards immediately.
  const changeQuery = (value: string) => {
    if (normalizeDirectoryQuery(value) !== normalized) {
      task.cancelRead();
      task.clearError();
      setCards(null);
    }
    setQuery(value);
  };
  return (
    <section className="guildDirectory" aria-busy={task.busy}>
      {screen === "detail" && detail ? (
        <More
          disabled={disabled || confirmHide || reportOpen}
          hide={() => setConfirmHide(true)}
          report={() => setReportOpen(true)}
        />
      ) : (
        <SocialRefresh
          label="Refresh Guild Directory"
          disabled={disabled}
          onClick={() => void read()}
        />
      )}
      <Status {...task} onRetry={retry} onRefresh={() => void read()} />
      {notice && <p role="status">{notice}</p>}
      {screen === "discover" && (
        <>
          <div className="sectionList panelSurface detailCard">
            <NavigationRow
              label="Use Invitation Code"
              icon="key"
              disabled={!!task.retry}
              onClick={onInvite}
            />
            <NavigationRow
              label="My Join Requests"
              icon="clock-3"
              disabled={disabled}
              onClick={() => navigate("requests")}
            />
            <NavigationRow
              label="Hidden Guilds"
              icon="eye-off"
              disabled={disabled}
              onClick={() => navigate("hidden")}
            />
          </div>
          <h3>Discover Guilds</h3>
          <div className="directorySearch">
            <GlassSearchField
              label="Search guilds"
              placeholder="Name or tag"
              value={query}
              focusRing
              disabled={!task.online || !!task.retry}
              onValueChange={changeQuery}
              ref={(input) => {
                if (input) {
                  input.maxLength = 80;
                  input.autocomplete = "off";
                }
              }}
            />
          </div>
          <p className="detailEditHelpText">
            Only guilds that choose to be discoverable appear here. Joining requires
            approval and never shares your location.
          </p>
          {normalized === null && (
            <p role="alert">Enter up to 80 characters without control characters.</p>
          )}
          {!cards && normalized !== null && !task.error && task.online && !task.busy && (
            <p role="status">{normalized ? "Searching…" : "Loading guilds…"}</p>
          )}
          {cards &&
            (cards.items.length ? (
              <ul className="friendsList">
                {cards.items.map((card) => (
                  <GuildCardRow
                    key={card.id}
                    card={card}
                    disabled={disabled}
                    onOpen={() => open(card, "discover")}
                  />
                ))}
              </ul>
            ) : (
              !task.busy &&
              !task.error && (
                <p role="status">
                  {normalized ? "No matching guilds." : "No discoverable guilds yet."}
                </p>
              )
            ))}
          <LoadMore
            ready={cards?.hasMore === true}
            disabled={disabled}
            onClick={() => void read(true)}
          />
        </>
      )}
      {screen === "detail" && detail && (
        <>
          <div className="directoryHero">
            <GuildBadge badge={detail.guild} compact />
            <h3>{detail.guild.name}</h3>
            <span className="directoryTag">{detail.guild.tag}</span>
            <p>
              {detail.guild.memberCount}{" "}
              {detail.guild.memberCount === 1 ? "member" : "members"}
            </p>
          </div>
          {detail.guild.description && (
            <div className="sectionList panelSurface detailCard">
              <p>{detail.guild.description}</p>
            </div>
          )}
          {detail.joinRequestId ? (
            <>
              <p role="status">Your request is pending approval.</p>
              <SocialAction
                disabled={disabled || confirmHide || reportOpen}
                onClick={() =>
                  write({
                    op: "withdraw",
                    guildId: detail.guild.id,
                    joinRequestId: detail.joinRequestId!,
                  })
                }
              >
                Withdraw Request
              </SocialAction>
            </>
          ) : (
            <SocialAction
              disabled={disabled || confirmHide || reportOpen}
              onClick={() => write({ op: "request", guildId: detail.guild.id })}
            >
              Request to Join
            </SocialAction>
          )}
          {confirmHide && (
            <section role="group" aria-label="Confirm hide guild">
              <p>
                Hide this guild from your directory? Any pending request to join it will
                be withdrawn.
              </p>
              <button
                type="button"
                className="toolbarButton"
                disabled={disabled}
                onClick={() => write({ op: "hide", guildId: detail.guild.id })}
              >
                Confirm Hide
              </button>
              <button
                type="button"
                className="toolbarButton"
                onClick={() => setConfirmHide(false)}
              >
                Cancel
              </button>
            </section>
          )}
          {reportOpen && (
            <section role="group" aria-label="Report guild">
              <label>
                Reason
                <select
                  value={reason}
                  disabled={disabled}
                  onChange={(e) => setReason(e.target.value as DirectoryReason)}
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
              <button
                type="button"
                className="toolbarButton"
                disabled={disabled}
                onClick={() => write({ op: "report", guildId: detail.guild.id, reason })}
              >
                Submit Report
              </button>
              <button
                type="button"
                className="toolbarButton"
                disabled={task.busy || !!task.retry}
                onClick={() => setReportOpen(false)}
              >
                Cancel
              </button>
            </section>
          )}
        </>
      )}
      {screen === "requests" &&
        requests &&
        (requests.items.length ? (
          <ul className="friendsList">
            {requests.items.map((item) => (
              <GuildCardRow
                key={item.joinRequestId}
                card={item.guild}
                disabled={disabled}
                onOpen={() => open(item.guild, "requests")}
              >
                <button
                  type="button"
                  className="toolbarButton"
                  disabled={disabled}
                  onClick={() =>
                    write({
                      op: "withdraw",
                      guildId: item.guild.id,
                      joinRequestId: item.joinRequestId,
                    })
                  }
                >
                  Withdraw Request
                </button>
              </GuildCardRow>
            ))}
          </ul>
        ) : (
          !task.busy && !task.error && <p role="status">No pending requests.</p>
        ))}
      {screen === "hidden" &&
        hidden &&
        (hidden.items.length ? (
          <ul className="friendsList">
            {hidden.items.map((card) => (
              <GuildCardRow key={card.id} card={card} disabled={disabled}>
                <button
                  type="button"
                  className="toolbarButton"
                  disabled={disabled}
                  onClick={() => write({ op: "unhide", guildId: card.id })}
                >
                  Unhide Guild
                </button>
              </GuildCardRow>
            ))}
          </ul>
        ) : (
          !task.busy && !task.error && <p role="status">No hidden guilds.</p>
        ))}
      {screen === "requests" && (
        <LoadMore
          ready={requests?.hasMore === true}
          disabled={disabled}
          label="Load More Requests"
          onClick={() => void read(true)}
        />
      )}
      {screen === "hidden" && (
        <LoadMore
          ready={hidden?.hasMore === true}
          disabled={disabled}
          onClick={() => void read(true)}
        />
      )}
    </section>
  );
}

export function GuildDirectoryManager({
  guildId,
  role,
  tag,
  run,
  onQueue,
  onAuthLost,
  onLockChange,
}: {
  guildId: string;
  role: "owner" | "admin";
  tag?: string;
  run: DirectoryRun;
  onQueue: () => void;
  onAuthLost: () => void;
  onLockChange: (locked: boolean) => void;
}) {
  const [discoverable, setDiscoverable] = useState<boolean | null>(null),
    [confirmOff, setConfirmOff] = useState(false);
  const task = useDirectoryTask(
    run,
    () => {
      setDiscoverable(null);
      setConfirmOff(false);
    },
    onAuthLost,
  );
  const disabled = task.busy || !!task.retry || !task.online;
  useEffect(() => {
    onLockChange(task.busy || !!task.retry);
    return () => onLockChange(false);
  }, [task.busy, task.retry, onLockChange]);
  const readRef = useRef<() => void>(() => {});
  async function read() {
    if (role !== "owner" || !task.online) return;
    const result = await task.execute({ op: "visibility", guildId });
    if (result) setDiscoverable(result.discoverable);
  }
  readRef.current = () => void read();
  useEffect(() => {
    if (role === "owner" && task.online) readRef.current();
    else setDiscoverable(null);
  }, [role, guildId, task.epoch, task.online]);
  async function mutate(command: WriteCommand) {
    const result = await task.execute(command);
    if (result) {
      setConfirmOff(false);
      setDiscoverable(null);
      await read();
    }
  }
  function save(value: boolean) {
    void mutate({
      op: "set_discoverable",
      guildId,
      discoverable: value,
      requestId: crypto.randomUUID(),
    });
  }
  return (
    <section className="socialEditor" aria-label="Guild discovery">
      {role === "owner" && (
        <>
          <Status
            {...task}
            onRetry={() => task.retry && void mutate(task.retry)}
            onRefresh={() => void read()}
          />
          {discoverable !== null && (
            <div className="sectionList panelSurface detailCard">
              <div className="socialPreferenceRow">
                <span id="guildDirectoryVisibilityLabel">Discoverable guild</span>
                <GlassSwitch
                  aria-labelledby="guildDirectoryVisibilityLabel"
                  checked={discoverable}
                  disabled={disabled || confirmOff || (!tag && !discoverable)}
                  onCheckedChange={(next) => (next ? save(true) : setConfirmOff(true))}
                />
              </div>
            </div>
          )}
          <p className="detailEditHelpText">
            Allow signed-in Renfo members to find your guild and request to join. Private
            by default; membership and location sharing stay separate.
            {!tag && " Set a guild tag before enabling discovery."}
          </p>
          {confirmOff && (
            <section role="group" aria-label="Confirm turning off guild discovery">
              <p>Turn off discovery? All pending join requests will be withdrawn.</p>
              <button
                type="button"
                className="toolbarButton"
                disabled={disabled}
                onClick={() => save(false)}
              >
                Confirm Turn Off
              </button>
              <button
                type="button"
                className="toolbarButton"
                onClick={() => setConfirmOff(false)}
              >
                Cancel
              </button>
            </section>
          )}
        </>
      )}
      {(role === "admin" || discoverable === true) && (
        <div className="sectionList panelSurface detailCard">
          <NavigationRow
            label="Join Requests"
            icon="users"
            disabled={disabled}
            onClick={onQueue}
          />
        </div>
      )}
    </section>
  );
}

export function GuildDirectoryQueue({
  guildId,
  run,
  onChanged,
  onBack,
  onAuthLost,
}: {
  guildId: string;
  run: DirectoryRun;
  onChanged: () => void;
  onBack: () => void;
  onAuthLost: () => void;
}) {
  const [items, setItems] = useState<DirectoryPage<DirectoryPendingRequest> | null>(null),
    [confirm, setConfirm] = useState<{
      op: "approve" | "decline";
      item: DirectoryPendingRequest;
    } | null>(null),
    [notice, setNotice] = useState("");
  const task = useDirectoryTask(
    run,
    () => {
      setItems(null);
      setConfirm(null);
    },
    onAuthLost,
  );
  const disabled = task.busy || !!task.retry || !task.online;
  const readRef = useRef<() => void>(() => {});
  async function read(append = false) {
    if (!task.online) return;
    const result = await task.execute({
      op: "pending",
      guildId,
      ...(append && items?.items.length
        ? { after: directoryCursor(items.items.at(-1)!) }
        : {}),
    });
    if (result) setItems((old) => combine(old, result, append));
  }
  readRef.current = () => void read();
  useEffect(() => {
    if (task.online) readRef.current();
  }, [guildId, task.epoch, task.online]);
  useSocialBackAction(
    true,
    () => {
      if (!task.busy && !task.retry) {
        if (confirm) setConfirm(null);
        else onBack();
      }
    },
    "Join Requests",
  );
  async function mutate(command: WriteCommand) {
    const result = await task.execute(command);
    if (!result) return;
    setConfirm(null);
    setItems(null);
    setNotice(
      command.op === "approve" ? "Join request approved." : "Join request declined.",
    );
    await read();
    onChanged();
  }
  return (
    <section className="socialEditor guildDirectory" aria-busy={task.busy}>
      <SocialRefresh
        label="Refresh Join Requests"
        disabled={disabled}
        onClick={() => void read()}
      />
      <Status
        {...task}
        onRetry={() => task.retry && void mutate(task.retry)}
        onRefresh={() => void read()}
      />
      {notice && <p role="status">{notice}</p>}
      <p className="detailEditHelpText">
        Approve only people you wish to admit. Membership does not share location.
      </p>
      {items &&
        (items.items.length ? (
          <ul className="friendsList">
            {items.items.map((item) => (
              <li key={item.joinRequestId} className="friendsRow">
                <strong className="friendsName">{item.username}</strong>
                <div className="friendsActions">
                  <button
                    type="button"
                    className="toolbarButton"
                    disabled={disabled}
                    aria-label={"Approve " + item.username}
                    onClick={() => setConfirm({ op: "approve", item })}
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    className="toolbarButton"
                    disabled={disabled}
                    aria-label={"Decline " + item.username}
                    onClick={() => setConfirm({ op: "decline", item })}
                  >
                    Decline
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          !task.busy && !task.error && <p role="status">No pending requests.</p>
        ))}
      <LoadMore
        ready={items?.hasMore === true}
        disabled={disabled}
        label="Load More Requests"
        onClick={() => void read(true)}
      />
      {confirm && (
        <section role="group" aria-label="Confirm join request">
          <p>
            {confirm.op === "approve" ? "Approve" : "Decline"} {confirm.item.username}’s
            request?
          </p>
          <button
            type="button"
            className="toolbarButton"
            disabled={disabled}
            onClick={() =>
              void mutate({
                op: confirm.op,
                guildId,
                joinRequestId: confirm.item.joinRequestId,
                requestId: crypto.randomUUID(),
              })
            }
          >
            {confirm.op === "approve" ? "Confirm Approve" : "Confirm Decline"}
          </button>
          <button
            type="button"
            className="toolbarButton"
            disabled={task.busy || !!task.retry}
            onClick={() => setConfirm(null)}
          >
            Cancel
          </button>
        </section>
      )}
    </section>
  );
}
