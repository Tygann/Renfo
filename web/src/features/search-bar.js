// Enhances an input and clear button with the shared search-field presentation.
// Consumers own filtering and can dispatch input after changing the value.
export function initializeSearchBar(root, input, clear) {
  root.classList.add("searchBar");
  input.classList.add("searchBarInput");
  clear.classList.add("searchBarClear");
  let icon = root.querySelector('[data-lucide="search"]')?.parentElement;
  if (!icon) {
    icon = document.createElement("span");
    icon.innerHTML = '<i data-lucide="search"></i>';
    root.prepend(icon);
  }
  icon.className = "searchBarIcon";
  icon.setAttribute("aria-hidden", "true");
  clear.innerHTML = '<i data-lucide="x" aria-hidden="true"></i>';
  const sync = () => {
    clear.hidden = !input.value;
  };
  input.addEventListener("input", sync);
  clear.addEventListener("click", () => {
    if (input.disabled || clear.disabled) return;
    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.focus();
  });
  sync();
}
