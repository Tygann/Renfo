import { createModalController } from "./modal.js";

export function createAvatarEditor({
  root,
  crop,
  save,
  status,
  setBusy = () => {},
  onCropChange = () => {},
}) {
  const file = root.querySelector('input[type="file"]');
  // Own the photo preview, never a decorative stock glass canvas that may
  // be transferred to an optical worker and cannot provide a 2D context.
  const canvas = crop.querySelector(".avatarCropStage > canvas[data-avatar-canvas]");
  const cropInset = 0.1;
  const cropFraction = 1 - cropInset * 2;
  crop
    .querySelector(".avatarCropStage")
    .style.setProperty("--avatar-crop-inset", `${cropInset * 100}%`);
  const cropError = crop.querySelector("[data-avatar-error]");
  const saveButton = crop.querySelector("[data-avatar-save]");
  const trigger = root.querySelector("[data-avatar-edit]");
  const removeButton = root.querySelector("[data-avatar-remove]");
  const modal = createModalController(crop);
  const output = document.createElement("canvas");
  output.width = output.height = 256;
  let center = { x: 0.5, y: 0.5 };
  let zoom = 1;
  let drag = null;
  let image = null;
  let generation = 0;
  let busy = false;
  let editing = false;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  function selection() {
    const side = Math.min(image.width, image.height) / zoom;
    const x = clamp(center.x * image.width - side / 2, 0, image.width - side);
    const y = clamp(center.y * image.height - side / 2, 0, image.height - side);
    center = { x: (x + side / 2) / image.width, y: (y + side / 2) / image.height };
    return { x, y, side };
  }
  function render() {
    if (!image) return;
    const { x, y, side } = selection();
    // The fixed crop occupies 80% of the stage; keep the surrounding image visible.
    const scale = (canvas.width * cropFraction) / side;
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(
      image,
      canvas.width * cropInset - x * scale,
      canvas.height * cropInset - y * scale,
      image.width * scale,
      image.height * scale,
    );
    crop.querySelector("[data-avatar-zoom-value]").textContent =
      `${Math.round(zoom * 100)}%`;
    crop.querySelector("[data-avatar-reset]").disabled =
      busy ||
      (zoom === 1 &&
        Math.abs(center.x - 0.5) < 0.0001 &&
        Math.abs(center.y - 0.5) < 0.0001);
    crop.querySelector('[data-avatar-zoom="out"]').disabled = busy || zoom <= 1;
    crop.querySelector('[data-avatar-zoom="in"]').disabled = busy || zoom >= 4;
  }
  function changeZoom(value) {
    if (!image || busy) return;
    zoom = clamp(value, 1, 4);
    render();
  }
  function move(dx, dy) {
    if (!image || busy) return;
    const { side } = selection();
    const width = canvas.getBoundingClientRect().width * cropFraction;
    center.x -= (dx * side) / width / image.width;
    center.y -= (dy * side) / width / image.height;
    render();
  }
  function endDrag() {
    const previous = drag;
    drag = null;
    if (previous?.target.hasPointerCapture(previous.id))
      previous.target.releasePointerCapture(previous.id);
    canvas.classList.remove("is-dragging");
  }
  for (const target of [canvas, ...crop.querySelectorAll("[data-avatar-corner]")]) {
    target.addEventListener("pointerdown", (event) => {
      if (
        drag ||
        !image ||
        busy ||
        !event.isPrimary ||
        (event.pointerType === "mouse" && event.button !== 0)
      )
        return;
      event.preventDefault();
      target.focus();
      drag = {
        target,
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        zoom,
        corner: target.dataset.avatarCorner,
      };
      target.setPointerCapture(event.pointerId);
      canvas.classList.add("is-dragging");
    });
    target.addEventListener("pointermove", (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (drag.corner) {
        const outward =
          (dx * (drag.corner.includes("e") ? 1 : -1) +
            dy * (drag.corner.includes("s") ? 1 : -1)) /
          2;
        changeZoom(drag.zoom * Math.exp(-outward / 120));
      } else {
        move(dx, dy);
        drag.x = event.clientX;
        drag.y = event.clientY;
      }
    });
    target.addEventListener("pointerup", endDrag);
    target.addEventListener("pointercancel", endDrag);
    target.addEventListener("lostpointercapture", endDrag);
  }
  const directions = {
    ArrowLeft: [-10, 0],
    ArrowRight: [10, 0],
    ArrowUp: [0, -10],
    ArrowDown: [0, 10],
  };
  crop.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (!busy) reset();
    } else if (
      event.target === canvas ||
      event.target.hasAttribute("data-avatar-corner")
    ) {
      if (directions[event.key]) {
        event.preventDefault();
        move(...directions[event.key]);
      } else if (["+", "=", "-", "_"].includes(event.key)) {
        event.preventDefault();
        changeZoom(zoom + (["+", "="].includes(event.key) ? 0.25 : -0.25));
      }
    }
  });
  crop.querySelectorAll("[data-avatar-pan]").forEach((button) =>
    button.addEventListener("click", () => {
      const direction = button.dataset.avatarPan;
      move(...directions[`Arrow${direction[0].toUpperCase()}${direction.slice(1)}`]);
    }),
  );
  crop
    .querySelectorAll("[data-avatar-zoom]")
    .forEach((button) =>
      button.addEventListener("click", () =>
        changeZoom(zoom + (button.dataset.avatarZoom === "in" ? 0.25 : -0.25)),
      ),
    );
  crop.querySelector("[data-avatar-reset]").addEventListener("click", () => {
    if (!image || busy) return;
    endDrag();
    center = { x: 0.5, y: 0.5 };
    zoom = 1;
    render();
  });
  function reset() {
    generation++;
    endDrag();
    image?.close();
    image = null;
    file.value = "";
    modal.close();
    onCropChange(false);
    cropError.hidden = true;
  }
  trigger.addEventListener("click", () => {
    if (editing && !busy) file.click();
  });
  crop.querySelectorAll("[data-avatar-cancel]").forEach((button) =>
    button.addEventListener("click", () => {
      if (!busy) reset();
    }),
  );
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
      zoom = 1;
      center = { x: 0.5, y: 0.5 };
      modal.open(trigger);
      onCropChange(true);
      render();
      canvas.focus();
    } catch (error) {
      status(error.message, "error");
    }
  });
  function disableControls(disabled) {
    for (const host of [root, crop])
      host.querySelectorAll("button,input").forEach((control) => {
        control.disabled = disabled;
      });
  }
  async function update(remove) {
    if (!editing || busy || (!remove && !image)) return;
    busy = true;
    setBusy(true);
    cropError.hidden = true;
    saveButton.textContent = "Saving…";
    crop.setAttribute("aria-busy", "true");
    disableControls(true);
    try {
      let blob = null;
      if (!remove) {
        const { x, y, side } = selection();
        output.getContext("2d").clearRect(0, 0, 256, 256);
        output.getContext("2d").drawImage(image, x, y, side, side, 0, 0, 256, 256);
        blob = await new Promise((resolve) => output.toBlob(resolve, "image/png"));
        if (!blob) throw new Error("Could not crop that image.");
      }
      await save(blob);
      reset();
      status(remove ? "Avatar removed." : "Avatar saved.", "success");
    } catch (error) {
      if (remove) status(error.message, "error");
      else {
        cropError.textContent = error.message;
        cropError.hidden = false;
      }
    } finally {
      busy = false;
      setBusy(false);
      disableControls(false);
      render();
      saveButton.textContent = "Save";
      crop.removeAttribute("aria-busy");
      onCropChange(!crop.hidden);
      if (crop.hidden && editing) trigger.focus();
    }
  }
  saveButton.addEventListener("click", () => update(false));
  removeButton.addEventListener("click", () => update(true));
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
