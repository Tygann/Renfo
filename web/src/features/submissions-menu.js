export function createSubmissionsMenu(
  button,
  menu,
  {
    onOpen = () => {},
    onClose = () => {},
    bindTrigger = true,
    sharedPresentation = true,
  } = {},
) {
  if (sharedPresentation) menu.classList.add("submissionOptionsMenu");
  button.setAttribute("aria-controls", menu.id);
  button.setAttribute("aria-expanded", String(!menu.hidden));
  function close(focus = false) {
    menu.hidden = true;
    button.setAttribute("aria-expanded", "false");
    button.classList.remove("is-menu-open");
    onClose();
    if (focus) button.focus();
  }
  function open() {
    menu.hidden = false;
    onOpen();
    button.setAttribute("aria-expanded", "true");
    button.classList.add("is-menu-open");
  }
  function toggle() {
    if (menu.hidden) open();
    else close();
  }
  function outside(event) {
    if (!menu.hidden && !menu.contains(event.target) && !button.contains(event.target))
      close();
  }
  function keyboard(event) {
    if (menu.hidden || menu.closest("[inert], [hidden]")) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
      close(true);
    } else if (event.key === "ArrowDown" && event.target === button) {
      event.preventDefault();
      menu.querySelector("button:not(:disabled)")?.focus();
    }
  }
  function triggerKeyboard(event) {
    if (event.key === "ArrowDown" && menu.hidden) {
      event.preventDefault();
      open();
      menu.querySelector("button:not(:disabled)")?.focus();
    }
  }
  if (bindTrigger) button.addEventListener("click", toggle);
  button.addEventListener("keydown", triggerKeyboard);
  document.addEventListener("click", outside, { capture: true });
  document.addEventListener("keydown", keyboard, { capture: true });
  return {
    close,
    open,
    toggle,
    destroy() {
      close();
      button.removeEventListener("click", toggle);
      button.removeEventListener("keydown", triggerKeyboard);
      document.removeEventListener("click", outside, { capture: true });
      document.removeEventListener("keydown", keyboard, { capture: true });
    },
  };
}
