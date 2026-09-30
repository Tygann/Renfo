import { expect, it, vi } from "vitest";
import { createAccountSecurityFields } from "../../src/features/account-password.js";

it("does not repeat a successful password update when retrying a failed email change", async () => {
  const password = { value: "new-password" };
  const confirmation = { value: "new-password", focus: vi.fn() };
  const updatePassword = vi.fn().mockResolvedValue(undefined);
  const updateEmail = vi
    .fn()
    .mockRejectedValueOnce(new Error("Email unavailable"))
    .mockResolvedValue(undefined);
  const fields = createAccountSecurityFields({
    password,
    confirmation,
    email: { value: "new@example.com" },
    getEmail: () => "old@example.com",
    updatePassword,
    updateEmail,
  });
  await expect(fields.save("owner")).rejects.toThrow(
    "Password saved. Email change failed",
  );
  expect(password.value).toBe("");
  expect(confirmation.value).toBe("");
  await expect(fields.save("owner")).resolves.toEqual({
    passwordChanged: false,
    emailChangeRequested: true,
  });
  expect(updatePassword).toHaveBeenCalledTimes(1);
  expect(updateEmail).toHaveBeenCalledTimes(2);
});

it("preserves credentials when the optional fields are unchanged", async () => {
  const updatePassword = vi.fn();
  const updateEmail = vi.fn();
  const fields = createAccountSecurityFields({
    password: { value: "" },
    confirmation: { value: "", focus: vi.fn() },
    email: { value: " Owner@Example.com " },
    getEmail: () => "owner@example.com",
    updatePassword,
    updateEmail,
  });
  fields.validate();
  await fields.save("owner");
  expect(updatePassword).not.toHaveBeenCalled();
  expect(updateEmail).not.toHaveBeenCalled();
});
