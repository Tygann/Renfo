import { validateSubmissionAssetFile } from "./submission-assets.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const dbName = "renfo.contribution-recovery";
const storeName = "receipts";
export function contributionScope(owner, kind, festivalId) {
  if (
    !owner ||
    !["create", "edit"].includes(kind) ||
    (kind === "edit" && !(Number(festivalId) > 0))
  )
    throw new Error("Sign in and select a festival before submitting.");
  return JSON.stringify([owner, kind, kind === "edit" ? Number(festivalId) : 0]);
}

// Bounded attachment bytes are stored as ArrayBuffers (not base64/localStorage
// or retained browser File handles). Commit the exact submitted public-catalog
// proposal before any request is allowed to send.
export function contributionStorage() {
  async function transaction(mode, action) {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open(dbName, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(storeName);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () =>
        reject(new Error("Submission recovery storage is unavailable."));
    });
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const request = action(tx.objectStore(storeName));
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = tx.onerror = () => reject(tx.error || request.error);
      });
    } finally {
      db.close();
    }
  }
  return {
    read: (scope) => transaction("readonly", (store) => store.get(scope)),
    write: (scope, value) => transaction("readwrite", (store) => store.put(value, scope)),
    remove: (scope) => transaction("readwrite", (store) => store.delete(scope)),
    keys: () => transaction("readonly", (store) => store.getAllKeys()),
  };
}

export function contributionLock(scope, work) {
  if (!navigator.locks)
    throw new Error(
      "This browser cannot safely recover submissions. Use a current browser.",
    );
  return navigator.locks.request(
    `renfo.contribution.${scope}`,
    { ifAvailable: true },
    (lock) => {
      if (!lock)
        throw new Error("This submission is already being processed in another tab.");
      return work();
    },
  );
}
// The Worker can map an upstream database failure to a generic 400. Only
// explicit input validation responses establish that a first write was rejected.
const knownRejected = (error) =>
  error?.status === 400 &&
  [
    "invalid_json_body",
    "invalid_festival_id",
    "invalid_proposed_changes",
    "invalid_proposed_festival",
    "invalid_schedule_target",
    "schedule_fields_require_schedule_proposal",
    "invalid_idempotency_key",
  ].includes(error.code);
const checkCurrent = (current) => {
  if (!current()) throw new Error("Account changed. Reopen the submission to continue.");
};

export function createContributionRecovery({
  storage = contributionStorage(),
  lock = contributionLock,
} = {}) {
  return {
    read: (scope) => storage.read(scope),
    discard: (scope) => lock(scope, () => storage.remove(scope)),
    async deleteOwner(owner) {
      for (const scope of await storage.keys()) {
        if (JSON.parse(scope)[0] === owner) {
          // Queue behind any same-scope operation. The owner epoch is already invalidated.
          await navigator.locks.request(`renfo.contribution.${scope}`, () =>
            storage.remove(scope),
          );
        }
      }
    },
    async submit({
      scope,
      kind,
      current,
      proposal,
      legacy,
      metadata,
      upload,
      progress = () => {},
    }) {
      return lock(scope, async () => {
        checkCurrent(current);
        let journal = await storage.read(scope);
        checkCurrent(current);
        if (journal && proposal)
          throw new Error("Resume or discard the previous submission first.");
        if (!journal) {
          if (!proposal)
            throw new Error("No saved submission was found. Check My Submissions.");
          const { payload, uploads } = proposal;
          if (new Set(uploads.map((entry) => entry.assetType)).size !== uploads.length)
            throw new Error("Choose only one file of each type.");
          for (const entry of uploads) {
            const error = validateSubmissionAssetFile(entry.assetType, entry.file);
            if (error) throw new Error(error);
          }
          if (
            legacy &&
            (legacy.serialized !== JSON.stringify(payload) ||
              (!legacy.idempotencyKey && !legacy.submission?.id))
          ) {
            throw new Error(
              "An older submission is unresolved. Check My Submissions before sending another request.",
            );
          }
          const key =
            legacy?.idempotencyKey || legacy?.submission?.id || crypto.randomUUID();
          if (!uuid.test(key))
            throw new Error("The previous submission receipt could not be confirmed.");
          const storedUploads = await Promise.all(
            uploads.map(async ({ assetType, file }) => ({
              assetType,
              name: file.name,
              contentType: file.type,
              bytes: await file.arrayBuffer(),
            })),
          );
          journal = {
            version: 1,
            kind,
            key,
            payload,
            uploads: storedUploads,
            receipt: legacy?.submission
              ? { id: legacy.submission.id, status: legacy.submission.status }
              : null,
            attempted: Boolean(legacy),
            startedAt: Date.now(),
          };
          checkCurrent(current);
          await storage.write(scope, journal);
        }
        checkCurrent(current);
        if (journal.kind !== kind || journal.version !== 1 || !uuid.test(journal.key))
          throw new Error(
            "Saved submission is invalid. Check My Submissions before discarding it.",
          );
        if (
          journal.receipt &&
          (String(journal.receipt.id).toLowerCase() !== journal.key.toLowerCase() ||
            typeof journal.receipt.status !== "string")
        )
          throw new Error(
            "Saved confirmation is invalid. Check My Submissions before discarding it.",
          );
        if (!journal.receipt) {
          const previousAttempt = journal.attempted;
          journal.attempted = true;
          await storage.write(scope, journal);
          checkCurrent(current);
          progress("Submitting…");
          let receipt;
          try {
            receipt = await metadata(journal.payload, journal.key);
          } catch (error) {
            // Never throw away a previously ambiguous transaction based on a later rejection.
            if (!previousAttempt && knownRejected(error) && current())
              await storage.remove(scope);
            throw error;
          }
          if (
            String(receipt?.id).toLowerCase() !== journal.key.toLowerCase() ||
            typeof receipt.status !== "string"
          )
            throw new Error(
              "Submission confirmation was incomplete. Resume to check the same request.",
            );
          journal.receipt = { id: receipt.id, status: receipt.status };
          checkCurrent(current);
          await storage.write(scope, journal);
        }
        if (journal.uploads.length && journal.receipt.status !== "pending")
          throw new Error(
            "This submission has already been reviewed. Its remaining files cannot be attached.",
          );
        while (journal.uploads.length) {
          checkCurrent(current);
          const entry = journal.uploads[0];
          progress("Uploading…");
          const file = new File([entry.bytes], entry.name, { type: entry.contentType });
          const validationError = validateSubmissionAssetFile(entry.assetType, file);
          if (validationError) throw new Error(validationError);
          const saved = await upload(journal.receipt.id, entry.assetType, file);
          if (
            saved?.assetType !== entry.assetType ||
            saved.status !== "uploaded" ||
            String(saved.previewPath).toLowerCase() !==
              `/api/submission-assets/${kind}/${journal.receipt.id.toLowerCase()}/${entry.assetType}`
          )
            throw new Error(
              "Attachment confirmation was incomplete. Resume to retry the same file.",
            );
          checkCurrent(current);
          journal.uploads.shift();
          await storage.write(scope, journal);
        }
        checkCurrent(current);
        await storage.remove(scope);
      });
    },
  };
}
