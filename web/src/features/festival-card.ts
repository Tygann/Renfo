// A single origin-clean canvas is both the card preview and the downloadable
// PNG. No DOM screenshot libraries, remote renderer, or private data involved.
export const FESTIVAL_CARD_WIDTH = 750;
export const FESTIVAL_CARD_HEIGHT = 1050;
const ASSET_ORIGIN = "https://assets.renfo.app";
const FALLBACK_LOGO = "/assets/images/renfo-logo.png";
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;

export type FestivalCardInput = {
  id: string | number;
  name?: string | null;
  slug?: string | null;
  city?: string | null;
  state?: string | null;
  established?: number | null;
  dateBegin?: string | null;
  dateEnd?: string | null;
  description?: string | null;
  logoUrl?: string | null;
  bannerUrl?: string | null;
};

export type FestivalCardModel = {
  id: string;
  name: string;
  location: string;
  dates: string;
  year: number | null;
  age: number | null;
  description: string;
  logoUrl: string | null;
  bannerUrl: string | null;
  filename: string;
};

function cleanText(value: unknown, limit: number) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

// Existing asset helpers may accept explicit external URLs for normal display.
// For an exported PNG, only Renfo's already-approved asset origin is allowed.
export function approvedCardAssetUrl(value: unknown): string | null {
  try {
    const url = new URL(String(value ?? ""));
    if (
      url.origin !== ASSET_ORIGIN ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !/\.(?:png|jpe?g|webp)$/i.test(url.pathname)
    )
      return null;
    return url.href;
  } catch {
    return null;
  }
}

function dateParts(value: string | null | undefined) {
  const match = String(value ?? "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]),
    month = Number(match[2]),
    day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
    ? { date, month, day }
    : null;
}

export function festivalCardModel(
  input: FestivalCardInput,
  now = new Date(),
): FestivalCardModel {
  const name = cleanText(input.name, 320) || "Festival";
  const slug = cleanText(input.slug || name, 160)
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100)
    .replace(/-+$/, "");
  const location = [cleanText(input.city, 100), cleanText(input.state, 40)]
    .filter(Boolean)
    .join(", ");
  const year =
    typeof input.established === "number" &&
    Number.isInteger(input.established) &&
    input.established >= 1500 &&
    input.established <= now.getFullYear()
      ? input.established
      : null;
  const start = dateParts(input.dateBegin),
    end = dateParts(input.dateEnd);
  const format = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  let dates = start ? format.format(start.date) : "";
  if (start && end && end.date.getTime() > start.date.getTime())
    dates += " – " + format.format(end.date);
  let age: number | null = null;
  if (year !== null && start) {
    const beforeAnniversary =
      now.getMonth() + 1 < start.month ||
      (now.getMonth() + 1 === start.month && now.getDate() < start.day);
    const calculated = now.getFullYear() - year - (beforeAnniversary ? 1 : 0);
    if (calculated >= 0) age = calculated;
  }
  return {
    id: String(input.id),
    name,
    location,
    dates,
    year,
    age,
    description: cleanText(input.description, 3000),
    logoUrl: approvedCardAssetUrl(input.logoUrl),
    bannerUrl: approvedCardAssetUrl(input.bannerUrl),
    filename: `renfo-${slug || "festival"}-card.png`,
  };
}

type LoadedImage = {
  source: CanvasImageSource;
  width: number;
  height: number;
  close: () => void;
};
type Artwork = { banner: boolean; logo: boolean };
export type RenderedFestivalCard = { blob: Blob; artwork: Artwork };

function abortError() {
  return new DOMException("Card request cancelled", "AbortError");
}

