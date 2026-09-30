import { BOT_USER_ID } from "./bulk-review.js";

export function submitterId(item) {
  return String(item.submittedBy ?? item.submitted_by ?? item.submitter?.id ?? "unknown");
}

export function reviewSubmitters(items) {
  const users = new Map();
  for (const item of items) {
    const id = submitterId(item);
    const name =
      id === BOT_USER_ID
        ? "Renfo Bot"
        : item.submitter?.username || item.submitter?.displayName || "Community member";
    if (!users.has(id) || name !== "Community member") users.set(id, name);
  }
  const seen = new Map();
  return [...users]
    .sort(([a, nameA], [b, nameB]) => nameA.localeCompare(nameB) || a.localeCompare(b))
    .map(([id, name]) => {
      const index = (seen.get(name) ?? 0) + 1;
      seen.set(name, index);
      return { id, name: index > 1 ? `${name} (${index})` : name };
    });
}
