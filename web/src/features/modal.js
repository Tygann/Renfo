const modals = [];
const background = new Map();

// The sheet also owns its resting inert state. During an actual modal, retain
// the modal's foreground isolation and save the latest resting state for close.
export function setModalAwareInert(element, inert) {
  if (!element) return;
  if (background.has(element)) {
    background.set(element, inert);
    element.inert = true;
  } else element.inert = inert;
}

function syncBackground() {
  for (const [element, inert] of background) element.inert = inert;
  background.clear();
  const top = modals.at(-1);
  if (!top) return;
  // A React shell or portal may place the modal beneath a stable host.
  // Inert the siblings along its ancestor path, never its ancestor itself.
  for (
    let active = top.root;
    active && active !== document.body;
    active = active.parentElement
  ) {
    const parent = active.parentElement;
    if (!parent) break;
    for (const element of parent.children) {
      if (element === active || element.matches("[aria-live], [role=status]")) continue;
      background.set(element, element.inert);
      element.inert = true;
    }
  }
}

document.addEventListener(
  "keydown",
  (event) => {
    const top = modals.at(-1);
    // Browser owns focus containment while a native dialog is top-layer.
    if (
      document.querySelector("dialog[open]") ||
      !top ||
      top.root.hidden ||
      event.key !== "Tab"
    )
      return;
    const controls = [
      ...top.dialog.querySelectorAll(
        "button, a[href], input, select, textarea, [tabindex]",
      ),
    ].filter(
      (element) =>
        !element.disabled &&
        element.tabIndex >= 0 &&
        !element.closest("[hidden], [inert]") &&
        element.getClientRects().length,
    );
    const first = controls[0];
    const last = controls.at(-1);
    if (!first) {
      event.preventDefault();
      top.dialog.focus();
    } else if (
      !top.dialog.contains(document.activeElement) ||
      (event.shiftKey
        ? document.activeElement === first
        : document.activeElement === last)
    ) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  },
  { capture: true },
);

export function createModalController(
  root,
  dialog = root.querySelector('[role="dialog"]'),
) {
  let trigger;
  const entry = { root, dialog };
  dialog.tabIndex = -1;
  return {
    open(returnFocusTarget = document.activeElement) {
      if (!modals.includes(entry)) {
        trigger = returnFocusTarget;
        modals.push(entry);
      }
      root.hidden = false;
      syncBackground();
    },
    close({ restoreFocus = true } = {}) {
      const index = modals.indexOf(entry);
      if (index >= 0) modals.splice(index, 1);
      root.hidden = true;
      syncBackground();
      if (restoreFocus && trigger?.isConnected && !trigger.closest("[hidden], [inert]"))
        trigger.focus();
      trigger = null;
    },
  };
}
