import { useEffect, useRef, useState } from "react";

export type FaireRef = { id: number; name: string };
type Visit = FaireRef & { year: number };
export type FaireProfile = {
  revision: number;
  persona: string;
  interests: string;
  homeFaire: FaireRef | null;
  favoriteFaires: FaireRef[];
  shareProfile?: boolean;
  shareVisitHistory?: boolean;
  visits?: Visit[];
};
type Draft = {
  persona: string;
  interests: string;
  homeFaireId: number | null;
  favoriteFaireIds: number[];
  shareProfile: boolean;
  shareVisitHistory: boolean;
};
type Reason = "harassment" | "objectionable" | "spam" | "other";
type Report = { id: string; reason: Reason; snapshot: string; createdAt: string };
export type SocialProfileCommand =
  | { op: "read" | "hide" | "reports" }
  | { op: "friend"; targetId: string }
  | ({ op: "save"; revision: number; requestId: string } & Draft)
  | { op: "report"; targetId: string; revision: number; reason: Reason }
  | { op: "resolve"; reportId: string; action: "dismiss" | "remove" };
export type SocialProfileRun = (
  command: SocialProfileCommand,
  signal: AbortSignal,
) => Promise<{ profile?: FaireProfile | null; ok?: boolean; reports?: Report[] }>;
export class SocialProfileError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
function validFaire(value: unknown): value is FaireRef {
  const f = value as FaireRef;
  return Number.isSafeInteger(f?.id) && f.id > 0 && typeof f.name === "string";
}
function confirmedProfile(
  value: FaireProfile | null | undefined,
  own: boolean,
): FaireProfile {
  if (
    !value ||
    !Number.isSafeInteger(value.revision) ||
    value.revision < 0 ||
    typeof value.persona !== "string" ||
    typeof value.interests !== "string" ||
    (value.homeFaire !== null && !validFaire(value.homeFaire)) ||
    !Array.isArray(value.favoriteFaires) ||
    value.favoriteFaires.length > 10 ||
    !value.favoriteFaires.every(validFaire) ||
    (own &&
      (typeof value.shareProfile !== "boolean" ||
        typeof value.shareVisitHistory !== "boolean"))
  )
    throw Error("Invalid profile response.");
  return value;
}
function toDraft(p: FaireProfile): Draft {
  return {
    persona: p.persona,
    interests: p.interests,
    homeFaireId: p.homeFaire?.id ?? null,
    favoriteFaireIds: p.favoriteFaires.map((f) => f.id),
    shareProfile: p.shareProfile === true,
    shareVisitHistory: p.shareVisitHistory === true,
  };
}
function useWork(run: SocialProfileRun) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const active = useRef<AbortController | null>(null),
    mounted = useRef(false),
    latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      active.current?.abort();
      active.current = null;
    };
  }, []);
  function cancel() {
    active.current?.abort();
    active.current = null;
    if (mounted.current) setBusy(false);
  }
  async function work<T>(
    action: (signal: AbortSignal, request: SocialProfileRun) => Promise<T>,
    onError?: (error: unknown) => void,
  ): Promise<T | undefined> {
    if (!mounted.current || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError("");
    try {
      const result = await action(
        AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        latest.current,
      );
      if (mounted.current && !controller.signal.aborted && active.current === controller)
        return result;
    } catch (err) {
      if (
        mounted.current &&
        !controller.signal.aborted &&
        active.current === controller
      ) {
        onError?.(err);
        setError(err instanceof Error ? err.message : "Profile unavailable. Try again.");
      }
    } finally {
      if (mounted.current && active.current === controller) {
        active.current = null;
        setBusy(false);
      }
    }
  }
  return { busy, error, work, cancel };
}
export function SocialProfileEditor({ run }: { run: SocialProfileRun }) {
  const state = useWork(run);
  const [profile, setProfile] = useState<FaireProfile | null>(null),
    [draft, setDraft] = useState<Draft | null>(null),
    [catalog, setCatalog] = useState<FaireRef[] | null>(null),
    [catalogError, setCatalogError] = useState(""),
    [loadedNotice, setNotice] = useState(""),
    [search, setSearch] = useState(""),
    [pending, setPending] = useState<SocialProfileCommand | null>(null);
  const catalogRequest = useRef<AbortController | null>(null);
  async function catalogRead() {
    if (catalogRequest.current) return;
    const ctrl = new AbortController();
    catalogRequest.current = ctrl;
    setCatalogError("");
    try {
      const url = "/api/festivals";
      const response = await fetch(url, {
        signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(15000)]),
      });
      if (!response.ok) throw Error("Faires unavailable. Try again.");
      const data = await response.json();
      if (!Array.isArray(data) || !data.every(validFaire))
        throw Error("Faires unavailable. Try again.");
      if (!ctrl.signal.aborted) setCatalog(data.map((f) => ({ id: f.id, name: f.name })));
    } catch (err) {
      if (!ctrl.signal.aborted)
        setCatalogError(
          err instanceof Error ? err.message : "Faires unavailable. Try again.",
        );
    } finally {
      if (catalogRequest.current === ctrl) catalogRequest.current = null;
    }
  }
  async function execute(command: SocialProfileCommand) {
    setNotice("");
    const updated = await state.work(
      async (signal, request) =>
        confirmedProfile((await request(command, signal)).profile, true),
      (err) => {
        setPending(
          (command.op === "save" || command.op === "hide") &&
            (!(err instanceof SocialProfileError) || err.status >= 500)
            ? command
            : null,
        );
      },
    );
    if (updated) {
      setProfile(updated);
      setDraft(toDraft(updated));
      setPending(null);
      if (command.op !== "read")
        setNotice(command.op === "hide" ? "Sharing stopped." : "Profile saved.");
    }
  }
  useEffect(() => {
    void execute({ op: "read" });
    void catalogRead();
    return () => {
      catalogRequest.current?.abort();
      catalogRequest.current = null;
    };
  }, []);
  function update(patch: Partial<Draft>) {
    setDraft((current) => (current ? { ...current, ...patch } : null));
  }
  const blocked = state.busy || !!pending;
  const references = [...(catalog ?? [])];
  for (const f of [
    ...(profile?.favoriteFaires ?? []),
    ...(profile?.homeFaire ? [profile.homeFaire] : []),
  ])
    if (!references.some((x) => x.id === f.id)) references.push(f);
  references.sort((a, b) => a.name.localeCompare(b.name));
  const canSave =
    !!draft &&
    !!profile &&
    !blocked &&
    draft.persona.length <= 60 &&
    draft.interests.length <= 160 &&
    draft.favoriteFaireIds.length <= 10 &&
    JSON.stringify(toDraft(profile)) !== JSON.stringify(draft);
  return (
    <section
      className="friendsContent socialProfile"
      aria-label="Faire Profile"
      aria-busy={state.busy}
    >
      {state.error && <p role="alert">{state.error}</p>}
      {loadedNotice && <p role="status">{loadedNotice}</p>}
      {pending ? (
        <button
          className="toolbarButton toolbarButton--text"
          disabled={state.busy}
          onClick={() => void execute(pending)}
        >
          Retry same update
        </button>
      ) : (
        state.error && (
          <button
            className="toolbarButton toolbarButton--text"
            disabled={state.busy}
            onClick={() => void execute({ op: "read" })}
          >
            Reload Profile
          </button>
        )
      )}
      {!profile || !draft ? (
        state.busy && <p role="status">Loading Profile…</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (canSave)
              void execute({
                op: "save",
                revision: profile.revision,
                requestId: crypto.randomUUID(),
                ...draft,
              });
          }}
        >
          <fieldset disabled={blocked}>
            <legend>About</legend>
            <label>
              Faire Name or Persona
              <input
                value={draft.persona}
                maxLength={60}
                onChange={(e) => update({ persona: e.target.value })}
              />
            </label>
            <label>
              Interests
              <textarea
                value={draft.interests}
                maxLength={160}
                rows={3}
                onChange={(e) => update({ interests: e.target.value })}
              />
            </label>
          </fieldset>
          <fieldset disabled={blocked}>
            <legend>Faires</legend>
            {catalog === null ? (
              catalogError ? (
                <>
                  <p role="alert">{catalogError}</p>
                  <button type="button" onClick={() => void catalogRead()}>
                    Retry Faire List
                  </button>
                </>
              ) : (
                <p role="status">Loading Faires…</p>
              )
            ) : (
              <>
                <label>
                  Home Faire
                  <select
                    value={draft.homeFaireId ?? ""}
                    onChange={(e) =>
                      update({
                        homeFaireId: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                  >
                    <option value="">None</option>
                    {references.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </label>
                <details>
                  <summary>Favorite Faires ({draft.favoriteFaireIds.length}/10)</summary>
                  <label>
                    Search Faires
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </label>
                  <div className="socialProfileFaireChoices">
                    {references
                      .filter((f) => f.name.toLowerCase().includes(search.toLowerCase()))
                      .map((f) => (
                        <label key={f.id}>
                          <input
                            type="checkbox"
                            checked={draft.favoriteFaireIds.includes(f.id)}
                            disabled={
                              draft.favoriteFaireIds.length >= 10 &&
                              !draft.favoriteFaireIds.includes(f.id)
                            }
                            onChange={(e) =>
                              update({
                                favoriteFaireIds: e.target.checked
                                  ? [...draft.favoriteFaireIds, f.id]
                                  : draft.favoriteFaireIds.filter((id) => id !== f.id),
                              })
                            }
                          />
                          {f.name}
                        </label>
                      ))}
                  </div>
                </details>
              </>
            )}
          </fieldset>
          <fieldset disabled={blocked}>
            <legend>Privacy</legend>
            <label>
              <input
                type="checkbox"
                checked={draft.shareProfile}
                onChange={(e) =>
                  update({
                    shareProfile: e.target.checked,
                    ...(!e.target.checked ? { shareVisitHistory: false } : {}),
                  })
                }
              />{" "}
              Share Profile with Friends
            </label>
            <label>
              <input
                type="checkbox"
                checked={draft.shareVisitHistory}
                disabled={!draft.shareProfile}
                onChange={(e) => update({ shareVisitHistory: e.target.checked })}
              />{" "}
              Share Visit History
            </label>
            <p>
              Only accepted friends can see shared details. Visit history includes
              festival names and years after seven days, never check-in times or location.
              Neither setting shares live location.
            </p>
          </fieldset>
          <button
            className="toolbarButton toolbarButton--text"
            type="submit"
            disabled={!canSave}
          >
            Save Profile
          </button>
        </form>
      )}
      {(profile?.shareProfile || (pending?.op === "save" && pending.shareProfile)) && (
        <button
          className="toolbarButton toolbarButton--text"
          disabled={state.busy}
          onClick={() => void execute({ op: "hide" })}
        >
          Stop Sharing Now
        </button>
      )}
    </section>
  );
}
export function FriendSocialProfile({
  targetId,
  run,
}: {
  targetId: string;
  run: SocialProfileRun;
}) {
  const state = useWork(run);
  const [profile, setProfile] = useState<FaireProfile | null>(null),
    [loaded, setLoaded] = useState(false),
    [notice, setNotice] = useState(""),
    [reporting, setReporting] = useState(false),
    [reason, setReason] = useState<Reason>("harassment");
  async function load() {
    setProfile(null);
    setLoaded(false);
    setNotice("");
    const result = await state.work(async (signal, request) => {
      const value = (await request({ op: "friend", targetId }, signal)).profile;
      return { profile: value === null ? null : confirmedProfile(value, false) };
    });
    if (result) {
      setProfile(result.profile);
      setLoaded(true);
    }
  }
  useEffect(() => {
    const purge = () => {
      state.cancel();
      setProfile(null);
      setLoaded(false);
      setNotice("");
    };
    const refresh = () => {
      if (document.visibilityState === "visible" && navigator.onLine) void load();
      else purge();
    };
    refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("offline", purge);
    window.addEventListener("online", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("offline", purge);
      window.removeEventListener("online", refresh);
    };
  }, [targetId]);
  async function report() {
    if (!profile) return;
    const result = await state.work(
      async (signal, request) => {
        const value = await request(
          { op: "report", targetId, revision: profile.revision, reason },
          signal,
        );
        if (value.ok !== true) throw Error("Could not confirm the report.");
        return true;
      },
      () => {
        setProfile(null);
        setLoaded(false);
      },
    );
    if (result) {
      setReporting(false);
      setNotice("Report submitted.");
    }
  }
  return (
    <section
      className="socialProfile friendProfileCard"
      aria-label="Friend Faire Profile"
      aria-busy={state.busy}
    >
      {state.error && <p role="alert">{state.error}</p>}
      {notice && <p role="status">{notice}</p>}
      {state.busy && !profile && <p role="status">Loading Profile…</p>}
      {loaded && !profile && <p>No shared profile.</p>}
      {profile && (
        <>
          {profile.persona && (
            <p>
              <strong>Faire Name: </strong>
              {profile.persona}
            </p>
          )}
          {profile.interests && <p>{profile.interests}</p>}
          {profile.homeFaire && (
            <p>
              <strong>Home Faire: </strong>
              {profile.homeFaire.name}
            </p>
          )}
          {!!profile.favoriteFaires.length && (
            <>
              <h4>Favorite Faires</h4>
              <ul>
                {profile.favoriteFaires.map((f) => (
                  <li key={f.id}>{f.name}</li>
                ))}
              </ul>
            </>
          )}
          {!!profile.visits?.length && (
            <>
              <h4>Visit History</h4>
              <ul>
                {profile.visits.map((f) => (
                  <li key={f.id + ":" + f.year}>
                    {f.name} · {f.year}
                  </li>
                ))}
              </ul>
            </>
          )}
          {!profile.persona &&
            !profile.interests &&
            !profile.homeFaire &&
            !profile.favoriteFaires.length &&
            !profile.visits?.length && <p>No profile details.</p>}
          {reporting ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void report();
              }}
            >
              <label>
                Report reason
                <select
                  value={reason}
                  onChange={(e) => setReason(e.target.value as Reason)}
                >
                  <option value="harassment">Harassment</option>
                  <option value="objectionable">Objectionable content</option>
                  <option value="spam">Spam</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <button disabled={state.busy}>Submit Report</button>
              <button
                type="button"
                disabled={state.busy}
                onClick={() => setReporting(false)}
              >
                Cancel
              </button>
            </form>
          ) : (
            <button
              className="toolbarButton toolbarButton--text"
              disabled={state.busy}
              onClick={() => setReporting(true)}
            >
              Report Profile
            </button>
          )}
        </>
      )}
      <button
        className="toolbarButton toolbarButton--text"
        disabled={state.busy}
        onClick={() => void load()}
      >
        {state.error ? "Retry" : "Refresh Profile"}
      </button>
    </section>
  );
}
export function SocialProfileModerator({ run }: { run: SocialProfileRun }) {
  const state = useWork(run);
  const [open, setOpen] = useState(false),
    [reports, setReports] = useState<Report[] | null>(null);
  async function load(command: SocialProfileCommand = { op: "reports" }) {
    const result = await state.work(
      async (signal, request) => {
        let data = await request(command, signal);
        if (command.op === "resolve") {
          if (data.ok !== true) throw Error("Update couldn't be confirmed.");
          data = await request({ op: "reports" }, signal);
        }
        if (!Array.isArray(data.reports) || data.reports.length > 20)
          throw Error("Invalid reports response.");
        return data.reports;
      },
      () => setReports(null),
    );
    if (result) setReports(result);
  }
  return (
    <section className="friendsContent socialProfile">
      <button
        className="toolbarButton toolbarButton--text"
        onClick={() => {
          if (open) {
            state.cancel();
            setReports(null);
            setOpen(false);
          } else {
            setOpen(true);
            void load();
          }
        }}
      >
        {open ? "Close Profile Reports" : "Profile Reports"}
      </button>
      {open && (
        <>
          {state.error && <p role="alert">{state.error}</p>}
          {reports?.length === 0 && <p>No Profile Reports.</p>}
          {state.busy && <p role="status">Loading Reports…</p>}
          {reports?.map((r) => (
            <article key={r.id}>
              <p>{r.snapshot}</p>
              <p>{r.reason}</p>
              <button
                disabled={state.busy}
                onClick={() =>
                  void load({ op: "resolve", reportId: r.id, action: "dismiss" })
                }
              >
                Dismiss Report
              </button>
              <button
                disabled={state.busy}
                onClick={() => {
                  if (
                    window.confirm(
                      "Remove reported profile text and stop sharing that revision?",
                    )
                  )
                    void load({ op: "resolve", reportId: r.id, action: "remove" });
                }}
              >
                Remove Reported Profile Text
              </button>
            </article>
          ))}
          <button disabled={state.busy} onClick={() => void load()}>
            Refresh Reports
          </button>
        </>
      )}
    </section>
  );
}
