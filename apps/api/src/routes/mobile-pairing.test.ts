import assert from "node:assert/strict";
import test from "node:test";
import { OpenAPIHono } from "@hono/zod-openapi";
import { errorHandler } from "../middlewares/errors";
import {
  createIdempotencyService,
  type IdempotencyRepository,
} from "../services/idempotency.service";
import {
  createMobilePairingService,
  type MobilePairingRepository,
} from "../services/mobile-pairing.service";
import type { ApiVariables } from "../types/context";
import { createMobileAuthRoute, createMobilePairingRoute } from "./mobile-pairing";

function buildPairingApp() {
  let idCounter = 0;
  const now = new Date("2026-12-09T12:00:00.000Z");
  const records = new Map<
    string,
    {
      id: string;
      userId: string;
      deviceName: string;
      codeDigest: string;
      sessionId: string | null;
      expiresAt: Date;
      consumedAt: Date | null;
      createdAt: Date;
    }
  >();
  const sessions = new Map<
    string,
    { id: string; userId: string; userAgent: string | null; createdAt: Date; expiresAt: Date }
  >();

  const repository: MobilePairingRepository = {
    async insertIfBelowPendingLimit(data, at, max) {
      const pending = [...records.values()].filter(
        (r) => r.userId === data.userId && !r.consumedAt && r.expiresAt > at,
      );
      if (pending.length >= max) return null;
      idCounter += 1;
      const record = {
        id: `00000000-0000-4000-8000-${String(idCounter).padStart(12, "0")}`,
        ...data,
        sessionId: null,
        consumedAt: null,
        createdAt: at,
      };
      records.set(record.id, record);
      return record;
    },
    async findByIdForUser(id, userId) {
      const record = records.get(id);
      return record && record.userId === userId ? record : null;
    },
    async consumeByDigest(codeDigest, consumedAt) {
      const record = [...records.values()].find(
        (r) => r.codeDigest === codeDigest && !r.consumedAt && r.expiresAt > consumedAt,
      );
      if (!record) return null;
      record.consumedAt = consumedAt;
      return {
        ...record,
        userName: "Felipe",
        userEmail: "felipe@example.test",
        userImage: null,
      };
    },
    async attachSession(id, sessionId, deviceName) {
      const record = records.get(id);
      if (record) {
        record.sessionId = sessionId;
        record.deviceName = deviceName;
      }
    },
    async listActiveSessionsForUser(userId, at) {
      return [...records.values()]
        .filter((r) => r.userId === userId && r.sessionId)
        .flatMap((r) => {
          const entry = r.sessionId ? sessions.get(r.sessionId) : undefined;
          if (!entry || entry.expiresAt <= at) return [];
          return [
            {
              id: entry.id,
              deviceName: r.deviceName,
              userAgent: entry.userAgent,
              createdAt: entry.createdAt,
              expiresAt: entry.expiresAt,
            },
          ];
        });
    },
    async revokeSessionForUser(sessionId, userId) {
      const entry = sessions.get(sessionId);
      if (!entry || entry.userId !== userId) return false;
      sessions.delete(sessionId);
      return true;
    },
  };

  const service = createMobilePairingService(
    repository,
    {
      async createMobileSession(userId, options) {
        idCounter += 1;
        const id = `20000000-0000-4000-8000-${String(idCounter).padStart(12, "0")}`;
        const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1_000);
        sessions.set(id, {
          id,
          userId,
          userAgent: options?.userAgent ?? null,
          createdAt: now,
          expiresAt,
        });
        return { id, sessionToken: `session-${id}.signature`, expiresAt };
      },
    },
    { secret: "route-test-mobile-pairing-secret-0123456789", now: () => now },
  );

  const testApp = new OpenAPIHono<{ Variables: ApiVariables }>();
  testApp.use("/mobile-pairing/*", async (c, next) => {
    c.set("userId", "user-1");
    await next();
  });
  testApp.use("/mobile-pairing", async (c, next) => {
    c.set("userId", "user-1");
    await next();
  });
  testApp.route("/mobile-pairing", createMobilePairingRoute(service));
  testApp.route("/api/auth/mobile", createMobileAuthRoute(service));
  testApp.onError(errorHandler);
  return testApp;
}

