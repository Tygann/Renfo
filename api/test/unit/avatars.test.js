import { expect, it, vi } from "vitest";
import { saveAvatar, removeAvatar, avatarProfile, readAvatar } from "../../domain/avatars.js";

it("rejects unsupported and oversized uploads without writing", async () => {
  const env = { FESTIVAL_ASSETS_PUBLIC: { put: vi.fn() }, IMAGES: {} };
  for (const file of [null, new Blob(["svg"], { type: "image/svg+xml" }), new Blob([new Uint8Array(5242881)], { type: "image/png" })]) {
    await expect(saveAvatar(env, "owner", file)).rejects.toMatchObject({ status: 400 });
  }
  expect(env.FESTIVAL_ASSETS_PUBLIC.put).not.toHaveBeenCalled();
});

it("transforms before replacing only the owner's object and removes it", async () => {
  const output = vi.fn().mockResolvedValue({ response: () => new Response("webp") });
  const transform = vi.fn().mockReturnValue({ output });
  const bucket = { put: vi.fn(), delete: vi.fn(), head: vi.fn().mockResolvedValue({ etag: "version" }), get: vi.fn().mockResolvedValue(null) };
  const env = { FESTIVAL_ASSETS_PUBLIC: bucket, IMAGES: { input: vi.fn().mockReturnValue({ transform }) } };
  await saveAvatar(env, "owner", new Blob(["image"], { type: "image/png" }));
  expect(transform).toHaveBeenCalledWith({ width: 256, height: 256, fit: "cover" });
  expect(bucket.put.mock.calls[0][0]).toBe("profile-avatars/owner.webp");
  expect(await avatarProfile(env, { id: "owner" })).toEqual({ id: "owner", avatar_url: "/api/avatars/owner?v=version" });
  await removeAvatar(env, "owner");
  expect(bucket.delete).toHaveBeenCalledWith("profile-avatars/owner.webp");
  expect((await readAvatar(env, "owner", {})).status).toBe(404);
});

it("keeps the previous avatar when decoding fails", async () => {
  const put = vi.fn();
  const env = { FESTIVAL_ASSETS_PUBLIC: { put }, IMAGES: { input: () => { throw new Error("decode"); } } };
  await expect(saveAvatar(env, "owner", new Blob(["bad"], { type: "image/png" }))).rejects.toMatchObject({ status: 400 });
  expect(put).not.toHaveBeenCalled();
});

it("does not re-create a deleted account avatar if account deletion races an upload", async () => {
  const output = vi.fn().mockResolvedValue({ response: () => new Response("webp") });
  const bucket = { put: vi.fn(), delete: vi.fn() };
  const env = { FESTIVAL_ASSETS_PUBLIC: bucket, IMAGES: { input: () => ({ transform: () => ({ output }) }) } };
  const file = new Blob(["image"], { type: "image/png" });
  await expect(saveAvatar(env, "owner", file, async () => false)).rejects.toMatchObject({status:401});
  expect(bucket.put).not.toHaveBeenCalled();
  const verify = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  await expect(saveAvatar(env, "owner", file, verify)).rejects.toMatchObject({status:401});
  expect(bucket.put.mock.calls[0][0]).toBe("profile-avatars/owner.webp");
  expect(bucket.delete).toHaveBeenCalledExactlyOnceWith("profile-avatars/owner.webp");
});
