import { expect, test } from "vitest";
import {
  contributionScope,
  createContributionRecovery,
} from "../../src/features/contribution-receipt.js";
function setup() {
  const rows = new Map();
  const storage = {
    read: async (key) => structuredClone(rows.get(key)),
    write: async (key, value) => rows.set(key, structuredClone(value)),
    remove: async (key) => rows.delete(key),
  };
  const create = () =>
    createContributionRecovery({ storage, lock: async (_scope, work) => work() });
  return { create, rows };
}
const scope = contributionScope("owner", "create", 0);
const file = (name) => new File(["fixture"], name, { type: "image/png" });
const proposal = {
  payload: { proposedFestival: { name: "Fictional" } },
  uploads: [
    { assetType: "logo", file: file("logo.png") },
    { assetType: "map", file: file("map.png") },
  ],
};
const successfulAsset = (id, assetType) => ({
  assetType,
  status: "uploaded",
  previewPath: `/api/submission-assets/create/${id}/${assetType}`,
});
test("uncertain create reuses key, sequential attachment retry survives a new controller", async () => {
  const { create, rows } = setup();
  const keys = [],
    uploads = [];
  const metadata = async (_payload, key) => {
    keys.push(key);
    if (keys.length === 1) throw Error("Lost response");
    return { id: key, status: "pending" };
  };
  const upload = async (id, type, originalFile) => {
    expect(originalFile.name).toBe(`${type}.png`);
    expect(originalFile.type).toBe("image/png");
    expect(await originalFile.text()).toBe("fixture");
    uploads.push(type);
    if (uploads.length === 2) throw Error("Interrupted file");
    return successfulAsset(id, type);
  };
  const options = { scope, kind: "create", current: () => true, metadata, upload };
  await expect(create().submit({ ...options, proposal })).rejects.toThrow(
    "Lost response",
  );
  await expect(create().submit(options)).rejects.toThrow("Interrupted file");
  expect(rows.get(scope).uploads.map((entry) => entry.assetType)).toEqual(["map"]);
  await create().submit(options);
  expect(keys).toEqual([keys[0], keys[0]]);
  expect(uploads).toEqual(["logo", "map", "map"]);
  expect(rows.size).toBe(0);
});
test("account change after metadata acknowledgement stops upload; only original owner can read or resume", async () => {
  const { create, rows } = setup();
  let current = true;
  const keys = [];
  const metadata = async (_payload, key) => {
    keys.push(key);
    current = false;
    return { id: key, status: "pending" };
  };
  const options = {
    scope,
    kind: "create",
    current: () => current,
    metadata,
    upload: () => {
      throw Error("Unexpected upload");
    },
  };
  await expect(create().submit({ ...options, proposal })).rejects.toThrow(
    "Account changed",
  );
  expect(rows.get(scope).receipt).toBeNull();
  expect(await create().read(contributionScope("other", "create", 0))).toBeUndefined();
  await expect(
    create().submit({
      ...options,
      scope: contributionScope("other", "create", 0),
      current: () => true,
    }),
  ).rejects.toThrow("No saved");
  expect(keys).toHaveLength(1);
});
test("known first rejection clears journal; ambiguous repeated rejection and invalid receipt cannot permit new send", async () => {
  const { create, rows } = setup();
  const options = {
    scope,
    kind: "create",
    current: () => true,
    upload: () => {
      throw Error("Unexpected upload");
    },
  };
  const rejected = () => {
    throw Object.assign(Error("Rejected"), {
      status: 400,
      code: "invalid_proposed_festival",
    });
  };
  await expect(
    create().submit({ ...options, proposal, metadata: rejected }),
  ).rejects.toThrow("Rejected");
  expect(rows.size).toBe(0);
  await expect(
    create().submit({
      ...options,
      proposal,
      metadata: async () => ({ id: "wrong", status: "pending" }),
    }),
  ).rejects.toThrow("confirmation was incomplete");
  await expect(create().submit({ ...options, metadata: rejected })).rejects.toThrow(
    "Rejected",
  );
  expect(rows.size).toBe(1);
  await expect(
    create().submit({ ...options, proposal, metadata: rejected }),
  ).rejects.toThrow("previous submission");
});

test("generic upstream 400 is ambiguous, so the same request key is retained", async () => {
  const { create, rows } = setup();
  const opts = {
    scope,
    kind: "create",
    current: () => true,
    upload: () => {
      throw Error("Unexpected upload");
    },
  };
  await expect(
    create().submit({
      ...opts,
      proposal,
      metadata: () => {
        throw Object.assign(Error("Database unavailable"), {
          status: 400,
          code: "festival_create_submission_failed",
        });
      },
    }),
  ).rejects.toThrow("Database unavailable");
  expect(rows.get(scope).attempted).toBe(true);
  const key = rows.get(scope).key;
  await expect(
    create().submit({
      ...opts,
      metadata: (_payload, retryKey) => {
        expect(retryKey).toBe(key);
        throw Error("Still offline");
      },
    }),
  ).rejects.toThrow("Still offline");
});
test("edit uses original legacy key and sends same exact listing/schedule proposal", async () => {
  const { create, rows } = setup();
  const editScope = contributionScope("owner", "edit", 42);
  const payload = {
    festivalId: 42,
    proposedChanges: { name: "Fixture" },
    scheduleProposal: { fixture: true },
  };
  const key = "11111111-1111-4111-8111-111111111111";
  const opts = {
    scope: editScope,
    kind: "edit",
    current: () => true,
    proposal: { payload, uploads: [] },
    metadata: async (body, sentKey) => {
      expect(body).toEqual(payload);
      expect(sentKey).toBe(key);
      return { id: key, status: "pending" };
    },
  };
  await expect(
    create().submit({ ...opts, legacy: { serialized: JSON.stringify(payload) } }),
  ).rejects.toThrow("older submission is unresolved");
  expect(rows.size).toBe(0);
  await create().submit({
    ...opts,
    legacy: { serialized: JSON.stringify(payload), idempotencyKey: key },
  });
  expect(rows.size).toBe(0);
});