test("mobile pairing routes handle create, status polling, single-use exchange and session revocation", async () => {
  const testApp = buildPairingApp();

  const createdResponse = await testApp.request("/mobile-pairing", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ deviceName: "Galaxy S25" }),
  });
  assert.equal(createdResponse.status, 201);
  const created = (await createdResponse.json()).data as {
    id: string;
    code: string;
    deviceName: string;
  };
  assert.equal(created.deviceName, "Galaxy S25");

  const statusBefore = await testApp.request(`/mobile-pairing/${created.id}`);
  assert.equal(statusBefore.status, 200);
  const statusBeforeBody = (await statusBefore.json()).data as Record<string, unknown>;
  assert.equal(statusBeforeBody.status, "pending");
  assert.equal("code" in statusBeforeBody, false);

  const exchangeResponse = await testApp.request("/api/auth/mobile/pair/exchange", {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": "OpenMonetisAndroid/0.1.0" },
    body: JSON.stringify({ code: created.code }),
  });
  assert.equal(exchangeResponse.status, 200);
  const exchangeData = (await exchangeResponse.json()).data as {
    sessionToken: string;
    user: { email: string };
  };
  assert.ok(exchangeData.sessionToken.endsWith(".signature"));
  assert.equal(exchangeData.user.email, "felipe@example.test");

  const replayResponse = await testApp.request("/api/auth/mobile/pair/exchange", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code: created.code }),
  });
  assert.equal(replayResponse.status, 401);

  const sessionsResponse = await testApp.request("/mobile-pairing/sessions");
  assert.equal(sessionsResponse.status, 200);
  const sessionsData = (await sessionsResponse.json()).data as Array<{ id: string }>;
  assert.equal(sessionsData.length, 1);

  const revokeResponse = await testApp.request(`/mobile-pairing/sessions/${sessionsData[0].id}`, {
    method: "DELETE",
  });
  assert.equal(revokeResponse.status, 200);

  const afterRevoke = await testApp.request("/mobile-pairing/sessions");
  assert.equal((await afterRevoke.json()).data.length, 0);
});

test("idempotency repository contract supports route replay headers cleanly", async () => {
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
    async findActive(userId, scope, key, now) {
      const entry = store.get(`${userId}:${scope}:${key}`);
      return entry && entry.expiresAt > now ? entry : null;
    },
    async saveOrFindActive(data, now) {
      const k = `${data.userId}:${data.scope}:${data.key}`;
      const existing = store.get(k);
      if (existing && existing.expiresAt > now) return { stored: false, record: existing };
      const record = { id: "idem-1", ...data, createdAt: now };
      store.set(k, record);
      return { stored: true, record };
    },
    async deleteExpired() {},
  };
  const idempotency = createIdempotencyService(repository);

  let count = 0;
  const first = await idempotency.execute({
    userId: "user-1",
    scope: "POST:/inbox/00000000-0000-4000-8000-000000000001/confirm",
    rawKey: "idem-key-0001",
    payload: { amount: 42 },
    statusCode: 201,
    run: async () => {
      count += 1;
      return { id: "tx-42" };
    },
  });
  const second = await idempotency.execute({
    userId: "user-1",
    scope: "POST:/inbox/00000000-0000-4000-8000-000000000001/confirm",
    rawKey: "idem-key-0001",
    payload: { amount: 42 },
    statusCode: 201,
    run: async () => {
      count += 1;
      return { id: "tx-99" };
    },
  });

  assert.equal(count, 1);
  assert.equal(first.replayed, false);
  assert.equal(second.replayed, true);
  assert.deepEqual(second.body, { id: "tx-42" });
});
