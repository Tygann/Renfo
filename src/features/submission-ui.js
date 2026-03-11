// @ts-check

import { formatSubmissionAssetBytes } from "./submission-assets.js";

function createAppToastController(toastEl, timerApi = window) {
  let hideTimeoutId = 0;
  let resetTimeoutId = 0;

  function hide() {
    timerApi.clearTimeout(hideTimeoutId);
    timerApi.clearTimeout(resetTimeoutId);

    if (!toastEl || toastEl.hidden) return;

    toastEl.classList.remove("is-visible");
    resetTimeoutId = timerApi.setTimeout(() => {
      if (toastEl.classList.contains("is-visible")) return;
      toastEl.hidden = true;
      toastEl.textContent = "";
      toastEl.classList.remove("is-success", "is-error", "is-info");
    }, 180);
  }

  function show(message = "", variant = "default", options = {}) {
    const text = String(message ?? "").trim();
    const { durationMs = variant === "error" ? 4200 : 2800 } = options;

    if (!toastEl) return;

    if (!text) {
      hide();
      return;
    }

    timerApi.clearTimeout(hideTimeoutId);
    timerApi.clearTimeout(resetTimeoutId);

    toastEl.textContent = text;
    toastEl.hidden = false;
    toastEl.classList.toggle("is-success", variant === "success");
    toastEl.classList.toggle("is-error", variant === "error");
    toastEl.classList.toggle("is-info", variant === "info");

    requestAnimationFrame(() => {
      toastEl.classList.add("is-visible");
    });

    if (durationMs > 0) {
      hideTimeoutId = timerApi.setTimeout(() => {
        hide();
      }, durationMs);
    }
  }

  return { show, hide };
}

function createSubmissionAssetInput(assetType, input) {
  const field = input?.closest(".submissionAssetUploadField") ?? null;
  return {
    assetType,
    input,
    pickerBtn: field?.querySelector(".submissionAssetPickerBtn") ?? null,
    stateEl: field?.querySelector(".submissionAssetUploadState") ?? null,
    selectionRow: field?.querySelector(".submissionAssetSelectionRow") ?? null,
    previewBtn: field?.querySelector(".submissionAssetSelectionPreview") ?? null,
    previewMetaEl: field?.querySelector(".submissionAssetSelectionPreviewMeta") ?? null,
    clearBtn: field?.querySelector(".submissionAssetSelectionClear") ?? null,
    previewObjectUrl: "",
    previewSignature: "",
  };
}

function getSubmissionAssetInputFile(assetInput) {
  return assetInput?.input?.files?.[0] ?? null;
}

function getSubmissionAssetInputSignature(file) {
  if (!file) return "";
  return [file.name, file.size, file.type, file.lastModified].join("|");
}

function releaseSubmissionAssetInputPreview(assetInput) {
  if (!assetInput?.previewObjectUrl) return;
  try {
    URL.revokeObjectURL(assetInput.previewObjectUrl);
  } catch (_) {}
  assetInput.previewObjectUrl = "";
  assetInput.previewSignature = "";
}

function syncSubmissionAssetInput(assetInput) {
  if (!assetInput) return;
  const file = getSubmissionAssetInputFile(assetInput);
  const hasFile = Boolean(file);
  const nextSignature = getSubmissionAssetInputSignature(file);

  if (!hasFile || assetInput.previewSignature !== nextSignature) {
    releaseSubmissionAssetInputPreview(assetInput);
  }

  if (assetInput.stateEl) {
    assetInput.stateEl.textContent = hasFile
      ? `Selected: ${file.name} - ${formatSubmissionAssetBytes(file.size)}`
      : "No file selected";
  }
  if (assetInput.selectionRow) {
    assetInput.selectionRow.hidden = !hasFile;
  }
  if (assetInput.previewMetaEl) {
    assetInput.previewMetaEl.textContent = hasFile
      ? `${file.name} - ${formatSubmissionAssetBytes(file.size)}`
      : "No file selected";
  }
  if (assetInput.clearBtn) {
    assetInput.clearBtn.hidden = !hasFile;
  }
  if (assetInput.pickerBtn) {
    assetInput.pickerBtn.textContent = hasFile ? "Replace" : "Choose File";
  }
}

