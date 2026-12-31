import { afterEach, beforeEach, expect, it, vi } from "vitest";

let auth;
const session = {
  access_token: "token",
  user: { id: "owner", email: "owner@example.com" },
};
const profile = { id: "owner", username: "Owner", role: "user" };
beforeEach(async () => {
  vi.resetModules();
  vi.stubGlobal("window", {
    RENFO_CONFIG: {
      SUPABASE_URL: "https://auth.test",
      SUPABASE_PUBLISHABLE_KEY: "public",
    },
    supabase: {
      createClient: () => ({ auth: { getSession: async () => ({ data: { session } }) } }),
    },
  });
  auth = await import("../../src/lib/auth.js");
});
afterEach(() => vi.unstubAllGlobals());

it("updates only the verified account's Auth email without writing a profile email", async () => {
  const updateUser = vi
    .fn()
    .mockResolvedValue({ data: { user: session.user }, error: null });
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  globalThis.window.supabase.createClient = () => ({
    auth: { getSession: async () => ({ data: { session } }), updateUser },
  });
  await auth.updateCurrentEmail(" New@Example.com ", "owner");
  expect(updateUser).toHaveBeenCalledWith({ email: "new@example.com" });
  expect(fetch).not.toHaveBeenCalled();
  await expect(auth.updateCurrentEmail("new@example.com", "other")).rejects.toThrow(
    "Sign in again",
  );
  expect(updateUser).toHaveBeenCalledTimes(1);
});

it("reads profiles through the API without accessing Supabase tables", async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(profile)));
  vi.stubGlobal("fetch", fetch);
  expect(await auth.getCurrentProfile()).toEqual(profile);
  expect(fetch).toHaveBeenCalledWith(
    "/api/profile",
    expect.objectContaining({
      method: "GET",
      headers: { Authorization: "Bearer token" },
      signal: expect.any(AbortSignal),
    }),
  );
});

it("refuses a password update after the signed-in account changes", async () => {
  const updateUser = vi.fn();
  globalThis.window.supabase.createClient = () => ({
    auth: { getSession: async () => ({ data: { session } }), updateUser },
  });
  await expect(
    auth.updateCurrentPassword("private-password", "another-owner"),
  ).rejects.toThrow("Sign in again");
  expect(updateUser).not.toHaveBeenCalled();
});

it("passes password updates to Supabase and surfaces its security errors", async () => {
  const updateUser = vi
    .fn()
    .mockResolvedValue({ error: new Error("Reauthentication required") });
  globalThis.window.supabase.createClient = () => ({
    auth: { getSession: async () => ({ data: { session } }), updateUser },
  });
  await expect(auth.updateCurrentPassword("private-password", "owner")).rejects.toThrow(
    "Reauthentication required",
  );
  expect(updateUser).toHaveBeenCalledWith({ password: "private-password" });
});

it("shares concurrent initialization and retries after a failed request", async () => {
  let reject;
  const fetch = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((_, fail) => {
          reject = fail;
        }),
    )
    .mockResolvedValueOnce(new Response(JSON.stringify(profile)));
  vi.stubGlobal("fetch", fetch);
  const first = auth.ensureProfile(session.user, session);
  const second = auth.ensureProfile(session.user, session);
  const settled = Promise.allSettled([first, second]);
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  reject(new Error("network"));
  expect((await settled).map((result) => result.status)).toEqual([
    "rejected",
    "rejected",
  ]);
  expect(await auth.ensureProfile(session.user, session)).toEqual(profile);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("initializes a missing profile and sends only username when editing", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response("null"))
    .mockResolvedValueOnce(new Response(JSON.stringify(profile)))
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ message: "That username is already taken." }), {
        status: 409,
      }),
    );
  vi.stubGlobal("fetch", fetch);
  expect(await auth.getCurrentProfile()).toEqual(profile);
  expect(fetch.mock.calls[1][1].method).toBe("POST");
  await expect(
    auth.updateCurrentProfile({ username: "Taken", role: "admin" }),
  ).rejects.toThrow("already taken");
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({ username: "Taken" });
});

it("does not retain a confirmed-deleted owner even when SDK still reports the old session", async () => {
  const data = new Map([
    ["renfo.auth", JSON.stringify(session)],
    ["renfo.theme", "dark"],
  ]);
  globalThis.window.localStorage = {
    getItem: (key) => data.get(key),
    removeItem: (key) => data.delete(key),
  };
  globalThis.window.sessionStorage = {};
  globalThis.window.supabase.createClient = () => ({
    auth: {
      getSession: async () => ({ data: { session } }),
      signOut: async () => {
        throw new Error("offline");
      },
    },
  });
  await auth.discardDeletedAccount("owner");
  expect(await auth.getCurrentSession()).toBeNull();
  expect(data.has("renfo.auth")).toBe(false);
  expect(data.get("renfo.theme")).toBe("dark");
});

it("keeps the existing email sign-up redirect and implicit URL session detection", async () => {
  globalThis.window.location = {
    origin: "https://www.renfo.app",
    pathname: "/f/fair",
    search: "?source=email",
  };
  const signUp = vi.fn(async () => ({ data: { user: null, session: null } }));
  const create = vi.fn(() => ({ auth: { signUp } }));
  globalThis.window.supabase.createClient = create;
  await auth.signUpWithPassword({
    email: " TEST@example.com ",
    password: "test-password",
  });
  expect(create.mock.calls[0][2].auth).toMatchObject({
    detectSessionInUrl: true,
    persistSession: true,
    storageKey: "renfo.auth",
  });
  expect(create.mock.calls[0][2].auth.flowType).toBeUndefined();
  expect(signUp).toHaveBeenCalledWith({
    email: "test@example.com",
    password: "test-password",
    options: { emailRedirectTo: "https://www.renfo.app/f/fair?source=email" },
  });
});
