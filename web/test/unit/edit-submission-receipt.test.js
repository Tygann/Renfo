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
test("reconciles a lost metadata response without duplicating the write", async () => {
  const storage = memory();
  let calls = 0;
  const submit = async () => {
    calls++;
    throw new Error("Lost connection");
  };
  await expect(
    submitMetadataOnce(payload, "user", { storage, submit, list: async () => [] }),
  ).rejects.toThrow("Lost connection");
  await expect(
    submitMetadataOnce(payload, "user", { storage, submit, list: async () => [] }),
  ).rejects.toThrow("No duplicate");
  const receipt = { ...payload, id: "saved", createdAt: new Date().toISOString() };
  expect(
    await submitMetadataOnce(payload, "user", {
      storage,
      submit,
      list: async () => [receipt],
    }),
  ).toEqual(receipt);
  expect(calls).toBe(1);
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
