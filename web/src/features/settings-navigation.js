// Routes and focus belong to Settings; account data and permissions belong to callers.
export function createSettingsNavigation({
  pages,
  views,
  isOpen,
  onChange,
  focusTarget,
  presentRoute,
}) {
  let route = "settings";
  let generation = 0;
  return {
    get route() {
      return route;
    },
    setRoute(nextRoute, { focus = true } = {}) {
      route = Object.hasOwn(views, nextRoute) ? nextRoute : "settings";
      const current = ++generation;
      if (presentRoute) presentRoute(route);
      else {
        if (pages) pages.dataset.route = route;
        for (const [name, view] of Object.entries(views)) {
          if (view) view.hidden = name !== route;
        }
      }
      onChange(route);
      if (!focus || !isOpen()) return;
      const document = pages?.ownerDocument;
      const activeElement = document?.activeElement;
      requestAnimationFrame(() => {
        if (
          current === generation &&
          isOpen() &&
          document?.activeElement === activeElement
        )
          focusTarget(route)?.focus();
      });
    },
  };
}
