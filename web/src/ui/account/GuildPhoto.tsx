import { useEffect, useRef, useState } from "react";
export const MAX_GUILD_PHOTO_BYTES = 5 * 1024 * 1024;
export type GuildPhotoRun = {
  upload(
    guildId: string,
    photoId: string,
    file: File,
    signal: AbortSignal,
  ): Promise<void>;
  cancel(guildId: string, photoId: string, signal: AbortSignal): Promise<void>;
  read(id: string, signal: AbortSignal, report?: boolean): Promise<Blob>;
};
export function GuildPrivatePhoto({
  id,
  run,
  report = false,
}: {
  id: string;
  run: GuildPhotoRun;
  report?: boolean;
}) {
  const [near, setNear] = useState(false),
    [active, setActive] = useState(
      document.visibilityState === "visible" && navigator.onLine,
    ),
    [src, setSrc] = useState<string | null>(null),
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0);
  const host = useRef<HTMLDivElement>(null),
    latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    if (!host.current) return;
    if (typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => setNear(entries.some((x) => x.isIntersecting)),
      { rootMargin: "120px" },
    );
    observer.observe(host.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const refresh = () =>
      setActive(document.visibilityState === "visible" && navigator.onLine);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener("offline", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", refresh);
    };
  }, []);
  useEffect(() => {
    setSrc(null);
    setError("");
    if (!near || !active) return;
    const ctrl = new AbortController();
    let objectURL: string | null = null;
    void latest.current
      .read(id, AbortSignal.any([ctrl.signal, AbortSignal.timeout(15000)]), report)
      .then((blob) => {
        if (!ctrl.signal.aborted) {
          objectURL = URL.createObjectURL(blob);
          setSrc(objectURL);
        }
      })
      .catch((err) => {
        if (!ctrl.signal.aborted)
          setError(err instanceof Error ? err.message : "Photo unavailable.");
      });
    return () => {
      ctrl.abort();
      if (objectURL) URL.revokeObjectURL(objectURL);
    };
  }, [id, near, active, attempt, report]);
  return (
    <div
      ref={host}
      className="guildPrivatePhoto"
      aria-label={report ? "Reported photo" : "Guild post photo"}
    >
      {near && active && src ? (
        <img src={src} alt={report ? "Reported Guild photo" : "Guild post photo"} />
      ) : near && active && error ? (
        <button type="button" onClick={() => setAttempt((n) => n + 1)}>
          {error} Retry
        </button>
      ) : near && active ? (
        <p role="status">Loading Photo…</p>
      ) : null}
    </div>
  );
}
