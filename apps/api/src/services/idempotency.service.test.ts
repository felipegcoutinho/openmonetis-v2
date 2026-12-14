import assert from "node:assert/strict";
import test from "node:test";
import { createIdempotencyService, type IdempotencyRepository } from "./idempotency.service";

function createInMemoryIdempotencyService() {
  const now = new Date("2026-12-09T12:00:00.000Z");
  const store = new Map<
    string,
    {
      id: string;
      userId: string;
      scope: string;
      key: string;
      requestHash: string;
      statusCode: number;
      responseBody: unknown;
      expiresAt: Date;
      createdAt: Date;
    }
  >();

  const repository: IdempotencyRepository = {
    async findActive(userId, scope, key, at) {
      const entry = store.get(`${userId}:${scope}:${key}`);
      return entry && entry.expiresAt > at ? entry : null;
    },
    async saveOrFindActive(data, at) {
      const composite = `${data.userId}:${data.scope}:${data.key}`;
      const existing = store.get(composite);
      if (existing && existing.expiresAt > at) {
        return { stored: false, record: existing };
      }
      const record = { id: `id-${store.size + 1}`, ...data, createdAt: at };
      store.set(composite, record);
      return { stored: true, record };
    },
    async deleteExpired() {},
  };

  return createIdempotencyService(repository, { now: () => now });
}

test("idempotency service replays identical payloads regardless of key order and rejects mismatches", async () => {
  const service = createInMemoryIdempotencyService();
  let runs = 0;

  const first = await service.execute({
    userId: "user-1",
    scope: "POST:/transactions",
    rawKey: "550e8400-e29b-41d4-a716-446655440000",
    payload: { amount: 25.5, name: "Café" },
    statusCode: 201,
    run: async () => {
      runs += 1;
      return { id: "tx-1", amount: 25.5 };
    },
  });

  assert.equal(first.replayed, false);
  assert.equal(runs, 1);

  const replay = await service.execute({
    userId: "user-1",
    scope: "POST:/transactions",
    rawKey: "550e8400-e29b-41d4-a716-446655440000",
    payload: { name: "Café", amount: 25.5 },
    statusCode: 201,
    run: async () => {
      runs += 1;
      return { id: "tx-2", amount: 25.5 };
    },
  });

  assert.equal(replay.replayed, true);
  assert.deepEqual(replay.body, first.body);
  assert.equal(runs, 1);

  await assert.rejects(
    () =>
      service.execute({
        userId: "user-1",
        scope: "POST:/transactions",
        rawKey: "550e8400-e29b-41d4-a716-446655440000",
        payload: { name: "Almoço", amount: 50 },
        statusCode: 201,
        run: async () => ({ id: "tx-3" }),
      }),
    (error: { code?: string; status?: number }) =>
      error.status === 409 && error.code === "idempotency_key_conflict",
  );
});

test("idempotency service validates key format and bypasses when key is omitted", async () => {
  const service = createInMemoryIdempotencyService();
  let runs = 0;

  await service.execute({
    userId: "user-1",
    scope: "POST:/transactions",
    rawKey: undefined,
    payload: { amount: 10 },
    statusCode: 201,
    run: async () => {
      runs += 1;
      return { id: "tx-a" };
    },
  });
  await service.execute({
    userId: "user-1",
    scope: "POST:/transactions",
    rawKey: null,
    payload: { amount: 10 },
    statusCode: 201,
    run: async () => {
      runs += 1;
      return { id: "tx-b" };
    },
  });
  assert.equal(runs, 2);

  await assert.rejects(
    () =>
      service.execute({
        userId: "user-1",
        scope: "POST:/transactions",
        rawKey: "bad key",
        payload: { amount: 10 },
        statusCode: 201,
        run: async () => ({ id: "tx-c" }),
      }),
    (error: { code?: string; status?: number }) =>
      error.status === 400 && error.code === "invalid_idempotency_key",
  );
});
