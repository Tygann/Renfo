// Owner changes invalidate cached data and outstanding request completions.
export function createPendingReviewCache(ttl, now = Date.now) {
  let owner = null;
  let generation = 0;
  let items = [];
  let updatedAt = null;
  let request = null;
  function setOwner(next) {
    if (owner === next) return;
    owner = next;
    generation++;
    items = [];
    updatedAt = null;
    request = null;
  }
  function replace(next) {
    generation++;
    request = null;
    items = next;
    updatedAt = now();
  }
  return {
    setOwner,
    replace,
    get items() {
      return items;
    },
    async load(fetchItems, { force = false } = {}) {
      if (!owner) return null;
      if (!force && updatedAt !== null && now() - updatedAt < ttl) return items;
      if (request) return request;
      const current = generation;
      const pending = Promise.resolve()
        .then(() => (current === generation ? fetchItems() : null))
        .then((next) => {
          if (current !== generation) return null;
          items = next;
          updatedAt = now();
          return items;
        })
        .finally(() => {
          if (request === pending) request = null;
        });
      request = pending;
      return pending;
    },
  };
}
