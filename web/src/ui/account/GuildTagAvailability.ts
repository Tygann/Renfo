import { useEffect, useRef, useState } from "react";
import { validGuildTag } from "./GuildIdentity";

export const tagAvailabilityDelay = 900;
const resultLifetime = 30_000;
const requestTimeout = 8_000;
export type TagAvailability = {
  kind: "idle" | "invalid" | "checking" | "available" | "unavailable" | "error";
  message: string;
  retryable?: boolean;
};
type Checked = { key: string; value: TagAvailability };
const idle: TagAvailability = { kind: "idle", message: "" };
const invalid: TagAvailability = {
  kind: "invalid",
  message: "Use 3–6 letters or digits, starting with a letter.",
};
const checking: TagAvailability = { kind: "checking", message: "Checking availability…" };
function statusFor(available: boolean): TagAvailability {
  return available
    ? { kind: "available", message: "Tag is available." }
    : { kind: "unavailable", message: "Tag is unavailable. Choose another." };
}
function isForeground() {
  return document.visibilityState === "visible" && navigator.onLine;
}
export function useGuildTagAvailability({
  tag,
  existingTag,
  scope,
  active,
  check,
}: {
  tag: string;
  existingTag?: string;
  scope: string;
  active: boolean;
  check: (tag: string, signal: AbortSignal) => Promise<boolean>;
}) {
  const [foreground, setForeground] = useState(isForeground);
  const [result, setResult] = useState<Checked | null>(null);
  const [retryVersion, setRetryVersion] = useState(0);
  const cache = useRef<{
    scope: string;
    values: Map<string, { expires: number; value: TagAvailability }>;
  }>({ scope, values: new Map() });
  const checkRef = useRef(check);
  checkRef.current = check;
  const normalized = tag.toUpperCase();
  const valid = validGuildTag(tag);
  const previous = existingTag?.toUpperCase();
  const key = `${scope}:${normalized}`;
  const eligible = active && foreground && valid && normalized !== previous;
  useEffect(() => {
    const update = () => setForeground(isForeground());
    document.addEventListener("visibilitychange", update);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  useEffect(() => {
    if (cache.current.scope !== scope) cache.current = { scope, values: new Map() };
    if (!eligible) return;
    const cached = cache.current.values.get(normalized);
    if (cached && cached.expires > Date.now()) {
      setResult({ key, value: cached.value });
      return;
    }
    const controller = new AbortController();
    let alive = true;
    // The request is advisory and never acquires the mutation lock. A stale
    // query cannot replace the current editor's status, even if transport ignores abort.
    setResult({ key, value: checking });
    const timer = window.setTimeout(async () => {
      if (!alive || !isForeground()) return;
      const signal = AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(requestTimeout),
      ]);
      const save = (value: TagAvailability, expires: number) => {
        if (!alive || controller.signal.aborted || !isForeground()) return;
        cache.current.values.set(normalized, { expires, value });
        if (cache.current.values.size > 30)
          cache.current.values.delete(cache.current.values.keys().next().value!);
        setResult({ key, value });
      };
      const onAbort = () => {
        if (!controller.signal.aborted)
          save(
            { kind: "error", message: "Could not check availability.", retryable: true },
            Infinity,
          );
      };
      signal.addEventListener("abort", onAbort, { once: true });
      try {
        const available = await checkRef.current(normalized, signal);
        if (!alive || signal.aborted || !isForeground()) return;
        const value = statusFor(available);
        save(value, Date.now() + resultLifetime);
      } catch (err) {
        if (!alive || controller.signal.aborted || !isForeground()) return;
        const status =
          typeof err === "object" && err !== null && "status" in err
            ? err.status
            : undefined;
        if (status === 401 || status === 403) {
          save(
            { kind: "error", message: "Sign in to check tag availability." },
            Infinity,
          );
          return;
        }
        if (status === 400) {
          save({ kind: "invalid", message: "Choose a different tag." }, Infinity);
          return;
        }
        save(
          {
            kind: "error",
            message:
              status === 429
                ? "Please wait before trying again."
                : "Could not check availability.",
            retryable: true,
          },
          Infinity,
        );
      } finally {
        signal.removeEventListener("abort", onAbort);
      }
    }, tagAvailabilityDelay);
    return () => {
      alive = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [eligible, key, normalized, scope, retryVersion]);
  const value =
    tag && !valid
      ? invalid
      : !eligible
        ? idle
        : result?.key === key
          ? result.value
          : checking;
  const retry = () => {
    if (value.kind === "error" && value.retryable) {
      cache.current.values.delete(normalized);
      setRetryVersion((n) => n + 1);
    }
  };
  return { value, retry };
}
