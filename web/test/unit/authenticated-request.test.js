import { afterEach, expect, it, vi } from "vitest";
import {
  requestAuthenticated,
  requestAuthenticatedJson,
} from "../../src/lib/authenticated-request.js";

const options = {
  getAccessToken: async () => "token",
  url: "/api/test",
  errorMessage: "Request failed",
};
afterEach(() => vi.unstubAllGlobals());

it.each(["<html>proxy error</html>", "{", "", "   "])(
  "rejects malformed successful JSON: %j",
  async (body) => {
    vi.stubGlobal("fetch", async () => new Response(body));
    await expect(requestAuthenticatedJson(options)).rejects.toThrow(
      /server returned an (invalid|empty) response/,
    );
  },
);
it.each([204, 205])("preserves legitimate no-content status %i", async (status) => {
  vi.stubGlobal("fetch", async () => new Response(null, { status }));
  expect(await requestAuthenticatedJson(options)).toBeNull();
});
it("allows explicit empty-response contracts and valid JSON null", async () => {
  vi.stubGlobal("fetch", async () => new Response(""));
  expect(await requestAuthenticatedJson({ ...options, allowEmpty: true })).toBeNull();
  vi.stubGlobal("fetch", async () => new Response("null"));
  expect(await requestAuthenticatedJson(options)).toBeNull();
});
it("does not confuse invalid write receipts with known server rejections", async () => {
  vi.stubGlobal("fetch", async () => new Response("<html>unknown receipt</html>"));
  const error = await requestAuthenticatedJson({
    ...options,
    method: "POST",
    body: {},
  }).catch((error) => error);
  expect(error).toBeInstanceOf(Error);
  expect(error.status).toBeUndefined();
  vi.stubGlobal(
    "fetch",
    async () => new Response("<html>gateway error</html>", { status: 502 }),
  );
  await expect(requestAuthenticatedJson(options)).rejects.toMatchObject({
    status: 502,
    message: "Request failed 502.",
  });
});
it("preserves structured API errors and blob downloads", async () => {
  vi.stubGlobal(
    "fetch",
    async () =>
      new Response(JSON.stringify({ message: "Already taken" }), { status: 409 }),
  );
  await expect(requestAuthenticatedJson(options)).rejects.toMatchObject({
    status: 409,
    message: "Already taken",
  });
  vi.stubGlobal("fetch", async () => new Response("image"));
  expect(
    await (await requestAuthenticated({ ...options, responseType: "blob" })).text(),
  ).toBe("image");
});
