import { expect, test } from "vitest";
import { submitMetadataOnce } from "../../src/features/edit-submission-receipt.js";

function memory() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key),
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
}
const payload = {
  festivalId: 1,
  proposedChanges: { name: "Updated" },
  submissionNotes: "Evidence",
};
test("retries an uncertain edit with the same server idempotency key", async () => {
  const storage = memory();
  const keys = [];
  const submit = async (_payload, key) => {
    keys.push(key);
    if (keys.length === 1) throw new Error("Lost connection");
    return { id: "saved" };
  };
  await expect(
    submitMetadataOnce(payload, "user", { storage, submit, list: async () => [] }),
  ).rejects.toThrow("Lost connection");
  await expect(
    submitMetadataOnce(payload, "user", { storage, submit, list: async () => [] }),
  ).resolves.toEqual({ id: "saved" });
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBe(keys[1]);
});
test("known rejection can retry, but a changed uncertain request cannot", async () => {
  const storage = memory();
  await expect(
    submitMetadataOnce(payload, "user", {
      storage,
      submit: async () => {
        throw Object.assign(new Error("Invalid"), { status: 400 });
      },
    }),
  ).rejects.toThrow("Invalid");
  await expect(
    submitMetadataOnce(payload, "user", {
      storage,
      submit: async () => {
        throw new Error("Timeout");
      },
    }),
  ).rejects.toThrow("Timeout");
  await expect(
    submitMetadataOnce({ ...payload, proposedChanges: { name: "Different" } }, "user", {
      storage,
    }),
  ).rejects.toThrow("unchanged edit");
});
