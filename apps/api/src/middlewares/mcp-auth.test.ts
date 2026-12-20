import assert from "node:assert/strict";
import test from "node:test";
import { Hono } from "hono";
import type { ApiVariables } from "../types/context";
import { createRequireMcpToken } from "./mcp-auth";

const challenge = 'Bearer resource_metadata="https://finance.example/metadata", scope="mcp:read"';

function createApp() {
  const app = new Hono<{ Variables: ApiVariables }>();
  app.use(
    createRequireMcpToken({
      apiTokens: {
        authenticate: async (token) =>
          token === "opma_valid"
            ? ({ userId: "api", permission: "readWrite" } as Awaited<
                ReturnType<Parameters<typeof createRequireMcpToken>[0]["apiTokens"]["authenticate"]>
              >)
            : null,
      },
      connections: {
        authenticate: async (token) =>
          token === "opmo_valid" ? { userId: "oauth", permission: "read" } : null,
      },
      allowedOrigins: ["https://finance.example"],
      resourceMetadataUrl: "https://finance.example/metadata",
    }),
  );
  app.all("*", (context) =>
    context.json([context.get("userId"), context.get("apiTokenPermission")]),
  );
  return (headers: Record<string, string> = {}) => app.request("/mcp", { headers });
}

test("each kind of token is checked only by its own service", async () => {
  const request = createApp();
  assert.deepEqual(await (await request({ authorization: "Bearer opma_valid" })).json(), [
    "api",
    "readWrite",
  ]);
  assert.deepEqual(await (await request({ authorization: "Bearer opmo_valid" })).json(), [
    "oauth",
    "read",
  ]);
  for (const authorization of ["Bearer opmr_valid", "Bearer valid", "Basic opma_valid"]) {
    const response = await request({ authorization });
    assert.equal(response.status, 401, authorization);
    assert.equal(
      response.headers.get("www-authenticate"),
      `${challenge}, error="invalid_token"`,
      authorization,
    );
  }
});

test("without a token the challenge shows where to ask for one, and a cookie is not one", async () => {
  const request = createApp();
  for (const headers of [undefined, { cookie: "better-auth.session_token=x" }]) {
    const response = await request(headers);
    assert.equal(response.status, 401);
    assert.equal(response.headers.get("www-authenticate"), challenge);
  }
});

test("another site is refused even with a valid token", async () => {
  const request = createApp();
  const authorization = "Bearer opmo_valid";
  assert.equal((await request({ authorization, origin: "https://evil.example" })).status, 403);
  assert.equal((await request({ authorization, origin: "https://finance.example" })).status, 200);
});