function clearSubmissionAssetInput(assetInput) {
  if (!assetInput?.input) return;
  releaseSubmissionAssetInputPreview(assetInput);
  assetInput.input.value = "";
  syncSubmissionAssetInput(assetInput);
}

function openPreviewWindow(loadingMessage = "Loading preview...") {
  const previewWindow = window.open("", "_blank");
  if (!previewWindow) return null;

  try {
    previewWindow.opener = null;
    previewWindow.document.title = "Loading preview...";
    previewWindow.document.body.innerHTML = `
      <div style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0f161f;color:#eaf1f8;font:16px/1.4 system-ui,sans-serif;">
        ${String(loadingMessage ?? "Loading preview...")}
      </div>
    `;
  } catch (_) {}

  return previewWindow;
}

function openSelectedSubmissionAsset(assetInput, showToast = null) {
  const file = getSubmissionAssetInputFile(assetInput);
  if (!file) return;

  const previewWindow = openPreviewWindow();
  if (!previewWindow) {
    showToast?.("Allow pop-ups to preview files.", "error");
    return;
  }

  const nextSignature = getSubmissionAssetInputSignature(file);
  if (!assetInput.previewObjectUrl || assetInput.previewSignature !== nextSignature) {
    releaseSubmissionAssetInputPreview(assetInput);
    assetInput.previewObjectUrl = URL.createObjectURL(file);
    assetInput.previewSignature = nextSignature;
  }

  try {
    previewWindow.location.replace(assetInput.previewObjectUrl);
  } catch (_) {
    previewWindow.close();
    showToast?.("Preview unavailable right now.", "error");
  }
}

function initializeSubmissionAssetInputs(assetInputs, showToast = null) {
  for (const assetInput of assetInputs) {
    assetInput.pickerBtn?.addEventListener("click", () => {
      if (assetInput.pickerBtn?.hasAttribute("disabled")) return;
      assetInput.input?.click();
    });
    assetInput.input?.addEventListener("change", () => {
      syncSubmissionAssetInput(assetInput);
    });
    assetInput.previewBtn?.addEventListener("click", (event) => {
      event.preventDefault();
      openSelectedSubmissionAsset(assetInput, showToast);
    });
    assetInput.clearBtn?.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      clearSubmissionAssetInput(assetInput);
    });
    syncSubmissionAssetInput(assetInput);
  }
}

function setSubmissionAssetInputsBusy(assetInputs, nextBusy) {
  for (const assetInput of assetInputs) {
    assetInput.input?.toggleAttribute("disabled", nextBusy);
    assetInput.pickerBtn?.toggleAttribute("disabled", nextBusy);
    assetInput.previewBtn?.toggleAttribute("disabled", nextBusy);
    assetInput.clearBtn?.toggleAttribute("disabled", nextBusy);
  }
}

function resetSubmissionAssetInputs(assetInputs) {
  for (const assetInput of assetInputs) {
    clearSubmissionAssetInput(assetInput);
  }
}

function collectSubmissionAssetUploads(assetInputs) {
  const uploads = [];
  for (const assetInput of assetInputs) {
    const file = getSubmissionAssetInputFile(assetInput);
    if (!file) continue;
    uploads.push({
      assetType: assetInput.assetType,
      file,
    });
  }
  return uploads;
}

export {
  clearSubmissionAssetInput,
  collectSubmissionAssetUploads,
  createAppToastController,
  createSubmissionAssetInput,
  getSubmissionAssetInputFile,
  initializeSubmissionAssetInputs,
  openPreviewWindow,
  openSelectedSubmissionAsset,
  resetSubmissionAssetInputs,
  setSubmissionAssetInputsBusy,
  syncSubmissionAssetInput,
};