async function fetchImage(
  url: string | null,
  signal: AbortSignal,
): Promise<LoadedImage | null> {
  if (!url) return null;
  if (signal.aborted) throw abortError();
  const request = new AbortController();
  const cancel = () => request.abort();
  signal.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(cancel, 6000);
  let loaded: LoadedImage | null = null;
  try {
    // An opaque response or redirected URL can never be used for the export.
    const response = await fetch(url, {
      mode: "cors",
      credentials: "omit",
      redirect: "error",
      signal: request.signal,
    });
    const mime = (response.headers.get("content-type") || "").split(";")[0].trim();
    const size = Number(response.headers.get("content-length") || 0);
    if (
      !response.ok ||
      response.type === "opaque" ||
      !/^image\/(png|jpeg|webp)$/i.test(mime) ||
      size > MAX_IMAGE_BYTES
    )
      return null;
    const blob = await response.blob();
    if (!blob.size || blob.size > MAX_IMAGE_BYTES || request.signal.aborted) return null;
    if (typeof createImageBitmap === "function") {
      try {
        const bmp = await createImageBitmap(blob);
        loaded = {
          source: bmp,
          width: bmp.width,
          height: bmp.height,
          close: () => bmp.close(),
        };
      } catch {
        /* Browser may support the image element decoder instead. */
      }
    }
    if (!loaded && !request.signal.aborted) {
      const objectUrl = URL.createObjectURL(blob);
      const img = new Image();
      try {
        await new Promise<void>((resolve, reject) => {
          const abort = () => {
            img.src = "";
            reject(abortError());
          };
          const finish = () => request.signal.removeEventListener("abort", abort);
          img.onload = () => {
            finish();
            resolve();
          };
          img.onerror = () => {
            finish();
            reject(new Error("Image decode failed"));
          };
          request.signal.addEventListener("abort", abort, { once: true });
          if (request.signal.aborted) abort();
          else img.src = objectUrl;
        });
        loaded = {
          source: img,
          width: img.naturalWidth,
          height: img.naturalHeight,
          close: () => URL.revokeObjectURL(objectUrl),
        };
      } catch {
        URL.revokeObjectURL(objectUrl);
      }
    }
    if (
      loaded &&
      (request.signal.aborted ||
        !loaded.width ||
        !loaded.height ||
        loaded.width > 4096 ||
        loaded.height > 4096 ||
        loaded.width * loaded.height > 16000000)
    ) {
      loaded.close();
      loaded = null;
    }
    if (signal.aborted) throw abortError();
    return loaded;
  } catch {
    (loaded as LoadedImage | null)?.close();
    if (signal.aborted) throw abortError();
    return null;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}

function drawImageFitted(
  ctx: CanvasRenderingContext2D,
  image: LoadedImage,
  x: number,
  y: number,
  w: number,
  h: number,
  cover = false,
) {
  const scale = (cover ? Math.max : Math.min)(w / image.width, h / image.height);
  const iw = image.width * scale,
    ih = image.height * scale;
  ctx.drawImage(image.source, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}

export function wrapCardText(
  ctx: Pick<CanvasRenderingContext2D, "measureText">,
  value: string,
  maxWidth: number,
  maxLines: number,
) {
  const lines: string[] = [];
  let current = "";
  let omitted = false;
  const words = cleanText(value, 4000).split(" ").filter(Boolean);
  const append = (piece: string) => {
    const candidate = current ? `${current} ${piece}` : piece;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
      return true;
    }
    if (current) lines.push(current);
    current = piece;
    if (lines.length >= maxLines) {
      omitted = true;
      return false;
    }
    return true;
  };
  outer: for (const word of words) {
    if (ctx.measureText(word).width <= maxWidth) {
      if (!append(word)) break;
      continue;
    }
    // Long unbroken text is broken at code points, not clipped.
    if (current) {
      lines.push(current);
      current = "";
    }
    if (lines.length >= maxLines) {
      omitted = true;
      break;
    }
    for (const char of word) {
      if (current && ctx.measureText(current + char).width > maxWidth) {
        lines.push(current);
        current = "";
        if (lines.length >= maxLines) {
          omitted = true;
          break outer;
        }
      }
      current += char;
    }
  }
  if (!omitted && current && lines.length < maxLines) lines.push(current);
  if (omitted && lines.length) {
    let end = lines.length - 1,
      line = lines[end];
    while (line && ctx.measureText(line + "…").width > maxWidth)
      line = Array.from(line).slice(0, -1).join("");
    lines[end] = line.trimEnd() + "…";
  }
  return lines;
}

function paintCard(
  ctx: CanvasRenderingContext2D,
  model: FestivalCardModel,
  banner: LoadedImage | null,
  logo: LoadedImage | null,
  fallback: LoadedImage | null,
) {
  const x = 30,
    w = 690;
  ctx.beginPath();
  ctx.moveTo(22, 0);
  ctx.arcTo(FESTIVAL_CARD_WIDTH, 0, FESTIVAL_CARD_WIDTH, FESTIVAL_CARD_HEIGHT, 22);
  ctx.arcTo(FESTIVAL_CARD_WIDTH, FESTIVAL_CARD_HEIGHT, 0, FESTIVAL_CARD_HEIGHT, 22);
  ctx.arcTo(0, FESTIVAL_CARD_HEIGHT, 0, 0, 22);
  ctx.arcTo(0, 0, FESTIVAL_CARD_WIDTH, 0, 22);
  ctx.closePath();
  ctx.fillStyle = "#1a1512";
  ctx.fill();
  ctx.save();
  ctx.clip();
  // Native-inspired black border, festival artwork, title band, warm details.
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, 30, w, 420);
  ctx.clip();
  const neutral = ctx.createLinearGradient(x, 30, x + w, 450);
  neutral.addColorStop(0, "#382b20");
  neutral.addColorStop(1, "#171a1d");
  ctx.fillStyle = neutral;
  ctx.fillRect(x, 30, w, 420);
  if (banner) drawImageFitted(ctx, banner, x, 30, w, 420, true);
  ctx.fillStyle = banner ? "rgba(0,0,0,.25)" : "rgba(0,0,0,.12)";
  ctx.fillRect(x, 30, w, 420);
  ctx.strokeStyle = "rgba(211,175,113,.24)";
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 12, 42, w - 24, 396);
  if (logo || fallback) {
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,.65)";
    ctx.shadowBlur = 18;
    drawImageFitted(ctx, (logo || fallback)!, x + 84, 74, w - 168, 314);
    ctx.restore();
  } else {
    ctx.fillStyle = "#efc879";
    ctx.textAlign = "center";
    ctx.font = "700 62px system-ui, sans-serif";
    ctx.fillText("RENFO", 375, 250);
  }
  if (!banner || !logo) {
    const note =
      !logo && !banner
        ? "Festival artwork unavailable"
        : !logo
          ? "Festival logo unavailable · Renfo mark"
          : "Banner unavailable";
    ctx.fillStyle = "rgba(15,12,9,.80)";
    ctx.fillRect(x, 416, w, 34);
    ctx.fillStyle = "#fff1d6";
    ctx.textAlign = "center";
    ctx.font = "500 19px system-ui, sans-serif";
    ctx.fillText(note, 375, 440);
  }
  if (model.age !== null) {
    ctx.beginPath();
    ctx.arc(91, 91, 47, 0, Math.PI * 2);
    ctx.fillStyle = "#e4b865";
    ctx.fill();
    ctx.strokeStyle = "#2c2118";
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = "#241b12";
    ctx.textAlign = "center";
    ctx.font = "700 27px system-ui, sans-serif";
    ctx.fillText(`~${model.age}`, 91, 92);
    ctx.font = "600 14px system-ui, sans-serif";
    ctx.fillText("years", 91, 112);
  }
  ctx.restore();

  // Title: large and centered, wrapping only when necessary.
  ctx.fillStyle = "#30251c";
  ctx.fillRect(x, 450, w, 135);
  ctx.strokeStyle = "#a78443";
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, 451, w - 2, 133);
  ctx.fillStyle = "#f4d68a";
  ctx.textAlign = "center";
  let font = 46,
    titleLines: string[] = [];
  for (; font >= 30; font -= 2) {
    ctx.font = `700 ${font}px system-ui, sans-serif`;
    titleLines = wrapCardText(ctx, model.name, w - 46, 2);
    if (!titleLines.at(-1)?.endsWith("…") || font === 30) break;
  }
  const titleHeight = font + 6,
    titleStart = 518 - ((titleLines.length - 1) * titleHeight) / 2 + font * 0.31;
  titleLines.forEach((line, i) => ctx.fillText(line, 375, titleStart + i * titleHeight));

  ctx.fillStyle = "#d5bc93";
  ctx.fillRect(x, 585, w, 435);
  ctx.strokeStyle = "#ac8953";
  ctx.strokeRect(x + 1, 586, w - 2, 433);
  const left = x + 26,
    right = x + w - 26;
  let y = 633;
  ctx.textAlign = "left";
  ctx.fillStyle = "#302219";
  ctx.font = "700 28px system-ui, sans-serif";
  const location = wrapCardText(
    ctx,
    model.location || "Location not listed",
    right - left,
    1,
  )[0];
  ctx.fillText(location, left, y);
  y += 36;
  if (model.dates) {
    ctx.font = "500 23px system-ui, sans-serif";
    ctx.fillText(wrapCardText(ctx, model.dates, right - left, 1)[0], left, y);
    y += 31;
  }
  ctx.strokeStyle = "#9b7749";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(left, y);
  ctx.lineTo(right, y);
  ctx.stroke();
  y += 37;
  ctx.font = "500 26px system-ui, sans-serif";
  const body = wrapCardText(
    ctx,
    model.description || "No festival description available.",
    right - left,
    Math.max(1, Math.floor((968 - y) / 34) + 1),
  );
  body.forEach((line, i) => ctx.fillText(line, left, y + i * 34));
  ctx.strokeStyle = "#9b7749";
  ctx.beginPath();
  ctx.moveTo(left, 976);
  ctx.lineTo(right, 976);
  ctx.stroke();
  ctx.font = "600 19px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(
    model.year === null ? "Established year not listed" : `Established ${model.year}`,
    left,
    1003,
  );
  ctx.textAlign = "right";
  ctx.fillText("RENFO", right, 1003);
  ctx.restore();
}

