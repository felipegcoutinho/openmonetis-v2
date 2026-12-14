import { db, mobilePairingCodes, session, user } from "@openmonetis/db";
import { and, count, desc, eq, gt, isNotNull, isNull, lte, sql } from "drizzle-orm";
import type { MobilePairingRepository } from "../services/mobile-pairing.service";

export const mobilePairingRepository: MobilePairingRepository = {
  async insertIfBelowPendingLimit(data, now, maximumPendingCount) {
    return db.transaction(async (transaction) => {
      await transaction.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`${data.userId}:mobile-pairing-limit`}, 0))`,
      );
      await transaction
        .delete(mobilePairingCodes)
        .where(
          and(
            eq(mobilePairingCodes.userId, data.userId),
            isNull(mobilePairingCodes.consumedAt),
            lte(mobilePairingCodes.expiresAt, now),
          ),
        );

      const [row] = await transaction
        .select({ value: count() })
        .from(mobilePairingCodes)
        .where(
          and(
            eq(mobilePairingCodes.userId, data.userId),
            isNull(mobilePairingCodes.consumedAt),
            gt(mobilePairingCodes.expiresAt, now),
          ),
        );

      if (Number(row.value) >= maximumPendingCount) return null;

      const [record] = await transaction.insert(mobilePairingCodes).values(data).returning();
      return record ?? null;
    });
  },

  async findByIdForUser(id, userId) {
    const [record] = await db
      .select()
      .from(mobilePairingCodes)
      .where(and(eq(mobilePairingCodes.id, id), eq(mobilePairingCodes.userId, userId)))
      .limit(1);
    return record ?? null;
  },

  async consumeByDigest(codeDigest, consumedAt) {
    return db.transaction(async (transaction) => {
      const [consumed] = await transaction
        .update(mobilePairingCodes)
        .set({ consumedAt })
        .where(
          and(
            eq(mobilePairingCodes.codeDigest, codeDigest),
            isNull(mobilePairingCodes.consumedAt),
            gt(mobilePairingCodes.expiresAt, consumedAt),
          ),
        )
        .returning();

      if (!consumed) return null;

      const [owner] = await transaction
        .select({
          name: user.name,
          email: user.email,
          image: user.image,
        })
        .from(user)
        .where(eq(user.id, consumed.userId))
        .limit(1);

      if (!owner) return null;

      return {
        ...consumed,
        userName: owner.name,
        userEmail: owner.email,
        userImage: owner.image,
      };
    });
  },

  async attachSession(id, sessionId, deviceName) {
    await db
      .update(mobilePairingCodes)
      .set({ sessionId, deviceName })
      .where(eq(mobilePairingCodes.id, id));
  },

  async listActiveSessionsForUser(userId, now) {
    return db
      .select({
        id: session.id,
        deviceName: mobilePairingCodes.deviceName,
        userAgent: session.userAgent,
        createdAt: session.createdAt,
        expiresAt: session.expiresAt,
      })
      .from(mobilePairingCodes)
      .innerJoin(session, eq(mobilePairingCodes.sessionId, session.id))
      .where(
        and(
          eq(mobilePairingCodes.userId, userId),
          isNotNull(mobilePairingCodes.sessionId),
          gt(session.expiresAt, now),
        ),
      )
      .orderBy(desc(session.createdAt));
  },

  async revokeSessionForUser(sessionId, userId) {
    return db.transaction(async (transaction) => {
      const [paired] = await transaction
        .select({ id: mobilePairingCodes.id })
        .from(mobilePairingCodes)
        .where(
          and(eq(mobilePairingCodes.sessionId, sessionId), eq(mobilePairingCodes.userId, userId)),
        )
        .limit(1);

      if (!paired) return false;

      const [deleted] = await transaction
        .delete(session)
        .where(and(eq(session.id, sessionId), eq(session.userId, userId)))
        .returning({ id: session.id });
      return Boolean(deleted);
    });
  },
};
