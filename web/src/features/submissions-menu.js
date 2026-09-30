export function createSubmissionsMenu(
  button,
  menu,
  { onOpen = () => {}, onClose = () => {} } = {},
) {
  menu.classList.add("submissionOptionsMenu");
  function close(focus = false) {
    menu.hidden = true;
    button.setAttribute("aria-expanded", "false");
    button.classList.remove("is-menu-open");
    onClose();
    if (focus) button.focus();
  }
  button.addEventListener("click", () => {
    const opening = menu.hidden;
    close();
    if (opening) {
      onOpen();
      menu.hidden = false;
      button.setAttribute("aria-expanded", "true");
      button.classList.add("is-menu-open");
    }
  });
  document.addEventListener(
    "click",
    (event) => {
      if (!menu.contains(event.target) && !button.contains(event.target)) close();
    },
    { capture: true },
  );
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !menu.hidden) close(true);
  });
  return { close };
}