export async function renderFestivalCard(
  model: FestivalCardModel,
  signal: AbortSignal,
): Promise<RenderedFestivalCard> {
  let banner: LoadedImage | null = null,
    logo: LoadedImage | null = null,
    fallback: LoadedImage | null = null;
  try {
    // Capture each settled image individually so cancellation closes any
    // decoder already obtained even if another fetch is interrupted.
    const results = await Promise.allSettled([
      fetchImage(model.bannerUrl, signal).then((img) => {
        banner = img;
      }),
      fetchImage(model.logoUrl, signal).then((img) => {
        logo = img;
      }),
    ]);
    if (signal.aborted || results.some((r) => r.status === "rejected"))
      throw abortError();
    if (!logo) fallback = await fetchImage(FALLBACK_LOGO, signal);
    if (signal.aborted) throw abortError();
    const canvas = document.createElement("canvas");
    canvas.width = FESTIVAL_CARD_WIDTH;
    canvas.height = FESTIVAL_CARD_HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Card image is unavailable");
    paintCard(ctx, model, banner, logo, fallback);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    if (signal.aborted) throw abortError();
    if (!blob || blob.type !== "image/png") throw new Error("Card image is unavailable");
    return { blob, artwork: { banner: !!banner, logo: !!logo } };
  } finally {
    // These are assigned in decoder callbacks before the all-settled barrier.
    (banner as LoadedImage | null)?.close();
    (logo as LoadedImage | null)?.close();
    fallback?.close();
  }
}
