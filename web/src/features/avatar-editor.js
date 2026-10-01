export function createAvatarEditor({ root, save, status, setBusy = () => {} }) {
  const file = root.querySelector('input[type="file"]');
  const crop = root.querySelector("[data-avatar-crop]");
  const canvas = root.querySelector("canvas");
  const sliders = [...root.querySelectorAll('input[type="range"]')];
  let image = null;
  let generation = 0;
  let busy = false;
  let editing = false;
  const trigger = root.querySelector("[data-avatar-edit]");
  const actions = root.querySelector("#avatarPhotoActions");
  const removeButton = root.querySelector("[data-avatar-remove]");
  trigger.addEventListener("click", () => {
    if (!editing || busy) return;
    actions.hidden = !actions.hidden;
    trigger.setAttribute("aria-expanded", String(!actions.hidden));
  });
  root.querySelector("[data-avatar-choose]").addEventListener("click", () => {
    if (editing && !busy) file.click();
  });
  root.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !busy && (!crop.hidden || !actions.hidden)) {
      event.stopPropagation();
      reset();
      trigger.focus();
    }
  });
  // Keep the crop math shared with export: the preview is the exact uploaded square.
  function render() {
    if (!image) return;
    const [zoom, x, y] = sliders.map((slider) => Number(slider.value));
    const side = Math.min(image.width, image.height) / zoom;
    canvas.getContext("2d").clearRect(0, 0, 256, 256);
    canvas
      .getContext("2d")
      .drawImage(
        image,
        ((image.width - side) * x) / 100,
        ((image.height - side) * y) / 100,
        side,
        side,
        0,
        0,
        256,
        256,
      );
  }
  function reset() {
    generation++;
    image?.close();
    image = null;
    file.value = "";
    crop.hidden = true;
    actions.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
  }
  file.addEventListener("change", async () => {
    if (!editing || busy) return;
    const selected = file.files?.[0];
    reset();
    if (!selected) return;
    const current = generation;
    try {
      if (
        !selected.size ||
        selected.size > 5 * 1024 * 1024 ||
        !["image/jpeg", "image/png", "image/webp"].includes(selected.type)
      )
        throw new Error("Choose a JPEG, PNG, or WebP image up to 5 MB.");
      const decoded = await createImageBitmap(selected);
      if (current !== generation) {
        decoded.close();
        return;
      }
      image = decoded;
      sliders.forEach((slider, index) => {
        slider.value = index ? "50" : "1";
      });
      crop.hidden = false;
      render();
    } catch (error) {
      status(error.message, "error");
    }
  });
  sliders.forEach((slider) => slider.addEventListener("input", render));
  root.querySelector("[data-avatar-cancel]").addEventListener("click", reset);
  async function update(remove) {
    if (!editing || busy || (!remove && !image)) return;
    busy = true;
    setBusy(true);
    root.querySelectorAll("button,input").forEach((control) => {
      control.disabled = true;
    });
    try {
      const blob = remove
        ? null
        : await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!remove && !blob) throw new Error("Could not crop that image.");
      await save(blob);
      reset();
      status(remove ? "Avatar removed." : "Avatar saved.", "success");
    } catch (error) {
      status(error.message, "error");
    } finally {
      busy = false;
      setBusy(false);
      root.querySelectorAll("button,input").forEach((control) => {
        control.disabled = false;
      });
    }
  }
  root.querySelector("[data-avatar-save]").addEventListener("click", () => update(false));
  root
    .querySelector("[data-avatar-remove]")
    .addEventListener("click", () => update(true));
  return {
    reset,
    sync({ editable, hasPhoto }) {
      editing = editable;
      trigger.hidden = !editable;
      removeButton.hidden = !hasPhoto;
      if (!editable) reset();
    },
  };
}
