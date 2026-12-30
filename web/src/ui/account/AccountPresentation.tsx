import {
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import { useToolbarGlyphSize } from "../shared/ControlDensity";
import { AccountGuildBadge } from "./Friends";
import { flushSync } from "react-dom";

interface AccountState {
  configured: boolean;
  signedIn: boolean;
  editing: boolean;
  displayName: string;
  username?: string;
  email: string;
  role: string | null;
  photo: string | null;
}
const guest: AccountState = {
  configured: true,
  signedIn: false,
  editing: false,
  displayName: "Guest",
  email: "",
  role: null,
  photo: null,
};
let current = guest;
const subscribers = new Set<() => void>();
const subscribe = (listener: () => void) => {
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
  };
};
const getSnapshot = () => current;
const useAccount = () => useSyncExternalStore(subscribe, getSnapshot, () => guest);

export function setAccountPresentation(state: AccountState) {
  flushSync(() => {
    current = state;
    for (const listener of subscribers) listener();
  });
}
function AvatarIcon() {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const element = document.createElement("i");
    element.className = "avatarIcon";
    element.dataset.lucide = "user-round";
    ref.current?.replaceChildren(element);
    // The startup controller also hydrates icons after the CDN has loaded.
    const sdk = (
      window as Window & {
        lucide?: { createIcons: (options: { attrs: Record<string, string> }) => void };
      }
    ).lucide;
    sdk?.createIcons({ attrs: { "stroke-width": "2.1" } });
  }, []);
  return <span ref={ref} style={{ display: "contents" }} />;
}
export function AccountAvatar({ kind }: { kind: "account" | "settings" | "hero" }) {
  const state = useAccount();
  const glyphSize = useToolbarGlyphSize();
  const initial = state.signedIn
    ? (state.displayName.match(/[a-z0-9]/i)?.[0]?.toUpperCase() ?? "")
    : "";
  const variant =
    kind === "account"
      ? " settingsProfileAvatar--button"
      : kind === "hero"
        ? " settingsProfileAvatar--hero"
        : "";
  return (
    <span
      className={`settingsProfileAvatar${variant}${initial ? " has-initial" : ""}`}
      data-avatar-host={kind}
      style={
        kind === "account"
          ? ({ "--renfo-avatar-glyph": `${glyphSize}px` } as CSSProperties)
          : undefined
      }
      data-lg-ignore
      aria-hidden="true"
    >
      <span className="avatarInitial" hidden={!initial}>
        {initial}
      </span>
      <AvatarIcon />
      {state.signedIn && state.photo && (
        <AvatarPhoto key={state.photo} url={state.photo} />
      )}
    </span>
  );
}
function AvatarPhoto({ url }: { url: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? null : (
    <img className="avatarPhoto" alt="" src={url} onError={() => setFailed(true)} />
  );
}
export function SettingsProfileIdentity() {
  const state = useAccount();
  return (
    <span className="settingsProfileCopy">
      <span className="settingsProfileIdentity">
        <span id="settingsProfileName">
          {state.signedIn ? state.displayName : "Guest"}
        </span>
        <span
          id="authUserRole"
          hidden={!state.configured || !state.signedIn || !state.role}
          data-role={
            state.configured && state.signedIn ? (state.role ?? undefined) : undefined
          }
        >
          {state.role?.toUpperCase() ?? ""}
        </span>
      </span>
      <span id="settingsProfileSubtitle">
        {state.signedIn
          ? state.email || "Account"
          : state.configured
            ? "Sign in"
            : "Account unavailable"}
      </span>
    </span>
  );
}
export function AccountHeroIdentity() {
  const state = useAccount();
  const showBadge = state.signedIn && !state.editing;
  const distinctUsername =
    showBadge && state.username && state.username !== state.displayName;
  return (
    <>
      <p id="authHeroName" hidden={state.signedIn && state.editing}>
        <span className="accountIdentityLine">
          <span>{state.signedIn ? state.displayName : "Guest"}</span>
          {showBadge && !distinctUsername && <AccountGuildBadge />}
        </span>
      </p>
      {distinctUsername && (
        <p className="accountHeroUsername">
          <span className="accountIdentityLine">
            <span>{state.username}</span>
            <AccountGuildBadge />
          </span>
        </p>
      )}
      <p id="authUserEmail" hidden={!state.signedIn || state.editing || !state.email}>
        {state.signedIn ? state.email : ""}
      </p>
      <p id="authHeroSubtitle" hidden />
    </>
  );
}
export function AccountTitle() {
  const state = useAccount();
  return <>{state.signedIn && state.editing ? "Edit Account" : "Account"}</>;
}
