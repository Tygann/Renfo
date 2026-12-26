// Offline-only generation of actual pinned Liquid Glass shader frames. No DOM input.
import {
  getGlassEngine,
  DESIGN_HEIGHT,
  type GlassLens,
  type GlassView,
} from "./original/engine";
import { faceOf, FROSTED } from "./original/glass-surface";
type Geometry = { name: string; w: number; h: number; radius: number };
const geometries: Geometry[] = [
  { name: "circle-44", w: 44, h: 44, radius: 999 },
  { name: "circle-42", w: 42, h: 42, radius: 999 },
  { name: "pill-44x88", w: 44, h: 88, radius: 999 },
  { name: "pill-94x36", w: 94, h: 36, radius: 999 },
  { name: "rounded-96x48", w: 96, h: 48, radius: 16 },
];
const schemes = [
  {
    name: "dark",
    dark: true,
    color: "#1e1e1e",
    rgb: [30 / 255, 30 / 255, 30 / 255] as [number, number, number],
  },
  {
    name: "dark-raised",
    dark: true,
    color: "#343434",
    rgb: [52 / 255, 52 / 255, 52 / 255] as [number, number, number],
  },
  {
    name: "light",
    dark: false,
    color: "#ffffff",
    rgb: [1, 1, 1] as [number, number, number],
  },
];
const engine = getGlassEngine();
if (!engine) throw Error("WebGL2 unavailable for offline material generation");
engine.prepare();
async function frame(g: Geometry, s: (typeof schemes)[number]) {
  const { w, h, radius } = g,
    face = faceOf("frosted", w, h, s.dark, false, 0.5);
  const pad =
    Math.ceil(2.5 * Math.max(FROSTED.frost, face.frost ?? 0, face.shadow.sigma)) + 2;
  const bottom = Math.ceil(pad + face.shadow.y);
  const surface = s.rgb,
    color = (s.dark ? [0, 0, 0] : [1, 1, 1]) as [number, number, number];
  const container = document.createElement("div");
  container.style.position = "fixed";
  container.style.left = "-10000px";
  container.setAttribute("aria-hidden", "true");
  const canvas = document.createElement("canvas");
  container.append(canvas);
  document.body.append(container);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("2d unavailable");
  const unit = h / DESIGN_HEIGHT;
  const lens: GlassLens = {
    left: 0,
    top: 0,
    width: w + 2 * pad,
    height: h + pad + bottom,
    unit,
    cx: pad + w / 2,
    cy: pad + h / 2,
    hx: w / 2,
    hy: h / 2,
    radius,
    bodyX: 0,
    bevel: radius === 999 ? 50.4 : Math.min(50.4, (radius / unit) * 1.2),
    band: radius === 999 ? undefined : 50.4 * 0.35,
    face,
    shadow: 0.066,
    shadowSoftness: 20.4,
    shadowOffset: 11,
    strength: 1,
    color,
    surface,
    edgeClear: 0.2,
    cursorLight: false,
    pointerLight: false,
    screenX: -10000,
    screenY: -10000,
    scale: 1,
    refraction: {
      paint(back) {
        back.fillStyle = s.color;
        back.fillRect(0, 0, lens.width, lens.height);
      },
      refract: 44,
      magnify: 0,
      dispersion: 0.12,
      blurCenter: 0.35,
      blurEdge: 2.2,
      frost: 0,
      blur: face.frost ?? FROSTED.frost,
    },
  };
  return await new Promise<{
    name: string;
    data: string;
    w: number;
    h: number;
    padTop: number;
    padBottom: number;
    pixelWidth: number;
    pixelHeight: number;
    ms: number;
    sample: number[];
  }>((resolve) => {
    const begin = performance.now();
    const view: GlassView = {
      canvas,
      ctx,
      dirty: true,
      visible: true,
      step: () => false,
      lens: () => lens,
      drawn: () =>
        queueMicrotask(() => {
          engine.remove(view);
          const pixel = ctx.getImageData(
            Math.floor((pad + w / 2) * devicePixelRatio),
            Math.floor((pad + h / 2) * devicePixelRatio),
            1,
            1,
          ).data;
          const data = canvas.toDataURL("image/png");
          const result = {
            name: g.name + "-" + s.name,
            data,
            w,
            h,
            padTop: pad,
            padBottom: bottom,
            pixelWidth: canvas.width,
            pixelHeight: canvas.height,
            ms: performance.now() - begin,
            sample: Array.from(pixel),
          };
          container.remove();
          resolve(result);
        }),
      lost: () => {
        throw Error("WebGL context lost during generation");
      },
      button: false,
      choices: false,
      pull: false,
    };
    engine.add(view);
  });
}
(window as any).generate = async () => {
  const artifacts = [];
  for (const s of schemes) for (const g of geometries) artifacts.push(await frame(g, s));
  return artifacts;
};
