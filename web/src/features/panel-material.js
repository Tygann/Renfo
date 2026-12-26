// The real buttons remain solid until every currently used local face has
// decoded. All appearances are prepared together, so theme and viewport
// changes cannot briefly select a face that has not loaded.
const shapes = ["circle-42", "circle-44", "pill-44x88", "pill-94x36"];
const tones = ["light", "dark", "dark-raised"];

function decodeFace(src) {
  return new Promise((resolve, reject) => {
    const image = new window.Image();
    image.onload = () => {
      if (typeof image.decode === "function") image.decode().then(resolve, reject);
      else resolve();
    };
    image.onerror = reject;
    image.src = src;
  });
}

export function initializePanelMaterial() {
  const root = document.documentElement;
  let pending = false;
  async function prepare() {
    if (pending || root.dataset.panelMaterialState === "ready") return;
    pending = true;
    root.dataset.panelMaterialState = "loading";
    try {
      await Promise.all(
        tones.flatMap((tone) =>
          shapes.map((shape) =>
            decodeFace("/assets/materials/" + shape + "-" + tone + ".webp"),
          ),
        ),
      );
      root.dataset.panelMaterialState = "ready";
    } catch (_) {
      root.dataset.panelMaterialState = "unavailable";
    } finally {
      pending = false;
    }
  }
  void prepare();
  window.addEventListener("online", prepare);
  window.addEventListener("pageshow", prepare);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void prepare();
  });
}
