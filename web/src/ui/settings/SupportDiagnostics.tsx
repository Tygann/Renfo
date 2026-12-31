import { GlassButton, GlassSurface } from "@tygann/glasskit/react";
import { glassControlThemes } from "@tygann/glasskit/theme";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { formatBuildIdentifier } from "../about/BuildIdentifier";
import { AppIcon } from "../shared/AppIcon";
import { useRoute } from "./SettingsRoute";
import "../../../styles/support-diagnostics.css";

type Environment = {
  userAgent: string;
  touchPoints: number;
  online?: boolean;
  standalone?: boolean;
  locationAvailable?: boolean;
  revision?: string | null;
  build?: string | null;
};

// Raw browser identification is only an input to fixed categories. Never put
// raw user agents, URLs, account details, exact device models or location data
// into a support summary.
export function supportSummary(environment: Environment): string {
  const ua = environment.userAgent;
  const ipad = /iPad/i.test(ua) || (/Macintosh/i.test(ua) && environment.touchPoints > 1);
  const appleMobile = ipad || /iPhone|iPod/i.test(ua);
  const android = /Android/i.test(ua);
  const os = appleMobile
    ? "iOS / iPadOS"
    : android
      ? "Android"
      : /CrOS/i.test(ua)
        ? "ChromeOS"
        : /Windows/i.test(ua)
          ? "Windows"
          : /Macintosh|Mac OS X/i.test(ua)
            ? "macOS"
            : /Linux/i.test(ua)
              ? "Linux"
              : "Unknown";
  const browser = /Edg(?:A|iOS)?\//i.test(ua)
    ? "Edge"
    : /OPR\/|Opera|OPiOS/i.test(ua)
      ? "Opera"
      : /SamsungBrowser\//i.test(ua)
        ? "Samsung Internet"
        : /Firefox\/|FxiOS\//i.test(ua)
          ? "Firefox"
          : /Chrome\/|CriOS\//i.test(ua)
            ? "Chrome"
            : /Safari\/.*Version\/|Version\/.*Safari\//i.test(ua)
              ? "Safari"
              : /Chromium\//i.test(ua)
                ? "Chromium"
                : "Unknown";
  const device =
    ipad || (android && !/Mobile/i.test(ua))
      ? "Tablet"
      : appleMobile || android || /Mobile/i.test(ua)
        ? "Phone"
        : os === "Unknown"
          ? "Unknown"
          : "Desktop";
  const build = formatBuildIdentifier(environment.revision, environment.build);
  const details = [
    "Renfo Web",
    build ?? "Build unknown",
    ...(build && environment.revision
      ? [`Revision ${environment.revision.slice(0, 10)}`]
      : []),
    `Browser: ${browser}`,
    `Operating system: ${os}`,
    `Device class: ${device}`,
    `Connection: ${environment.online === true ? "Browser reports online" : environment.online === false ? "Offline" : "Unknown"}`,
    `Display mode: ${environment.standalone === true ? "Standalone app" : environment.standalone === false ? "Browser (installation not known)" : "Unknown"}`,
  ];
  if (environment.locationAvailable !== undefined) {
    details.push(
      `Browser location capability: ${environment.locationAvailable ? "Available (permission not checked)" : "Unavailable"}`,
    );
  }
  return details.join("\n");
}

function currentSummary() {
  const nav = navigator as Navigator & { standalone?: boolean };
  const meta = (name: string) =>
    document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content;
  let standalone: boolean | undefined;
  let locationAvailable: boolean | undefined;
  try {
    standalone =
      nav.standalone === true ||
      (typeof window.matchMedia === "function"
        ? window.matchMedia("(display-mode: standalone)").matches
        : undefined);
  } catch {
    // Some restricted browser environments do not expose display-mode.
  }
  try {
    // Capability only. Do not ask either the Permissions API or Location Services.
    locationAvailable = typeof nav.geolocation?.getCurrentPosition === "function";
  } catch {
    // Omit capability if the host does not expose it.
  }
  return supportSummary({
    userAgent: nav.userAgent ?? "",
    touchPoints: nav.maxTouchPoints ?? 0,
    online: nav.onLine,
    standalone,
    locationAvailable,
    revision: meta("renfo-build"),
    build: meta("renfo-build-number"),
  });
}

export function supportEmailLink(summary?: string) {
  const subject = encodeURIComponent("Renfo Web Support");
  const body = summary
    ? `&body=${encodeURIComponent(`\n\nSupport summary:\n${summary}`)}`
    : "";
  return `mailto:support@renfo.app?subject=${subject}${body}`;
}

