// Public festival IDs only, stored locally like native FavoritesManager.
// No account association, backend writes, or private social data.
export const FAVORITES_KEY = "renfo.favoriteFestivals";
function favoriteID(value) {
  const id =
    typeof value === "number"
      ? value
      : typeof value === "string" && /^\d+$/.test(value)
        ? Number(value)
        : NaN;
  return Number.isSafeInteger(id) && id > 0 ? String(id) : null;
}
export function parseFavorites(raw) {
  try {
    const value = JSON.parse(raw ?? "[]");
    if (!Array.isArray(value)) return new Set();
    return new Set(value.map(favoriteID).filter(Boolean));
  } catch {
    return new Set();
  }
}
export function createFavoriteStore(storageProvider) {
  let ids = new Set();
  const listeners = new Set();
  try {
    ids = parseFavorites(storageProvider()?.getItem(FAVORITES_KEY));
  } catch {
    /* unavailable storage */
  }
  function emit() {
    for (const listener of listeners) listener();
  }
  return {
    has(value) {
      return ids.has(favoriteID(value));
    },
    count() {
      return ids.size;
    },
    toggle(value) {
      const id = favoriteID(value);
      if (!id) return { favorite: false, persisted: false };
      const favorite = !ids.has(id);
      if (favorite) ids.add(id);
      else ids.delete(id);
      let persisted = false;
      try {
        const storage = storageProvider();
        if (storage) {
          storage.setItem(FAVORITES_KEY, JSON.stringify([...ids].map(Number)));
          persisted = true;
        }
      } catch {
        /* usable for this page even when storage is denied */
      }
      emit();
      return { favorite, persisted };
    },
    replace(raw) {
      ids = parseFavorites(raw);
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
export const favorites = createFavoriteStore(() => globalThis.localStorage);
if (typeof window !== "undefined")
  window.addEventListener("storage", (event) => {
    if (event.key === FAVORITES_KEY || event.key === null) {
      try {
        if (event.storageArea === globalThis.localStorage)
          favorites.replace(event.key === null ? null : event.newValue);
      } catch {
        /* unavailable */
      }
    }
  });
