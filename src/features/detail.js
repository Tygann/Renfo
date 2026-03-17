// @ts-check

function hasExplicitUriScheme(value) {
  return /^[a-z][a-z0-9+.-]*:/i.test(String(value ?? "").trim());
}

function sanitizeNavigationHref(
  value,
  { allowHttp = true, allowHttps = true, allowMailto = false, allowTel = false } = {},
) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;

  const candidate = hasExplicitUriScheme(raw)
    ? raw
    : raw.startsWith("/") || raw.startsWith("./") || raw.startsWith("../")
      ? raw
      : `https://${raw}`;

  try {
    const parsed = new URL(candidate, window.location.href);
    const protocol = parsed.protocol.toLowerCase();
    if (protocol === "http:" && allowHttp) return parsed.toString();
    if (protocol === "https:" && allowHttps) return parsed.toString();
    if (protocol === "mailto:" && allowMailto) return parsed.toString();
    if (protocol === "tel:" && allowTel) return parsed.toString();
  } catch (_) {}

  return null;
}

function setDetailActionLink(
  el,
  href,
  openInNewTab = false,
  hrefOptions = {},
  { hideWhenUnavailable = false } = {},
) {
  if (!el) return;
  const safeHref = sanitizeNavigationHref(href, hrefOptions);

  if (!safeHref) {
    el.removeAttribute("href");
    el.removeAttribute("target");
    el.removeAttribute("rel");
    el.setAttribute("aria-disabled", "true");
    el.classList.add("is-disabled");
    if (hideWhenUnavailable) {
      el.hidden = true;
    }
    return;
  }

  if (hideWhenUnavailable) {
    el.hidden = false;
  }
  el.href = safeHref;
  el.removeAttribute("aria-disabled");
  el.classList.remove("is-disabled");
  if (openInNewTab && /^https?:/i.test(safeHref)) {
    el.target = "_blank";
    el.rel = "noopener noreferrer";
  } else {
    el.removeAttribute("target");
    el.removeAttribute("rel");
  }
}

function setDetailOptionAction(el, href, openInNewTab = false, hrefOptions = {}) {
  if (!el) return;
  const normalizedHref = sanitizeNavigationHref(href, hrefOptions);
  if (!normalizedHref) {
    delete el.dataset.href;
    delete el.dataset.openInNewTab;
    el.setAttribute("aria-disabled", "true");
    el.classList.add("is-disabled");
    return;
  }

  el.dataset.href = normalizedHref;
  el.dataset.openInNewTab = openInNewTab ? "true" : "false";
  el.removeAttribute("aria-disabled");
  el.classList.remove("is-disabled");
}

export {
  hasExplicitUriScheme,
  sanitizeNavigationHref,
  setDetailActionLink,
  setDetailOptionAction,
};
