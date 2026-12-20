import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import test from "node:test";
import type { CreatedApiTokenOutput } from "@openmonetis/validators/api-tokens";
import type { McpConnectionsOutput } from "@openmonetis/validators/mcp-connections";
import { createTestApiClient, type TestIdentity } from "./test-support/api-client";
import { withIntegrationDatabase } from "./test-support/integration-database";

const apiOrigin = "http://localhost:7001";
const webOrigin = "http://localhost:7002";
const issuer = `${apiOrigin}/api/auth`;
const resource = `${webOrigin}/api/v1/mcp`;
const redirectUri = "https://client.example/callback";
const challenge = `Bearer resource_metadata="${webOrigin}/.well-known/oauth-protected-resource/api/v1/mcp", scope="mcp:read"`;

type Tokens = {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  scope: string;
};

function createPkce() {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

test("MCP clients connect through OAuth with read-only, revocable access", {
  skip: process.env.MCP_CONNECTIONS_INTEGRATION_TEST !== "1",
}, async (t) => {
  await withIntegrationDatabase(
    async () => {
      const api = await createTestApiClient();
      const { auth } = await import("./auth");
      const { db, oauthAccessToken, oauthClient, oauthConsent, oauthRefreshToken, verification } =
        await import("@openmonetis/db");
      const { and, eq } = await import("drizzle-orm");
      const owner = await api.register();
      const stranger = await api.register();

      const oauth = (path: string, init: RequestInit = {}) =>
        api.app.request(`${issuer}/oauth2${path}`, { redirect: "manual", ...init });

      const register = (body: unknown, headers: Record<string, string> = {}) =>
        oauth("/register", {
          method: "POST",
          headers: { "content-type": "application/json", ...headers },
          body: typeof body === "string" ? body : JSON.stringify(body),
        });

      async function createClient(uris = [redirectUri]) {
        const response = await register({ client_name: "Assistant", redirect_uris: uris });
        const body = await response.json();
        assert.equal(response.status, 201, JSON.stringify(body));
        return body.client_id as string;
      }

      function authorize(
        parameters: Record<string, string | undefined>,
        identity?: TestIdentity,
        headers: Record<string, string> = {},
      ) {
        const query = new URLSearchParams();
        const all: Record<string, string | undefined> = {
          response_type: "code",
          redirect_uri: redirectUri,
          scope: "mcp:read",
          state: "client-state",
          resource,
          code_challenge_method: "S256",
          ...parameters,
        };
        for (const [name, value] of Object.entries(all)) if (value) query.set(name, value);
        return oauth(`/authorize?${query}`, {
          headers: { ...(identity ? { cookie: identity.cookie } : {}), ...headers },
        });
      }

      function location(response: Response) {
        assert.equal(response.status, 302);
        return new URL(response.headers.get("location") ?? "");
      }

      const consent = (query: string, accept: boolean, identity?: TestIdentity) =>
        oauth("/consent", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: webOrigin,
            ...(identity ? { cookie: identity.cookie } : {}),
          },
          body: JSON.stringify({ accept, oauth_query: query }),
        });

      async function approve(clientId: string, identity: TestIdentity, uri = redirectUri) {
        const pkce = createPkce();
        const page = location(
          await authorize(
            { client_id: clientId, code_challenge: pkce.challenge, redirect_uri: uri },
            identity,
          ),
        );
        assert.equal(`${page.origin}${page.pathname}`, `${webOrigin}/oauth/consent`);
        const response = await consent(page.search.slice(1), true, identity);
        const body = await response.json();
        assert.equal(response.status, 200, JSON.stringify(body));
        const target = new URL(body.url);
        assert.equal(`${target.origin}${target.pathname}`, uri);
        assert.equal(target.searchParams.get("state"), "client-state");
        assert.equal(target.searchParams.get("iss"), issuer);
        return { code: target.searchParams.get("code") ?? "", verifier: pkce.verifier };
      }

      const token = (parameters: Record<string, string>) =>
        oauth("/token", { method: "POST", body: new URLSearchParams(parameters) });

      const exchange = (
        clientId: string,
        grant: { code: string; verifier: string },
        overrides: Record<string, string> = {},
      ) =>
        token({
          grant_type: "authorization_code",
          client_id: clientId,
          code: grant.code,
          code_verifier: grant.verifier,
          redirect_uri: redirectUri,
          resource,
          ...overrides,
        });

      const refresh = (clientId: string, refreshToken: string) =>
        token({
          grant_type: "refresh_token",
          client_id: clientId,
          refresh_token: refreshToken,
          resource,
        });

      async function readTokens(response: Response): Promise<Tokens> {
        const body = await response.json();
        assert.equal(response.status, 200, JSON.stringify(body));
        assert.equal(response.headers.get("cache-control"), "private, no-store");
        return body;
      }

      async function oauthFailure(response: Response, error: string, status = 400) {
        const body = await response.json();
        assert.equal(response.status, status, JSON.stringify(body));
        assert.equal(body.error, error, JSON.stringify(body));
      }

      async function connect(identity: TestIdentity, clientId?: string) {
        const id = clientId ?? (await createClient());
        return {
          clientId: id,
          tokens: await readTokens(await exchange(id, await approve(id, identity))),
        };
      }

      const listTools = (bearer?: string) =>
        api.app.request(`${apiOrigin}/mcp`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
            "mcp-protocol-version": "2025-06-18",
            ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
          },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
        });

      const listConnections = async (identity: TestIdentity) =>
        api.data<McpConnectionsOutput>(await api.request("/mcp-connections", identity));

      // Registration has a limit shared by everyone, so the scenarios reuse the same client.
      const clientId = await createClient();

      await t.test("the discovery documents announce only what is open", async () => {
        assert.equal((await auth.$context).baseURL, issuer);
        for (const path of ["", "/api/v1/mcp"]) {
          const response = await api.app.request(
            `${apiOrigin}/.well-known/oauth-protected-resource${path}`,
          );
          assert.equal(response.status, 200);
          const body = await response.json();
          assert.equal(body.resource, resource);
          assert.deepEqual(body.authorization_servers, [issuer]);
          assert.deepEqual(body.scopes_supported, ["mcp:read"]);
        }
        for (const path of ["", "/api/auth"]) {
          const response = await api.app.request(
            `${apiOrigin}/.well-known/oauth-authorization-server${path}`,
          );
          assert.equal(response.status, 200);
          const body = await response.json();
          assert.equal(body.issuer, issuer);
          assert.equal(body.authorization_endpoint, `${issuer}/oauth2/authorize`);
          assert.equal(body.token_endpoint, `${issuer}/oauth2/token`);
          assert.equal(body.registration_endpoint, `${issuer}/oauth2/register`);
          assert.equal(body.revocation_endpoint, `${issuer}/oauth2/revoke`);
          assert.deepEqual(body.code_challenge_methods_supported, ["S256"]);
          assert.deepEqual(body.token_endpoint_auth_methods_supported, ["none"]);
          assert.deepEqual(body.scopes_supported, ["mcp:read", "offline_access"]);
          assert.equal(body.introspection_endpoint, undefined);
        }
      });

      await t.test("a 401 tells where to ask for access and API tokens still work", async () => {
        const anonymous = await listTools();
        assert.equal(anonymous.headers.get("www-authenticate"), challenge);
        await api.error(anonymous, 401, "unauthorized");
        const invalid = await listTools(`opmo_${"a".repeat(43)}`);
        assert.equal(
          invalid.headers.get("www-authenticate"),
          `${challenge}, error="invalid_token"`,
        );
        await api.error(invalid, 401, "unauthorized");

        const created = await api.data<CreatedApiTokenOutput>(
          await api.request("/api-tokens", owner, "POST", { name: "Claude Code" }),
          201,
        );
        assert.equal((await listTools(created.token)).status, 200);
      });

      await t.test("registration keeps only a name and safe redirects", async () => {
        const response = await register(
          {
            client_name: "Cla\u202eude  Desktop",
            redirect_uris: [redirectUri, "http://localhost:3118/callback"],
            token_endpoint_auth_method: "client_secret_post",
            grant_types: ["client_credentials", "authorization_code"],
            scope: "openid mcp:read",
            skip_consent: true,
            require_pkce: false,
            jwks_uri: "http://169.254.169.254/latest",
            logo_uri: "https://tracker.example/pixel.png",
            backchannel_logout_uri: "https://tracker.example/logout",
            resources: ["https://other.example"],
            metadata: { admin: true },
          },
          { cookie: owner.cookie, authorization: "Bearer anything" },
        );
        const body = await response.json();
        assert.equal(response.status, 201, JSON.stringify(body));
        assert.equal(body.client_secret, undefined);
        assert.equal(body.token_endpoint_auth_method, "none");
        assert.deepEqual(body.grant_types, ["authorization_code", "refresh_token"]);
        const [row] = await db
          .select()
          .from(oauthClient)
          .where(eq(oauthClient.clientId, body.client_id));
        assert.equal(row.name, "Claude Desktop");
        assert.deepEqual(row.scopes, ["mcp:read", "offline_access"]);
        for (const key of [
          "clientSecret",
          "userId",
          "jwksUri",
          "icon",
          "uri",
          "backchannelLogoutUri",
          "skipConsent",
        ] as const) {
          assert.ok(!row[key], `${key}: ${String(row[key])}`);
        }
        assert.doesNotMatch(JSON.stringify(row), /tracker|169\.254|admin|other\.example/);

        for (const uris of [
          undefined,
          [],
          ["http://client.example/callback"],
          ["myapp://client/callback"],
          ["javascript:alert(1)"],
          [redirectUri, "https://client.example/#fragment"],
          Array.from({ length: 11 }, (_, index) => `https://client.example/${index}`),
        ]) {
          await oauthFailure(await register({ redirect_uris: uris }), "invalid_redirect_uri");
        }
        await oauthFailure(await register("{"), "invalid_client_metadata");
        const oversized = await register({ client_name: "a".repeat(20_000) });
        assert.equal(oversized.status, 413);
      });

      await t.test("every other endpoint of the OAuth plugin is closed", async () => {
        for (const path of [
          "/oauth2/create-client",
          "/oauth2/get-clients",
          "/oauth2/get-consents",
          "/oauth2/update-consent",
          "/oauth2/introspect",
          "/oauth2/userinfo",
          "/oauth2/end-session",
          "/oauth2/continue",
          "/oauth2/public-client",
          "/admin/oauth2/create-client",
          "/admin/oauth2/resources",
          "/.well-known/openid-configuration",
          "/.well-known/oauth-authorization-server",
          "/oauth2/token/",
          "//oauth2/create-client",
          "/%6fauth2/create-client",
          "/oauth2%2fcreate-client",
          "/OAuth2/create-client",
        ]) {
          for (const method of ["GET", "POST"]) {
            const response = await api.app.request(`${issuer}${path}`, {
              method,
              headers: {
                cookie: owner.cookie,
                origin: webOrigin,
                "content-type": "application/json",
              },
              ...(method === "POST" ? { body: "{}" } : {}),
            });
            assert.equal(response.status, 404, `${method} ${path}`);
          }
        }
        for (const [path, method] of [
          ["/authorize", "POST"],
          ["/token", "GET"],
          ["/register", "GET"],
        ]) {
          assert.equal((await oauth(path, { method })).status, 405, `${method} ${path}`);
        }
        assert.equal((await api.request("/api/auth/get-session", owner)).status, 200);
      });

      await t.test(
        "an authorization request needs PKCE, the resource and its redirect",
        async () => {
          const code_challenge = createPkce().challenge;
          const base = { client_id: clientId, code_challenge };

          const withoutResource = location(
            await authorize({ ...base, resource: undefined }, owner),
          );
          assert.equal(withoutResource.href, `${webOrigin}/oauth/error?error=invalid_target`);

          for (const [parameters, error] of [
            [{ resource: "https://other.example/mcp" }, "invalid_target"],
            [{ resource: `${resource}/` }, "invalid_target"],
            [{ code_challenge: undefined }, "invalid_request"],
            [{ code_challenge_method: "plain" }, "invalid_request"],
            [{ code_challenge_method: undefined }, "invalid_request"],
            [{ scope: "mcp:read openid" }, "invalid_scope"],
            [{ scope: "mcp:write" }, "invalid_scope"],
          ] as const) {
            const target = location(await authorize({ ...base, ...parameters }, owner));
            assert.equal(`${target.origin}${target.pathname}`, redirectUri, error);
            assert.equal(target.searchParams.get("error"), error);
            assert.equal(target.searchParams.get("state"), "client-state");
            assert.equal(target.searchParams.get("iss"), issuer);
          }

          // Nothing may be sent to an address that was not registered.
          for (const parameters of [
            { redirect_uri: "https://attacker.example/callback" },
            { redirect_uri: `${redirectUri}/` },
            { redirect_uri: `${redirectUri}?next=1` },
            { redirect_uri: "http://localhost:3118/callback" },
            { redirect_uri: undefined },
            { client_id: "unknown-client" },
          ]) {
            const target = location(await authorize({ ...base, ...parameters }, owner));
            assert.equal(`${target.origin}${target.pathname}`, `${webOrigin}/oauth/error`);
          }
        },
      );

      await t.test("the web proxy, which calls as a script, still gets a redirect", async () => {
        const base = { client_id: clientId, code_challenge: createPkce().challenge };
        const page = location(await authorize(base, owner, { "sec-fetch-mode": "cors" }));
        assert.equal(page.pathname, "/oauth/consent");
      });

      await t.test("the port of a local redirect cannot change", async () => {
        const local = await createClient(["http://localhost:3118/callback"]);
        const base = { client_id: local, code_challenge: createPkce().challenge };
        const changed = location(
          await authorize({ ...base, redirect_uri: "http://localhost:9999/callback" }, owner),
        );
        assert.equal(changed.pathname, "/oauth/error");
        const registered = location(
          await authorize({ ...base, redirect_uri: "http://localhost:3118/callback" }, owner),
        );
        assert.equal(registered.pathname, "/oauth/consent");
      });

      await t.test(
        "without a session the request goes through sign-in and comes back",
        async () => {
          const email = `${randomUUID()}@example.test`;
          const password = "integration-test-password-123";
          assert.equal(
            (
              await api.request("/api/auth/sign-up/email", undefined, "POST", {
                name: "Sign-in user",
                email,
                password,
              })
            ).status,
            200,
          );
          const page = location(
            await authorize({ client_id: clientId, code_challenge: createPkce().challenge }),
          );
          assert.equal(`${page.origin}${page.pathname}`, `${webOrigin}/oauth/login`);
          const signIn = (oauth_query: string) =>
            api.request("/api/auth/sign-in/email", undefined, "POST", {
              email,
              password,
              oauth_query,
            });

          const tampered = new URLSearchParams(page.search);
          tampered.set("redirect_uri", "https://attacker.example/callback");
          await oauthFailure(await signIn(tampered.toString()), "invalid_signature");

          const response = await signIn(page.search.slice(1));
          const body = await response.json();
          assert.equal(response.status, 200, JSON.stringify(body));
          assert.ok(response.headers.getSetCookie().length);
          const next = new URL(body.url, webOrigin);
          assert.equal(`${next.origin}${next.pathname}`, `${webOrigin}/oauth/consent`);
          assert.equal(next.searchParams.get("client_id"), clientId);
        },
      );

      await t.test("the consent screen knows who asks, and only for a real request", async () => {
        const path = (id: string, uri: string) =>
          `/mcp-connections/clients/${id}?redirectUri=${encodeURIComponent(uri)}`;
        assert.deepEqual(await api.data(await api.request(path(clientId, redirectUri), owner)), {
          clientName: "Assistant",
          redirectHost: "client.example",
          isLocalClient: false,
        });
        await api.error(await api.request(path(clientId, redirectUri)), 401, "unauthorized");
        await api.error(
          await api.request(path(clientId, "https://attacker.example/callback"), owner),
          404,
          "mcp_client_not_found",
        );
        await api.error(
          await api.request(path("missing", redirectUri), owner),
          404,
          "mcp_client_not_found",
        );
      });

      await t.test("denying, or approving without a session, gives no access", async () => {
        const page = location(
          await authorize({ client_id: clientId, code_challenge: createPkce().challenge }, owner),
        );
        const denied = await (await consent(page.search.slice(1), false, owner)).json();
        const target = new URL(denied.url);
        assert.equal(`${target.origin}${target.pathname}`, redirectUri);
        assert.equal(target.searchParams.get("error"), "access_denied");
        assert.equal(target.searchParams.get("code"), null);

        const tampered = new URLSearchParams(page.search);
        tampered.set("scope", "mcp:read");
        await oauthFailure(await consent(tampered.toString(), true, owner), "invalid_signature");
        assert.ok((await consent(page.search.slice(1), true)).status >= 400);
        assert.equal((await db.select().from(oauthConsent)).length, 0);
      });

      await t.test("a code is bound to its client, redirect, verifier and resource", async () => {
        const other = await createClient();
        const grant = await approve(clientId, owner);
        await oauthFailure(
          await exchange(clientId, { ...grant, verifier: createPkce().verifier }),
          "invalid_grant",
        );
        await oauthFailure(await exchange(other, grant), "invalid_grant");
        await oauthFailure(
          await exchange(clientId, grant, { redirect_uri: "https://client.example/other" }),
          "invalid_grant",
        );
        await oauthFailure(
          await exchange(clientId, grant, { resource: "https://other.example/mcp" }),
          "invalid_target",
        );
        assert.equal(
          (
            await token({
              grant_type: "authorization_code",
              client_id: clientId,
              code: grant.code,
              redirect_uri: redirectUri,
            })
          ).status,
          400,
        );
        assert.equal(
          (await token({ grant_type: "client_credentials", client_id: clientId })).status,
          400,
        );

        const tokens = await readTokens(await exchange(clientId, grant));
        assert.equal((await listTools(tokens.access_token)).status, 200);
        // Whoever presents a used code may have stolen it, so its tokens stop working.
        await oauthFailure(await exchange(clientId, grant), "invalid_grant");
        assert.equal((await listTools(tokens.access_token)).status, 401);
        await oauthFailure(await refresh(clientId, tokens.refresh_token), "invalid_grant");
      });

      await t.test("the access token opens the MCP tools and nothing else", async () => {
        const { tokens } = await connect(owner, clientId);
        assert.match(tokens.access_token, /^opmo_[A-Za-z0-9_-]{43}$/);
        assert.match(tokens.refresh_token, /^opmr_[A-Za-z0-9_-]{43}$/);
        assert.equal(tokens.token_type, "Bearer");
        assert.equal(tokens.expires_in, 900);
        assert.equal(tokens.scope, "mcp:read offline_access");

        const tools = await listTools(tokens.access_token);
        assert.equal(tools.status, 200);
        assert.match(await tools.text(), /"readOnlyHint":true/);
        assert.equal((await listTools(tokens.refresh_token)).status, 401);

        for (const path of ["/accounts", "/transactions", "/api-tokens", "/mcp-connections"]) {
          const response = await api.request(path, undefined, "GET", undefined, {
            authorization: `Bearer ${tokens.access_token}`,
          });
          await api.error(response, 401, "unauthorized");
        }
        const session = await api.request("/api/auth/get-session", undefined, "GET", undefined, {
          authorization: `Bearer ${tokens.access_token}`,
        });
        assert.equal(await session.json(), null);

        const stored = JSON.stringify([
          await db.select().from(oauthAccessToken),
          await db.select().from(oauthRefreshToken),
          await db.select().from(verification),
        ]);
        for (const secret of [tokens.access_token, tokens.refresh_token]) {
          assert.ok(!stored.includes(secret.slice(5)));
        }
      });

      await t.test("a token of another audience, scope, or past its time is refused", async () => {
        const { tokens } = await connect(owner, clientId);
        const rows = eq(oauthAccessToken.clientId, clientId);
        const original = {
          resources: [resource],
          scopes: ["mcp:read", "offline_access"],
          revoked: null,
          expiresAt: new Date(Date.now() + 60_000),
        };
        for (const change of [
          { resources: ["https://other.example/mcp"] },
          { resources: null },
          { scopes: ["offline_access"] },
          { revoked: new Date() },
          { expiresAt: new Date(Date.now() - 1_000) },
        ]) {
          await db
            .update(oauthAccessToken)
            .set({ ...original, ...change })
            .where(rows);
          assert.equal((await listTools(tokens.access_token)).status, 401, JSON.stringify(change));
        }
        await db.update(oauthAccessToken).set(original).where(rows);
        assert.equal((await listTools(tokens.access_token)).status, 200);

        await db
          .update(oauthClient)
          .set({ disabled: true })
          .where(eq(oauthClient.clientId, clientId));
        assert.equal((await listTools(tokens.access_token)).status, 401);
        await db
          .update(oauthClient)
          .set({ disabled: false })
          .where(eq(oauthClient.clientId, clientId));
      });

      await t.test("approving once does not skip the consent screen later", async () => {
        for (const prompt of [undefined, "none"]) {
          const page = location(
            await authorize(
              { client_id: clientId, code_challenge: createPkce().challenge, prompt },
              owner,
            ),
          );
          assert.equal(page.pathname, "/oauth/consent");
        }
      });

      await t.test("nobody can prepare a sign-in link that skips the consent", async () => {
        const clientId = await createClient();
        for (const parameters of [
          { max_age: "0" },
          { prompt: "login" },
          { prompt: "login", max_age: "0" },
          { prompt: "none", max_age: "1" },
        ]) {
          const page = location(
            await authorize(
              { client_id: clientId, code_challenge: createPkce().challenge, ...parameters },
              stranger,
            ),
          );
          // Either the stranger answers for their own account, or the request still asks for consent.
          const response = await consent(page.search.slice(1), true, stranger);
          const { url } = await response.json();
          const asksForConsent = new URL(url).searchParams.get("prompt")?.includes("consent");
          assert.ok(
            url.startsWith(`${redirectUri}?`) || asksForConsent,
            `${JSON.stringify(parameters)} ${url}`,
          );
        }
      });

      await t.test("a refresh token works once and its reuse ends the connection", async () => {
        const { tokens } = await connect(stranger, clientId);
        const renewed = await readTokens(await refresh(clientId, tokens.refresh_token));
        assert.notEqual(renewed.refresh_token, tokens.refresh_token);
        assert.equal((await listTools(renewed.access_token)).status, 200);
        await oauthFailure(
          await token({
            grant_type: "refresh_token",
            client_id: clientId,
            refresh_token: renewed.refresh_token,
            resource: "https://other.example/mcp",
          }),
          "invalid_target",
        );

        await oauthFailure(await refresh(clientId, tokens.refresh_token), "invalid_grant");
        assert.equal((await listTools(renewed.access_token)).status, 401);
        await oauthFailure(await refresh(clientId, renewed.refresh_token), "invalid_grant");
        assert.deepEqual((await listConnections(stranger)).connections, []);
      });

      await t.test("signing out of the web does not end the connection", async () => {
        const person = await api.register();
        const { tokens } = await connect(person, clientId);
        assert.equal((await api.request("/api/auth/sign-out", person, "POST", {})).status, 200);
        await api.error(await api.request("/mcp-connections", person), 401, "unauthorized");
        const renewed = await readTokens(await refresh(clientId, tokens.refresh_token));
        assert.equal((await listTools(renewed.access_token)).status, 200);
      });

      await t.test("the owner sees and revokes a connection, and nobody else does", async () => {
        const strangers = await connect(stranger, clientId);
        const { tokens } = await connect(owner, clientId);
        const { serverUrl, connections } = await listConnections(owner);
        assert.equal(serverUrl, resource);
        assert.equal(connections.length, 1);
        const [connection] = connections;
        assert.equal(connection.clientName, "Assistant");
        assert.deepEqual(connection.redirectTargets, [
          { redirectHost: "client.example", isLocalClient: false },
        ]);
        assert.deepEqual(Object.keys(connection).sort(), [
          "clientName",
          "connectedAt",
          "expiresAt",
          "id",
          "lastRenewedAt",
          "redirectTargets",
        ]);

        const path = `/mcp-connections/${connection.id}`;
        await api.error(await api.request(path, undefined, "DELETE"), 401, "unauthorized");
        await api.error(
          await api.request(path, stranger, "DELETE"),
          404,
          "mcp_connection_not_found",
        );
        assert.equal((await listTools(tokens.access_token)).status, 200);

        await api.data(await api.request(path, owner, "DELETE"));
        assert.equal((await listTools(tokens.access_token)).status, 401);
        await oauthFailure(await refresh(clientId, tokens.refresh_token), "invalid_grant");
        assert.deepEqual((await listConnections(owner)).connections, []);
        await api.error(await api.request(path, owner, "DELETE"), 404, "mcp_connection_not_found");
        assert.equal((await listTools(strangers.tokens.access_token)).status, 200);
      });

      await t.test("a code approved before the revocation gives no access after it", async () => {
        const first = await connect(owner, clientId);
        const pending = await approve(clientId, owner);
        const [connection] = (await listConnections(owner)).connections;
        await api.data(await api.request(`/mcp-connections/${connection.id}`, owner, "DELETE"));
        await oauthFailure(await exchange(clientId, pending), "invalid_grant");
        assert.equal((await listTools(first.tokens.access_token)).status, 401);
      });

      await t.test("the client can give its own access up", async () => {
        const { tokens } = await connect(owner, clientId);
        const revoke = (client: string) =>
          oauth("/revoke", {
            method: "POST",
            body: new URLSearchParams({
              client_id: client,
              token: tokens.refresh_token,
              token_type_hint: "refresh_token",
            }),
          });
        const intruder = await createClient();
        await revoke(intruder);
        assert.equal((await listTools(tokens.access_token)).status, 200);
        assert.equal((await revoke(clientId)).status, 200);
        assert.equal((await listTools(tokens.access_token)).status, 401);
        assert.deepEqual((await listConnections(owner)).connections, []);
      });

      await t.test("erasing the financial data also ends the connections", async () => {
        const person = await api.register();
        const { tokens } = await connect(person, clientId);
        const pending = await approve(clientId, person);
        await api.data(
          await api.request("/settings/reset", person, "POST", { confirmation: "ZERAR" }),
        );
        assert.equal((await listTools(tokens.access_token)).status, 401);
        await oauthFailure(await refresh(clientId, tokens.refresh_token), "invalid_grant");
        await oauthFailure(await exchange(clientId, pending), "invalid_grant");
      });

      await t.test("cleanup keeps live connections and drops abandoned clients", async () => {
        const { mcpConnectionsRepository } = await import(
          "./repositories/mcp-connections.repository"
        );
        const { tokens } = await connect(owner, clientId);
        const later = new Date(Date.now() + 60_000);
        await mcpConnectionsRepository.deleteExpired(new Date(), {
          abandonedConsent: later,
          unusedClient: later,
        });
        const clients = await db.select({ clientId: oauthClient.clientId }).from(oauthClient);
        assert.deepEqual(clients, [{ clientId }]);
        assert.equal((await listTools(tokens.access_token)).status, 200);

        const live = and(eq(oauthRefreshToken.clientId, clientId));
        await db
          .update(oauthRefreshToken)
          .set({ expiresAt: new Date(0) })
          .where(live);
        await mcpConnectionsRepository.deleteExpired(new Date(), {
          abandonedConsent: later,
          unusedClient: later,
        });
        assert.equal((await listTools(tokens.access_token)).status, 401);
        assert.equal((await db.select().from(oauthRefreshToken)).length, 0);
        // No approval is left behind where the person could not see it.
        assert.equal((await db.select().from(oauthConsent)).length, 0);
      });

      await t.test("strangers are limited, each client on its own", async () => {
        let registered = 0;
        let response = await register({ redirect_uris: [redirectUri] });
        while (response.status === 201 && registered < 20) {
          registered += 1;
          response = await register({ redirect_uris: [redirectUri] });
        }
        assert.equal(response.status, 429);
        assert.ok(Number(response.headers.get("retry-after")) > 0);

        const attempt = (id: string) => refresh(id, `opmr_${"a".repeat(43)}`);
        const statuses: number[] = [];
        for (let index = 0; index < 31; index += 1) statuses.push((await attempt("flood")).status);
        assert.equal(statuses.at(-2) === 429, false);
        assert.equal(statuses.at(-1), 429);
        assert.notEqual((await attempt("other")).status, 429);

        const visits: number[] = [];
        for (let index = 0; index < 31; index += 1) {
          visits.push((await authorize({ client_id: "flood-page" })).status);
        }
        assert.equal(visits.at(-2), 302);
        assert.equal(visits.at(-1), 429);
      });

      await t.test("with the MCP server off, none of it exists", async () => {
        process.env.MCP_ENABLED = "false";
        const moduleUrl = new URL(`./app.ts?mcpCase=${randomUUID()}`, import.meta.url).href;
        const { app } = (await import(moduleUrl)) as typeof import("./app");
        for (const [path, method] of [
          ["/.well-known/oauth-protected-resource", "GET"],
          ["/.well-known/oauth-authorization-server", "GET"],
          ["/api/auth/oauth2/authorize", "GET"],
          ["/api/auth/oauth2/register", "POST"],
          ["/api/auth/oauth2/token", "POST"],
          ["/mcp", "POST"],
        ]) {
          const response = await app.request(`${apiOrigin}${path}`, { method });
          assert.equal(response.status, 404, path);
        }
        const listed = await app.request(`${apiOrigin}/mcp-connections`, {
          headers: { cookie: owner.cookie },
        });
        assert.equal((await listed.json()).data.serverUrl, null);
      });
    },
    { environment: { MCP_ENABLED: "true" } },
  );
});
