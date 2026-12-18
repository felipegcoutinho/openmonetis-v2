import assert from "node:assert/strict";
import test from "node:test";
import { apiTokenMaximumActiveCount } from "@openmonetis/domain/api-tokens";
import {
  type ApiTokenRecord,
  type ApiTokenRepository,
  createApiTokensService,
} from "./api-tokens.service";

const now = new Date("2026-12-18T12:00:00.000Z");
const secret = "a-development-secret-with-at-least-32-characters";
const userId = "00000000-0000-4000-8000-000000000001";
const strangerId = "00000000-0000-4000-8000-000000000009";

function createMemoryRepository() {
  const records: ApiTokenRecord[] = [];
  const isActive = (record: ApiTokenRecord, at: Date) => !record.revokedAt && record.expiresAt > at;
  const insert = (data: Parameters<ApiTokenRepository["insertIfBelowActiveLimit"]>[0]) => {
    const record = {
      id: `00000000-0000-4000-8000-${String(records.length + 100).padStart(12, "0")}`,
      ...data,
      lastUsedAt: null,
      revokedAt: null,
      createdAt: now,
    };
    records.push(record);
    return record;
  };
  const repository: ApiTokenRepository = {
    insertIfBelowActiveLimit: async (data, at, maximum) => {
      const active = records.filter(
        (record) => record.userId === data.userId && isActive(record, at),
      );
      return active.length >= maximum ? null : insert(data);
    },
    replaceForUser: async (id, data, at) => {
      const current = records.find((record) => record.id === id && record.userId === data.userId);
      if (!current || !isActive(current, at)) return null;
      current.revokedAt = at;
      return insert(data);
    },
    listActiveForUser: async (owner, at) =>
      records.filter((record) => record.userId === owner && isActive(record, at)),
    findActiveByDigest: async (digest, at) =>
      records.find((record) => record.tokenDigest === digest && isActive(record, at)) ?? null,
    touchLastUsed: async (id, usedAt) => {
      const record = records.find((candidate) => candidate.id === id);
      if (record) record.lastUsedAt = usedAt;
    },
    revokeForUser: async (id, owner, revokedAt) => {
      const record = records.find(
        (candidate) =>
          candidate.id === id && candidate.userId === owner && candidate.revokedAt === null,
      );
      if (record) record.revokedAt = revokedAt;
      return Boolean(record);
    },
  };
  return { records, repository };
}

function hasCode(code: string) {
  return (error: unknown) => error instanceof Error && "code" in error && error.code === code;
}

const input = { name: "  Agente   de IA ", permission: "read", lifetimeInDays: 90 } as const;

test("an API token is shown once and only its digest is stored", async () => {
  const { records, repository } = createMemoryRepository();
  const service = createApiTokensService(repository, { secret, now: () => now });

  const created = await service.create(input, userId);
  const listed = await service.list(userId);

  assert.match(created.token, /^opma_[A-Za-z0-9_-]{43}$/);
  assert.equal(created.name, "Agente de IA");
  assert.equal(created.expiresAt, "2027-03-18T12:00:00.000Z");
  assert.equal(JSON.stringify(records).includes(created.token), false);
  assert.equal(JSON.stringify(listed).includes(created.token), false);
});

test("an API token authenticates with its permission until it expires, and use does not renew it", async () => {
  const { repository } = createMemoryRepository();
  let current = now;
  const service = createApiTokensService(repository, { secret, now: () => current });
  const created = await service.create({ ...input, lifetimeInDays: 30 }, userId);

  current = new Date("2027-01-17T11:59:59.000Z");
  assert.deepEqual(await service.authenticate(created.token), { userId, permission: "read" });
  const [used] = await service.list(userId);
  assert.equal(used.lastUsedAt, current.toISOString());
  assert.equal(used.expiresAt, created.expiresAt);

  current = new Date("2027-01-17T12:00:00.000Z");
  assert.equal(await service.authenticate(created.token), null);
});

test("renewing an API token keeps its choices, restarts the lifetime and stops the previous one", async () => {
  const { repository } = createMemoryRepository();
  let current = now;
  const service = createApiTokensService(repository, { secret, now: () => current });
  const created = await service.create({ ...input, permission: "readWrite" }, userId);

  current = new Date("2027-01-18T12:00:00.000Z");
  const rotated = await service.rotate(created.id, userId);

  assert.equal(rotated.name, created.name);
  assert.equal(rotated.permission, "readWrite");
  assert.equal(rotated.expiresAt, "2027-04-18T12:00:00.000Z");
  assert.equal(await service.authenticate(created.token), null);
  assert.deepEqual(await service.authenticate(rotated.token), { userId, permission: "readWrite" });
});

test("an API token can only be renewed or revoked by its owner", async () => {
  const { repository } = createMemoryRepository();
  const service = createApiTokensService(repository, { secret, now: () => now });
  const created = await service.create(input, userId);

  await assert.rejects(service.rotate(created.id, strangerId), hasCode("api_token_not_found"));
  await assert.rejects(service.revoke(created.id, strangerId), hasCode("api_token_not_found"));
  assert.ok(await service.authenticate(created.token));

  await service.revoke(created.id, userId);
  assert.equal(await service.authenticate(created.token), null);
});

test("the active API token limit reports a conflict", async () => {
  const { repository } = createMemoryRepository();
  const service = createApiTokensService(repository, { secret, now: () => now });
  for (let index = 0; index < apiTokenMaximumActiveCount; index += 1) {
    await service.create(input, userId);
  }

  await assert.rejects(service.create(input, userId), hasCode("api_token_limit_reached"));
});
