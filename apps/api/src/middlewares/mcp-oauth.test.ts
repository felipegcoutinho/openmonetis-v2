import assert from "node:assert/strict";
import test from "node:test";
import { Hono } from "hono";
import type { ApiVariables } from "../types/context";
import { createMcpOAuthGuard, isOAuthProviderPath, normalizeAuthorizationUrl } from "./mcp-oauth";

const origin = "https://finance.example";
const base = `${origin}/api/auth`;

function createApp(enabled = true) {
  const seen: Request[] = [];
  const app = new Hono<{ Variables: ApiVariables }>();
  app.use("*", createMcpOAuthGuard({ enabled, errorPage: `${origin}/oauth/error` }));
  app.all("*", (context) => {
    seen.push(context.req.raw);
    return context.json({ client: context.get("oauthClientId") ?? null });
  });
  return { app, seen };
}

test("the provider paths are recognized however they are written", () => {
  for (const path of [
    "/api/auth/oauth2/introspect",
    "/api/auth//oauth2/token",
    "/api/auth/OAUTH2/token",
    "/api/auth/%6fauth2/token",
    "/api/auth/oauth2%2ftoken",
    "/api/auth/admin/oauth2/create-client",
    "/api/auth/.well-known/openid-configuration",
    "/api/auth/%",
  ]) {
    assert.equal(isOAuthProviderPath(path), true, path);
  }
  for (const path of ["/api/auth/sign-in/email", "/api/auth/callback/google"]) {
    assert.equal(isOAuthProviderPath(path), false, path);
  }
});

test("only the five operations pass, and none when the server is off", async () => {
  const { app, seen } = createApp();
  assert.equal((await app.request(`${base}/oauth2/introspect`, { method: "POST" })).status, 404);
  const wrongMethod = await app.request(`${base}/oauth2/token`);
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get("allow"), "POST");
  assert.equal(seen.length, 0);
  assert.equal((await app.request(`${base}/sign-in/email`, { method: "POST" })).status, 200);

  const off = createApp(false);
  assert.equal((await off.app.request(`${base}/oauth2/token`, { method: "POST" })).status, 404);
  assert.equal((await off.app.request(`${base}/sign-in/email`, { method: "POST" })).status, 200);
});

test("an authorization always asks for consent and keeps what cannot be changed", () => {
  const normalize = (query: string) =>
    normalizeAuthorizationUrl(new URL(`${base}/oauth2/authorize?${query}`)).searchParams;
  assert.equal(normalize("state=1").get("scope"), "mcp:read offline_access");
  assert.equal(normalize("scope=mcp:read").get("scope"), "mcp:read offline_access");
  // An unknown scope stays, so the provider refuses it instead of granting less in silence.
  assert.equal(normalize("scope=openid").get("scope"), "mcp:read offline_access openid");
  for (const prompt of ["none", "select_account", "create", "consent"]) {
    assert.equal(normalize(`prompt=${prompt}`).get("prompt"), "consent", prompt);
  }
  assert.equal(normalize("prompt=login").get("prompt"), "login consent");
  assert.equal(normalize("max_age=0&max_age=1").has("max_age"), false);
  assert.equal(normalize("state=a%20b").get("state"), "a b");
});

test("a registration is rebuilt without credentials or extra fields", async () => {
  const { app, seen } = createApp();
  const response = await app.request(`${base}/oauth2/register`, {
    method: "POST",
    headers: { cookie: "session=1", authorization: "Bearer x", "content-type": "application/json" },
    body: JSON.stringify({
      client_name: "Claude",
      redirect_uris: ["http://localhost:1/cb", "http://localhost:1/cb"],
      jwks_uri: "http://169.254.169.254/",
      client_secret: "x",
    }),
  });
  assert.equal(response.status, 200);
  assert.equal(seen[0].headers.get("cookie"), null);
  assert.equal(seen[0].headers.get("authorization"), null);
  assert.deepEqual(await seen[0].json(), {
    client_name: "Claude",
    redirect_uris: ["http://localhost:1/cb"],
    application_type: "native",
    token_endpoint_auth_method: "none",
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    scope: "mcp:read offline_access",
  });
});

test("the client is read for the limits without consuming the body", async () => {
  const { app, seen } = createApp();
  const send = (client_id: string) =>
    app.request(`${base}/oauth2/token`, {
      method: "POST",
      body: new URLSearchParams({ client_id, code: "abc" }),
    });
  assert.deepEqual(await (await send("client-1")).json(), { client: "client-1" });
  assert.match(await seen[0].text(), /code=abc/);
  assert.deepEqual(await (await send("a b\n")).json(), { client: "unknown" });
});
