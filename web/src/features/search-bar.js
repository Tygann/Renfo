import { getIconMarkup } from "./app-icons";
// Enhances an input and clear button with the shared search-field presentation.
// Consumers own filtering and can dispatch input after changing the value.
const controllers = new WeakMap();
export function initializeSearchBar(root, input, clear, { onEscape } = {}) {
  controllers.get(input)?.destroy();
  root.classList.add("searchBar");
  input.classList.add("searchBarInput");
  clear.classList.add("searchBarClear");
  let icon =
    root.querySelector(".searchBarIcon") ||
    root.querySelector('[data-renfo-icon="search"]')?.parentElement;
  if (!icon) {
    icon = document.createElement("span");
    icon.innerHTML = getIconMarkup("search");
    root.prepend(icon);
  }
  icon.className = "searchBarIcon";
  icon.setAttribute("aria-hidden", "true");
  clear.innerHTML = getIconMarkup("x");
  const sync = () => {
    clear.hidden = !input.value;
  };
  input.addEventListener("input", sync);
  const keydown = (event) => {
    if (!onEscape) return;
    if (event.key !== "Escape" || input.disabled) return;
    event.preventDefault();
    event.stopPropagation();
    onEscape();
  };
  input.addEventListener("keydown", keydown);
  const clearValue = () => {
    if (input.disabled || clear.disabled) return;
    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.focus();
  };
  clear.addEventListener("click", clearValue);
  const controller = {
    sync,
    clear: clearValue,
    destroy() {
      input.removeEventListener("input", sync);
      input.removeEventListener("keydown", keydown);
      clear.removeEventListener("click", clearValue);
      controllers.delete(input);
    },
  };
  controllers.set(input, controller);
  sync();
  return controller;
}
