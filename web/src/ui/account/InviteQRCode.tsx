import qrcode from "qrcode-generator";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { isInvitationOrigin } from "./InvitationOrigin";
import { SocialAction } from "./SocialPresentation";
import { AppIcon } from "../shared/AppIcon";
import "./InviteQRCode.css";

type InviteKind = "guild" | "meetup" | "friend";
const quietZone = 4;

// The encoder never receives a pasted URL or an arbitrary origin. Only an
// already confirmed invite on the same approved origins as the existing parser.
export function inviteLinkKind(value: string): InviteKind | null {
  try {
    const u = new URL(value);
    if (
      !isInvitationOrigin(u.origin) ||
      u.username ||
      u.password ||
      u.pathname !== "/" ||
      u.search ||
      u.href !== value
    )
      return null;
    if (
      /^#guild=[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
        u.hash,
      )
    )
      return "guild";
    if (/^#meetup=[a-f0-9]{32}$/i.test(u.hash)) return "meetup";
    if (u.origin === "https://web.renfo.app" && /^#friend=[a-f0-9]{32}$/i.test(u.hash))
      return "friend";
  } catch {
    /* Invalid links are not presented or encoded. */
  }
  return null;
}
export function inviteQRCode(value: string) {
  if (!inviteLinkKind(value)) return null;
  const qr = qrcode(0, "M");
  qr.addData(value, "Byte");
  qr.make();
  const count = qr.getModuleCount();
  // Integer module coordinates with a full four-module quiet zone.
  const cells: string[] = [];
  for (let y = 0; y < count; y++)
    for (let x = 0; x < count; x++) {
      if (qr.isDark(y, x)) cells.push(`M${x + quietZone} ${y + quietZone}h1v1h-1z`);
    }
  return { size: count + 2 * quietZone, path: cells.join("") };
}

export function InviteQRCode({
  link,
  deadline,
  disabled = false,
  label = "Invite link",
  inputId,
  description,
}: {
  link: string;
  deadline: number;
  disabled?: boolean;
  label?: string;
  inputId?: string;
  description?: string;
}) {
  const id = useId(),
    input = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  const inFlight = useRef(false);
  const [expired, setExpired] = useState(deadline <= performance.now());
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const valid = !!inviteLinkKind(link);
  const current = valid && !expired && deadline > performance.now();
  const qr = useMemo(() => (current ? inviteQRCode(link) : null), [link, current]);
  useEffect(() => {
    alive.current = true;
    const check = () => setExpired(deadline <= performance.now());
    check();
    const timeout = window.setTimeout(check, Math.max(0, deadline - performance.now()));
    document.addEventListener("visibilitychange", check);
    return () => {
      alive.current = false;
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", check);
    };
  }, [deadline]);
  const allowed = () =>
    alive.current &&
    !disabled &&
    !inFlight.current &&
    valid &&
    deadline > performance.now();
  const shareData = { url: link };
  let canShare = false;
  if (
    current &&
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function"
  ) {
    try {
      canShare = !navigator.canShare || navigator.canShare(shareData);
    } catch {
      /* Use Copy Link when sharing is unavailable. */
    }
  }
  async function copy() {
    if (!allowed()) return;
    inFlight.current = true;
    setPending(true);
    setNotice("");
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable.");
      await navigator.clipboard.writeText(link);
      if (alive.current && deadline > performance.now())
        setNotice("Invitation link copied.");
    } catch {
      if (alive.current && deadline > performance.now()) {
        input.current?.focus();
        input.current?.select();
        setNotice("Copy the selected invitation link manually.");
      }
    } finally {
      inFlight.current = false;
      if (alive.current) setPending(false);
    }
  }
  async function share() {
    if (!allowed() || !canShare) return;
    inFlight.current = true;
    setPending(true);
    setNotice("");
    try {
      await navigator.share(shareData);
    } catch (error) {
      if (
        alive.current &&
        deadline > performance.now() &&
        !(error instanceof DOMException && error.name === "AbortError")
      )
        setNotice("Could not share. Copy the invitation link instead.");
    } finally {
      inFlight.current = false;
      if (alive.current) setPending(false);
    }
  }
  if (!valid) return <p role="status">Invitation link unavailable.</p>;
  if (!current || !qr)
    return (
      <p role="status">This invitation may have expired. Create a new invitation.</p>
    );
  return (
    <div className="inviteQRCode">
      <svg
        role="img"
        aria-label="Invitation QR code"
        viewBox={`0 0 ${qr.size} ${qr.size}`}
        width="180"
        height="180"
        shapeRendering="crispEdges"
      >
        <rect width={qr.size} height={qr.size} fill="#fff" />
        <path d={qr.path} fill="#000" />
      </svg>
      <label htmlFor={inputId ?? id}>{label}</label>
      <input
        ref={input}
        id={inputId ?? id}
        readOnly
        value={link}
        onFocus={(event) => event.currentTarget.select()}
      />
      {description && <p className="inviteQRCodeHelp">{description}</p>}
      {new URL(link).hostname === "dev.renfo.app" && (
        <p className="inviteQRCodeHelp">
          Preview invitation: opens Renfo Dev in a browser. Native Renfo accepts
          production invitations.
        </p>
      )}
      <div className="inviteQRCodeActions">
        <SocialAction
          type="button"
          disabled={disabled || pending}
          onClick={() => void copy()}
        >
          <AppIcon name="clipboard-list" width={18} height={18} /> Copy Link
        </SocialAction>
        {canShare && (
          <SocialAction
            type="button"
            disabled={disabled || pending}
            onClick={() => void share()}
          >
            <AppIcon name="share-2" width={18} height={18} /> Share Invitation
          </SocialAction>
        )}
      </div>
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}