export function SupportDiagnostics() {
  const route = useRoute();
  const [open, setOpen] = useState(false);
  const [summary, setSummary] = useState("");
  const [include, setInclude] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copying" | "copied" | "failed">(
    "idle",
  );
  const previewId = useId();
  const textarea = useRef<HTMLTextAreaElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const copyGeneration = useRef(0);
  const copyPending = useRef(false);
  const close = useCallback(() => {
    copyGeneration.current++;
    copyPending.current = false;
    setOpen(false);
    setInclude(false);
    setSummary("");
    setCopyState("idle");
  }, []);
  useEffect(() => {
    if (route !== "settings") close();
  }, [route, close]);
  useEffect(() => {
    if (!open) return;
    const update = () => {
      setSummary(currentSummary());
      if (!copyPending.current) setCopyState("idle");
    };
    const modal = trigger.current?.closest("#authModal");
    const observer = new MutationObserver(() => {
      if (modal?.hasAttribute("hidden")) close();
    });
    if (modal) observer.observe(modal, { attributes: true, attributeFilter: ["hidden"] });
    const dismissHidden = () => {
      if (document.visibilityState === "hidden") close();
    };
    document.addEventListener("visibilitychange", dismissHidden);
    window.addEventListener("pagehide", close);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", dismissHidden);
      window.removeEventListener("pagehide", close);
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, [open, close]);

  async function copy() {
    if (copyPending.current) return;
    copyPending.current = true;
    const generation = ++copyGeneration.current;
    setCopyState("copying");
    try {
      await navigator.clipboard.writeText(summary);
      if (generation === copyGeneration.current) setCopyState("copied");
    } catch {
      if (generation === copyGeneration.current) {
        setCopyState("failed");
        textarea.current?.focus();
        textarea.current?.select();
      }
    } finally {
      if (generation === copyGeneration.current) copyPending.current = false;
    }
  }

  return (
    <>
      <button
        id="settingsSupportBtn"
        ref={trigger}
        type="button"
        className="settingsRow panelRow panelRow--interactive sectionRow"
        aria-expanded={open}
        aria-controls={open ? previewId : undefined}
        onClick={() => {
          if (open) close();
          else {
            setSummary(currentSummary());
            setOpen(true);
          }
        }}
      >
        <span
          className="settingsRowIcon panelRowIcon sectionRowIcon"
          data-tint="purple"
          aria-hidden="true"
        >
          <AppIcon name="message-square-more" weight="fill" />
        </span>
        <span className="settingsRowCopy panelRowCopy sectionRowBody">
          <span className="settingsRowLabel panelRowLabel sectionRowTitle">
            Contact Support
          </span>
        </span>
        <span
          className="settingsChevron panelRowTrailing sectionRowTrailing"
          aria-hidden="true"
        >
          <span className="sectionDisclosureIndicator">
            <AppIcon name="chevron-right" rotation={open ? 90 : undefined} />
          </span>
        </span>
      </button>
      {open && (
        <section
          id={previewId}
          aria-label="Support details"
          className="panelRow supportDiagnosticsPanel"
        >
          <p className="sectionContentText">
            You can contact support with or without the optional summary below. Review it
            before sharing.
          </p>
          <label className="supportSummaryLabel">
            <span className="sectionRowTitle">Support summary</span>
            <textarea ref={textarea} readOnly rows={8} value={summary} />
          </label>
          <p className="sectionRowMeta">
            No account details, logs, or precise location are included.
          </p>
          <label className="supportIncludeRow fieldRow--toggle">
            <span>Include summary in email</span>
            <input
              type="checkbox"
              role="switch"
              className="fieldRowToggleInput"
              checked={include}
              onChange={(event) => setInclude(event.currentTarget.checked)}
            />
          </label>
          <div className="supportDiagnosticsActions">
            <GlassButton
              type="button"
              style={glassControlThemes.bodyButton as CSSProperties}
              onClick={() => void copy()}
              disabled={copyState === "copying"}
              aria-busy={copyState === "copying" || undefined}
            >
              Copy summary
            </GlassButton>
            <GlassSurface
              as="a"
              radius="capsule"
              className="supportEmailAction"
              href={supportEmailLink(include ? summary : undefined)}
              data-renfo-live-native-face=""
            >
              Open Email
            </GlassSurface>
          </div>
          <p className="sectionRowMeta" role="status">
            {copyState === "copied"
              ? "Support summary copied."
              : copyState === "failed"
                ? "Couldn’t copy automatically. The summary is selected so you can copy it manually."
                : copyState === "copying"
                  ? "Copying…"
                  : ""}
          </p>
        </section>
      )}
    </>
  );
}
