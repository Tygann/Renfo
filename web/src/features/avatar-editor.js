export function createAvatarEditor({
  root,
  save,
  status,
  setBusy = () => {},
  onCropChange = () => {},
}) {
  const file = root.querySelector('input[type="file"]');
  const crop = root.querySelector("[data-avatar-crop]");
  const canvas = root.querySelector("canvas");
  const zoom = root.querySelector('input[type="range"]');
  const cropError = root.querySelector("[data-avatar-error]");
  const saveButton = root.querySelector("[data-avatar-save]");
  let center = { x: 0.5, y: 0.5 };
  let drag = null;
  function cropState(active) {
    root.closest(".settingsPageBody").classList.toggle("is-avatar-cropping", active);
    onCropChange(active);
  }
  let image = null;
  let generation = 0;
  let busy = false;
  let editing = false;
  const trigger = root.querySelector("[data-avatar-edit]");
  const removeButton = root.querySelector("[data-avatar-remove]");
  trigger.addEventListener("click", () => {
    if (!editing || busy) return;
    file.click();
  });
  root.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !busy && !crop.hidden) {
      event.stopPropagation();
      reset();
      trigger.focus();
    }
  });
  // Keep the crop math shared with export: the preview is the exact uploaded square.
  function render() {
    if (!image) return;
    const side = Math.min(image.width, image.height) / Number(zoom.value);
    const x = Math.max(
      0,
      Math.min(image.width - side, center.x * image.width - side / 2),
    );
    const y = Math.max(
      0,
      Math.min(image.height - side, center.y * image.height - side / 2),
    );
    center = { x: (x + side / 2) / image.width, y: (y + side / 2) / image.height };
    canvas.getContext("2d").clearRect(0, 0, 256, 256);
    canvas.getContext("2d").drawImage(image, x, y, side, side, 0, 0, 256, 256);
  }
  function move(dx, dy) {
    if (!image || busy) return;
    const side = Math.min(image.width, image.height) / Number(zoom.value);
    const width = canvas.getBoundingClientRect().width;
    center.x -= (dx * side) / width / image.width;
    center.y -= (dy * side) / width / image.height;
    render();
  }
  canvas.addEventListener("pointerdown", (event) => {
    if (drag) return;
    if (!image || busy || (event.pointerType === "mouse" && event.button !== 0)) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add("is-dragging");
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    move(event.clientX - drag.x, event.clientY - drag.y);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  function endDrag() {
    if (drag && canvas.hasPointerCapture(drag.id)) canvas.releasePointerCapture(drag.id);
    drag = null;
    canvas.classList.remove("is-dragging");
  }
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("lostpointercapture", endDrag);
  const directions = {
    ArrowLeft: [-10, 0],
    ArrowRight: [10, 0],
    ArrowUp: [0, -10],
    ArrowDown: [0, 10],
  };
  canvas.addEventListener("keydown", (event) => {
    if (!directions[event.key]) return;
    event.preventDefault();
    move(...directions[event.key]);
  });
  root.querySelectorAll("[data-avatar-pan]").forEach((button) => {
    button.addEventListener("click", () => {
      const direction = button.dataset.avatarPan;
      move(...directions[`Arrow${direction[0].toUpperCase()}${direction.slice(1)}`]);
    });
  });
  function reset() {
    generation++;
    image?.close();
    image = null;
    file.value = "";
    crop.hidden = true;
    cropState(false);
    endDrag();
    cropError.hidden = true;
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
      zoom.value = "1";
      center = { x: 0.5, y: 0.5 };
      crop.hidden = false;
      cropState(true);
      render();
      canvas.focus();
    } catch (error) {
      status(error.message, "error");
    }
  });
  zoom.addEventListener("input", render);
  root.querySelector("[data-avatar-cancel]").addEventListener("click", () => {
    reset();
    trigger.focus();
  });
  async function update(remove) {
    if (!editing || busy || (!remove && !image)) return;
    busy = true;
    setBusy(true);
    cropError.hidden = true;
    saveButton.textContent = "Saving…";
    crop.setAttribute("aria-busy", "true");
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
      trigger.focus();
    } catch (error) {
      if (remove) status(error.message, "error");
      else {
        cropError.textContent = error.message;
        cropError.hidden = false;
      }
    } finally {
      busy = false;
      setBusy(false);
      root.querySelectorAll("button,input").forEach((control) => {
        control.disabled = false;
      });
      saveButton.textContent = "Save photo";
      crop.removeAttribute("aria-busy");
      onCropChange(!crop.hidden);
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
      removeButton.hidden = !editable || !hasPhoto;
      if (!editable) reset();
    },
  };
}
