// Legacy metadata writes have no server idempotency key. Reconcile an uncertain
// response through the user's submission list instead of blindly sending twice.
const canonical = (value) => JSON.stringify(value, Object.keys(value ?? {}).sort());
export async function submitMetadataOnce(
  payload,
  userId,
  { submit, list, storage = sessionStorage },
) {
  const key = `renfo.editReceipt.${userId}.${payload.festivalId}`;
  const serialized = JSON.stringify(payload);
  let receipt = JSON.parse(storage.getItem(key) || "null");
  if (receipt) {
    if (receipt.serialized !== serialized)
      throw new Error(
        "Finish the previous unchanged edit before submitting a different one. Check My Submissions if its outcome is uncertain.",
      );
    if (receipt.submission) return receipt.submission;
    const matches = (await list()).filter(
      (row) =>
        row.festivalId === payload.festivalId &&
        Date.parse(row.createdAt) >= receipt.startedAt - 120000 &&
        canonical(row.proposedChanges) === canonical(payload.proposedChanges) &&
        (row.submissionNotes || "") === (payload.submissionNotes || ""),
    );
    if (matches.length !== 1)
      throw new Error(
        "The previous metadata request could not be confirmed. No duplicate was sent. Check My Submissions before trying again.",
      );
    receipt.submission = matches[0];
    storage.setItem(key, JSON.stringify(receipt));
    return receipt.submission;
  }
  receipt = { serialized, startedAt: Date.now() };
  storage.setItem(key, JSON.stringify(receipt));
  try {
    receipt.submission = await submit(payload);
    storage.setItem(key, JSON.stringify(receipt));
    return receipt.submission;
  } catch (error) {
    if (error.status >= 400 && error.status < 500 && ![408, 429].includes(error.status))
      storage.removeItem(key);
    throw error;
  }
}
export function clearMetadataReceipt(festivalId, userId) {
  sessionStorage.removeItem(`renfo.editReceipt.${userId}.${festivalId}`);
}
