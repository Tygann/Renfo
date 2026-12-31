import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import { GlassButton } from "@tygann/glasskit/react";
import { glassControlThemes } from "@tygann/glasskit/theme";
import { IconToolbarButton } from "../shared/TouchToolbar";
import { StockToolbarGlyph } from "../shared/StockToolbarGlyph";
import {
  festivalCardModel,
  renderFestivalCard,
  type FestivalCardInput,
  type FestivalCardModel,
  type RenderedFestivalCard,
} from "../../features/festival-card";

const HISTORY_KEY = "renfoFestivalCard";
type OpenCard = {
  model: FestivalCardModel;
  token: string;
  opener: HTMLElement | null;
  pushed: boolean;
};
let card: OpenCard | null = null;
let sequence = 0;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const publish = (value: OpenCard | null) => {
  card = value;
  listeners.forEach((fn) => fn());
};

export function openFestivalCard(input: FestivalCardInput, opener: HTMLElement | null) {
  if (card) return;
  const token = String(++sequence);
  let pushed = false;
  try {
    history.pushState({ ...history.state, [HISTORY_KEY]: token }, "", location.href);
    pushed = true;
  } catch {
    /* Native close works even if navigation history is unavailable. */
  }
  publish({ model: festivalCardModel(input), token, opener, pushed });
}

function closeFestivalCard(goBack: boolean) {
  if (!card) return;
  const previous = card;
  publish(null);
  if (previous.pushed && history.state?.[HISTORY_KEY] === previous.token) {
    if (goBack) history.back();
    else {
      const state = { ...history.state };
      delete state[HISTORY_KEY];
      history.replaceState(state, "", location.href);
    }
  }
}

export function dismissFestivalCardForSelection(id: string | number | null | undefined) {
  if (card && card.model.id !== String(id ?? "")) closeFestivalCard(false);
}

const bodyButton = glassControlThemes.bodyButton as CSSProperties;

function canShareFile(file: File | null) {
  if (
    !file ||
    typeof navigator.share !== "function" ||
    typeof navigator.canShare !== "function"
  )
    return false;
  try {
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

function FestivalCardModal({ open }: { open: OpenCard }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [rendered, setRendered] = useState<{
    card: RenderedFestivalCard;
    url: string;
    file: File | null;
  } | null>(null);
  const [error, setError] = useState(false);
  const [sharing, setSharing] = useState(false);
  const shareBusy = useRef(false);
  const alive = useRef(true);
  const [status, setStatus] = useState("");
  const { model } = open;

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    alive.current = true;
    node.showModal();
    node.querySelector<HTMLElement>("[data-card-close]")?.focus();
    const back = () => closeFestivalCard(false);
    window.addEventListener("popstate", back);
    return () => {
      alive.current = false;
      window.removeEventListener("popstate", back);
      if (node.open) node.close();
      if (open.opener?.isConnected && !open.opener.closest("[hidden], [inert]"))
        open.opener.focus();
    };
  }, [open]);

  useEffect(() => {
    const controller = new AbortController();
    let url: string | null = null;
    setRendered(null);
    setError(false);
    setStatus("");
    void renderFestivalCard(model, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(result.blob);
        const file =
          typeof File === "function"
            ? new File([result.blob], model.filename, { type: "image/png" })
            : null;
        setRendered({ card: result, url, file });
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [model, attempt]);

  const note =
    rendered && (!rendered.card.artwork.banner || !rendered.card.artwork.logo)
      ? !rendered.card.artwork.banner && !rendered.card.artwork.logo
        ? "Festival artwork is unavailable. The card uses neutral Renfo artwork."
        : !rendered.card.artwork.banner
          ? "Festival banner unavailable. The card uses a neutral background."
          : "Festival logo unavailable. The card uses the Renfo mark."
      : "";
  const shareAvailable = canShareFile(rendered?.file ?? null);
  const download = () => {
    if (!rendered) return;
    const link = document.createElement("a");
    link.href = rendered.url;
    link.download = model.filename;
    document.body.append(link);
    link.click();
    link.remove();
    setStatus("Festival card prepared for download.");
  };
  const share = async () => {
    if (!rendered?.file || !shareAvailable || shareBusy.current) return;
    shareBusy.current = true;
    setSharing(true);
    setStatus("");
    try {
      await navigator.share({ files: [rendered.file], title: model.name });
      if (alive.current) setStatus("Share completed.");
    } catch (err) {
      if (alive.current)
        setStatus(
          (err as Error)?.name === "AbortError"
            ? "Sharing cancelled."
            : "Sharing failed. You can download the PNG instead.",
        );
    } finally {
      shareBusy.current = false;
      if (alive.current) setSharing(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      className="festivalCardDialog"
      aria-label="Festival Card"
      onCancel={(event) => {
        event.preventDefault();
        closeFestivalCard(true);
      }}
    >
      <header className="festivalCardHeader">
        <h2>Festival Card</h2>
        <IconToolbarButton
          data-card-close=""
          type="button"
          aria-label="Close festival card"
          onClick={() => closeFestivalCard(true)}
        >
          <StockToolbarGlyph name="x" />
        </IconToolbarButton>
      </header>
      <div className="festivalCardPreview" aria-busy={!rendered && !error}>
        {rendered ? (
          <img
            src={rendered.url}
            alt={`Festival card for ${model.name}`}
            width={750}
            height={1050}
            data-lg-ignore
          />
        ) : (
          <p role="status">
            {error ? "Could not make the festival card." : "Preparing festival card…"}
          </p>
        )}
      </div>
      <p className="festivalCardVisuallyHidden">
        {model.name}. {model.location || "Location not listed"}.{" "}
        {model.dates || "Dates not listed"}.
        {model.year !== null
          ? ` Established ${model.year}.`
          : " Established year not listed."}
        {model.age !== null ? ` Approximately ${model.age} years old.` : ""}
        {model.description
          ? ` ${model.description}`
          : " No festival description available."}
      </p>
      {note && (
        <p className="festivalCardNote" role="status">
          {note}
        </p>
      )}
      <div className="festivalCardActions">
        {(error || note) && (
          <GlassButton
            type="button"
            style={bodyButton}
            disabled={sharing}
            onClick={() => setAttempt((n) => n + 1)}
          >
            {error ? "Retry" : "Retry artwork"}
          </GlassButton>
        )}
        {shareAvailable && (
          <GlassButton
            type="button"
            style={bodyButton}
            disabled={sharing}
            onClick={() => void share()}
            aria-busy={sharing || undefined}
          >
            Share PNG
          </GlassButton>
        )}
        <GlassButton
          type="button"
          style={bodyButton}
          tint="#0059b8"
          data-renfo-live-native-preserve=""
          disabled={!rendered || sharing}
          onClick={download}
        >
          Download PNG
        </GlassButton>
      </div>
      {status && (
        <p className="festivalCardNote" role="status" aria-live="polite">
          {status}
        </p>
      )}
    </dialog>
  );
}

export function FestivalCardDialog() {
  const open = useSyncExternalStore(
    subscribe,
    () => card,
    () => null,
  );
  return open ? <FestivalCardModal key={open.token} open={open} /> : null;
}
