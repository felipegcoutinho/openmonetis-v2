import assert from "node:assert/strict";
import test from "node:test";
import { createMobilePairingService, type MobilePairingRepository } from "./mobile-pairing.service";

const secret = "test-mobile-pairing-secret-0123456789abcdef";

function createInMemoryHarness() {
  let currentTime = new Date("2026-12-09T12:00:00.000Z");
  let idCounter = 0;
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
    async insertIfBelowPendingLimit(data, now, max) {
      const active = [...records.values()].filter(
        (record) => record.userId === data.userId && !record.consumedAt && record.expiresAt > now,
      );
      if (active.length >= max) return null;
      idCounter += 1;
      const record = {
        id: `00000000-0000-4000-8000-${String(idCounter).padStart(12, "0")}`,
        ...data,
        sessionId: null,
        consumedAt: null,
        createdAt: now,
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
        (entry) =>
          entry.codeDigest === codeDigest && !entry.consumedAt && entry.expiresAt > consumedAt,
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
    async listActiveSessionsForUser(userId, now) {
      return [...records.values()]
        .filter((record) => record.userId === userId && record.sessionId)
        .flatMap((record) => {
          const entry = record.sessionId ? sessions.get(record.sessionId) : undefined;
          if (!entry || entry.expiresAt <= now) return [];
          return [
            {
              id: entry.id,
              deviceName: record.deviceName,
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
        const id = `10000000-0000-4000-8000-${String(idCounter).padStart(12, "0")}`;
        const expiresAt = new Date(currentTime.getTime() + 30 * 24 * 60 * 60 * 1_000);
        sessions.set(id, {
          id,
          userId,
          userAgent: options?.userAgent ?? null,
          createdAt: currentTime,
          expiresAt,
        });
        return { id, sessionToken: `raw-token-${id}.signed`, expiresAt };
      },
    },
    { secret, now: () => currentTime },
  );

  return {
    service,
    advanceMs: (ms: number) => {
      currentTime = new Date(currentTime.getTime() + ms);
    },
  };
}

test("mobile pairing creates single-use code, exchanges it for a bearer session and lists/revokes it", async () => {
  const { service } = createInMemoryHarness();
  const created = await service.create({ deviceName: "  Pixel   8  " }, "user-1");

  assert.equal(created.deviceName, "Pixel 8");
  assert.ok(created.code.startsWith("opmp_"));

  const pending = await service.getStatus(created.id, "user-1");
  assert.equal(pending.status, "pending");

  const exchanged = await service.exchange(
    { code: created.code },
    { userAgent: "OpenMonetisAndroid/0.1.0" },
  );
  assert.ok(exchanged.sessionToken.endsWith(".signed"));
  assert.deepEqual(exchanged.user, {
    name: "Felipe",
    email: "felipe@example.test",
    image: null,
  });
  assert.equal("userId" in exchanged, false);

  const consumed = await service.getStatus(created.id, "user-1");
  assert.equal(consumed.status, "consumed");

  await assert.rejects(
    () => service.exchange({ code: created.code }),
    (error: { code?: string; status?: number }) =>
      error.status === 401 && error.code === "invalid_mobile_pairing_code",
  );

  const sessions = await service.listSessions("user-1");
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].deviceName, "Pixel 8");

  await service.revokeSession(sessions[0].id, "user-1");
  assert.equal((await service.listSessions("user-1")).length, 0);
});

test("mobile pairing rejects expired codes and enforces the active pending limit", async () => {
  const { service, advanceMs } = createInMemoryHarness();
  const first = await service.create({ deviceName: "Celular 1" }, "user-1");
  advanceMs(5 * 60 * 1_000 + 1);

  assert.equal((await service.getStatus(first.id, "user-1")).status, "expired");
  await assert.rejects(
    () => service.exchange({ code: first.code }),
    (error: { code?: string; status?: number }) =>
      error.status === 401 && error.code === "invalid_mobile_pairing_code",
  );

  for (let i = 1; i <= 5; i += 1) {
    await service.create({ deviceName: `Celular ${i}` }, "user-1");
  }
  await assert.rejects(
    () => service.create({ deviceName: "Celular 6" }, "user-1"),
    (error: { code?: string; status?: number }) =>
      error.status === 409 && error.code === "mobile_pairing_limit_reached",
  );
});
