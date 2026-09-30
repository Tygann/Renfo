import { afterEach, expect, it, vi } from "vitest";
import worker from "../../worker.js";
import { initializeProfile } from "../../domain/profiles.js";

const env = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_API_KEY: "public-key",
};
const user = {
  id: "owner",
  email: "Owner@Example.com",
  user_metadata: { display_name: "Owner" },
};
const profile = {
  id: "owner",
  username: "Owner",
  email: "owner@example.com",
  role: "user",
};
const json = (value, status = 200) => new Response(JSON.stringify(value), { status });
afterEach(() => vi.unstubAllGlobals());
const request = (method = "GET", body) =>
  new Request("https://renfo.app/api/profile", {
    method,
    headers: { Authorization: "Bearer user-token", "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

it("requires authentication and exposes a private, uncached profile read", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(json(user))
    .mockResolvedValueOnce(json([profile]));
  vi.stubGlobal("fetch", fetch);
  expect(
    (await worker.fetch(new Request("https://renfo.app/api/profile"), env)).status,
  ).toBe(401);
  expect(fetch).not.toHaveBeenCalled();
  const response = await worker.fetch(request(), env);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toEqual(profile);
  expect(new URL(fetch.mock.calls[1][0]).searchParams.get("id")).toBe("eq.owner");
  expect(fetch.mock.calls[1][1].headers.get("Authorization")).toBe("Bearer user-token");
  expect(fetch.mock.calls[1][1].headers.get("apikey")).toBe("public-key");
});

it("accepts only username changes for the authenticated owner", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(json(user))
    .mockResolvedValueOnce(json([{ ...profile, username: "New name" }]));
  vi.stubGlobal("fetch", fetch);
  const response = await worker.fetch(
    request("PATCH", {
      username: " New name ",
      id: "other",
      email: "other@example.com",
      role: "admin",
    }),
    env,
  );
  expect(response.status).toBe(200);
  const [url, options] = fetch.mock.calls[1];
  expect(new URL(url).searchParams.get("id")).toBe("eq.owner");
  expect(new URL(url).searchParams.has("limit")).toBe(false);
  expect(JSON.parse(options.body)).toEqual({ username: "New name" });
});

it("rejects empty usernames before writing and translates unique conflicts", async () => {
  const fetch = vi.fn().mockResolvedValue(json(user));
  vi.stubGlobal("fetch", fetch);
  expect((await worker.fetch(request("PATCH", { username: " " }), env)).status).toBe(400);
  expect(fetch).toHaveBeenCalledTimes(1);
  fetch
    .mockResolvedValueOnce(json(user))
    .mockResolvedValueOnce(
      json({ code: "23505", message: "profiles_username_ci_unique_idx" }, 409),
    );
  const response = await worker.fetch(request("PATCH", { username: "Taken" }), env);
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ message: "That username is already taken." });
});

it("derives initial profile identity from verified auth and preserves existing names", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(json([profile]));
  vi.stubGlobal("fetch", fetch);
  expect(await initializeProfile(env, "token", user)).toEqual(profile);
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
    id: "owner",
    email: "owner@example.com",
  });
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("does not block initialization when the derived name is already taken", async () => {
  const unnamed = { ...profile, username: null };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(json([unnamed]))
    .mockResolvedValueOnce(json({ code: "23505", message: "username" }, 409))
    .mockResolvedValueOnce(json([unnamed]));
  vi.stubGlobal("fetch", fetch);
  expect(await initializeProfile(env, "token", user)).toEqual(unnamed);
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({ username: "Owner" });
  expect(new URL(fetch.mock.calls[2][0]).searchParams.get("or")).toBe(
    "(username.is.null,username.eq.)",
  );
});

it("handles preflight and malformed JSON without leaking upstream details", async () => {
  const fetch = vi.fn().mockResolvedValue(json(user));
  vi.stubGlobal("fetch", fetch);
  expect(
    (
      await worker.fetch(
        new Request("https://renfo.app/api/profile", { method: "OPTIONS" }),
        env,
      )
    ).status,
  ).toBe(204);
  expect(
    (
      await worker.fetch(
        new Request("https://renfo.app/api/profile", {
          method: "PATCH",
          headers: { Authorization: "Bearer token" },
          body: "{",
        }),
        env,
      )
    ).status,
  ).toBe(400);
  fetch.mockRejectedValueOnce(new Error("private upstream detail"));
  const response = await worker.fetch(request(), env);
  expect(response.status).toBe(502);
  expect(await response.text()).not.toContain("private upstream");
});
