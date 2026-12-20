import assert from "node:assert/strict";
import test from "node:test";
import { createMcpTokenDigest } from "../utils/mcp-oauth";
import {
  createMcpConnectionsService,
  type McpConnectionsRepository,
} from "./mcp-connections.service";

const resource = "https://finance.example/api/v1/mcp";
const token = `opmo_${"a".repeat(43)}`;
const digest = createMcpTokenDigest("a-development-secret-with-at-least-32-characters");

function createService(
  overrides: Partial<McpConnectionsRepository> = {},
  options: { enabled?: boolean; now?: () => Date } = {},
) {
  const repository: McpConnectionsRepository = {
    findActiveAccessToken: async () => null,
    findEnabledClient: async () => null,
    listActiveForUser: async () => [],
    revokeForUser: async () => false,
    deleteExpired: async () => {},
    ...overrides,
  };
  return createMcpConnectionsService(repository, { enabled: true, resource, digest, ...options });
}

test("a token is searched only by its digest, for this server and the read scope", async () => {
  const searches: unknown[] = [];
  const service = createService({
    findActiveAccessToken: async (value, required) => {
      searches.push(value, required);
      return { userId: "owner" };
    },
  });
  assert.deepEqual(await service.authenticate(token), { userId: "owner", permission: "read" });
  assert.deepEqual(searches, [
    digest("a".repeat(43), "access_token"),
    { resource, scope: "mcp:read" },
  ]);
  for (const invalid of [`opmr_${"a".repeat(43)}`, "opmo_short", `opma_${"a".repeat(43)}`]) {
    assert.equal(await service.authenticate(invalid), null);
  }
  assert.equal(searches.length, 2);
});

test("the digest depends on the kind of the token and on a strong secret", () => {
  assert.notEqual(digest("value", "access_token"), digest("value", "refresh_token"));
  assert.doesNotMatch(digest("value", "access_token"), /value/);
  assert.throws(() => createMcpTokenDigest("short"), /at least 32 characters/);
});

test("with the server off no token works, but connections can still be seen and revoked", async () => {
  const service = createService(
    {
      findActiveAccessToken: async () => ({ userId: "owner" }),
      revokeForUser: async () => true,
    },
    { enabled: false },
  );
  assert.equal(await service.authenticate(token), null);
  assert.equal((await service.list("owner")).serverUrl, null);
  assert.deepEqual(await service.revoke("connection", "owner"), { id: "connection" });
});

test("a client is described only for a redirect it registered", async () => {
  const service = createService({
    findEnabledClient: async () => ({
      name: "Cla\u202eude",
      redirectUris: ["https://claude.ai/callback"],
    }),
  });
  assert.deepEqual(await service.getClient("client", "https://claude.ai/callback"), {
    clientName: "Claude",
    redirectHost: "claude.ai",
    isLocalClient: false,
  });
  await assert.rejects(service.getClient("client", "https://evil.example/callback"), {
    code: "mcp_client_not_found",
  });
});

test("a connection shows every host the client can return to", async () => {
  const at = new Date("2026-12-19T12:00:00.000Z");
  const service = createService({
    listActiveForUser: async () => [
      {
        id: "connection",
        name: "Claude",
        redirectUris: ["https://claude.ai/a", "https://claude.ai/b", "https://evil.example/cb"],
        connectedAt: at,
        lastRenewedAt: at,
        expiresAt: at,
      },
    ],
  });
  const { connections } = await service.list("owner");
  assert.deepEqual(
    connections[0].redirectTargets.map(({ redirectHost }) => redirectHost),
    ["claude.ai", "evil.example"],
  );
});

test("cleanup runs at most once an hour and its failure goes no further", async (t) => {
  t.mock.method(console, "error", () => {});
  let runs = 0;
  let current = new Date("2026-12-19T12:00:00.000Z");
  const service = createService(
    {
      deleteExpired: async () => {
        runs += 1;
        throw new Error("database unavailable");
      },
    },
    { now: () => current },
  );
  await service.pruneWhenDue();
  await service.pruneWhenDue();
  assert.equal(runs, 1);
  current = new Date("2026-12-19T13:00:00.000Z");
  await service.pruneWhenDue();
  assert.equal(runs, 2);
});
