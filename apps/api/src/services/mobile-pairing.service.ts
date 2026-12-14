import { createHmac, randomBytes } from "node:crypto";
import {
  getMobilePairingCodeExpiration,
  hasMobilePairingCodeFormat,
  mobilePairingCodePrefix,
  mobilePairingMaximumPendingCount,
  normalizeMobilePairingDeviceName,
  resolveMobilePairingStatus,
} from "@openmonetis/domain/mobile-pairing";
import type {
  CreatedMobilePairingCodeOutput,
  CreateMobilePairingCodeInput,
  ExchangeMobilePairingCodeInput,
  ExchangeMobilePairingCodeOutput,
  MobilePairingStatusOutput,
  MobileSessionOutput,
} from "@openmonetis/validators/mobile-pairing";
import { conflict, notFound, unauthorized } from "../utils/errors";

type MobilePairingCodeRecord = {
  id: string;
  userId: string;
  deviceName: string;
  codeDigest: string;
  sessionId: string | null;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
};

type ConsumedMobilePairingCodeRecord = MobilePairingCodeRecord & {
  userName: string;
  userEmail: string;
  userImage: string | null;
};

type NewMobilePairingCodeData = {
  userId: string;
  deviceName: string;
  codeDigest: string;
  expiresAt: Date;
};

type MobileSessionRecord = {
  id: string;
  deviceName: string;
  userAgent: string | null;
  createdAt: Date;
  expiresAt: Date;
};

export type MobilePairingRepository = {
  insertIfBelowPendingLimit(
    data: NewMobilePairingCodeData,
    now: Date,
    maximumPendingCount: number,
  ): Promise<MobilePairingCodeRecord | null>;
  findByIdForUser(id: string, userId: string): Promise<MobilePairingCodeRecord | null>;
  consumeByDigest(
    codeDigest: string,
    consumedAt: Date,
  ): Promise<ConsumedMobilePairingCodeRecord | null>;
  attachSession(id: string, sessionId: string, deviceName: string): Promise<void>;
  listActiveSessionsForUser(userId: string, now: Date): Promise<MobileSessionRecord[]>;
  revokeSessionForUser(sessionId: string, userId: string): Promise<boolean>;
};

export type MobileSessionIssuer = {
  createMobileSession(
    userId: string,
    options?: { userAgent?: string | null; ipAddress?: string | null },
  ): Promise<{ id: string; sessionToken: string; expiresAt: Date }>;
};

export function createMobilePairingService(
  repository: MobilePairingRepository,
  sessionIssuer: MobileSessionIssuer,
  options: { secret: string; now?: () => Date } = { secret: "" },
) {
  if (options.secret.length < 32) {
    throw new Error("DEVICE_TOKEN_SECRET must contain at least 32 characters");
  }

  const now = options.now ?? (() => new Date());
  const digest = (code: string) =>
    createHmac("sha256", options.secret)
      .update("mobile-pairing:", "utf8")
      .update(code, "utf8")
      .digest("hex");

  return {
    async create(
      input: CreateMobilePairingCodeInput,
      userId: string,
    ): Promise<CreatedMobilePairingCodeOutput> {
      const createdAt = now();
      const code = `${mobilePairingCodePrefix}${randomBytes(32).toString("base64url")}`;
      const record = await repository.insertIfBelowPendingLimit(
        {
          userId,
          deviceName: normalizeMobilePairingDeviceName(input.deviceName),
          codeDigest: digest(code),
          expiresAt: getMobilePairingCodeExpiration(createdAt),
        },
        createdAt,
        mobilePairingMaximumPendingCount,
      );

      if (!record) {
        throw conflict(
          "Wait for an active pairing code to expire before creating another",
          "mobile_pairing_limit_reached",
        );
      }

      return {
        id: record.id,
        deviceName: record.deviceName,
        code,
        expiresAt: record.expiresAt.toISOString(),
        createdAt: record.createdAt.toISOString(),
      };
    },

    async getStatus(id: string, userId: string): Promise<MobilePairingStatusOutput> {
      const record = await repository.findByIdForUser(id, userId);
      if (!record) throw notFound("Mobile pairing code not found", "mobile_pairing_not_found");

      return {
        id: record.id,
        deviceName: record.deviceName,
        status: resolveMobilePairingStatus(record, now()),
        expiresAt: record.expiresAt.toISOString(),
        consumedAt: record.consumedAt?.toISOString() ?? null,
        createdAt: record.createdAt.toISOString(),
      };
    },

    async exchange(
      input: ExchangeMobilePairingCodeInput,
      metadata: { userAgent?: string | null; ipAddress?: string | null } = {},
    ): Promise<ExchangeMobilePairingCodeOutput> {
      if (!hasMobilePairingCodeFormat(input.code)) {
        throw unauthorized("Invalid or expired pairing code", "invalid_mobile_pairing_code");
      }

      const consumedAt = now();
      const consumed = await repository.consumeByDigest(digest(input.code), consumedAt);
      if (!consumed) {
        throw unauthorized("Invalid or expired pairing code", "invalid_mobile_pairing_code");
      }

      const deviceName = input.deviceName
        ? normalizeMobilePairingDeviceName(input.deviceName)
        : consumed.deviceName;
      const userAgent = metadata.userAgent?.trim() || `OpenMonetisAndroid (${deviceName})`;
      const createdSession = await sessionIssuer.createMobileSession(consumed.userId, {
        userAgent,
        ipAddress: metadata.ipAddress ?? null,
      });

      await repository.attachSession(consumed.id, createdSession.id, deviceName);

      return {
        sessionToken: createdSession.sessionToken,
        expiresAt: createdSession.expiresAt.toISOString(),
        user: {
          name: consumed.userName,
          email: consumed.userEmail,
          image: consumed.userImage,
        },
      };
    },

    async listSessions(userId: string): Promise<MobileSessionOutput[]> {
      const records = await repository.listActiveSessionsForUser(userId, now());
      return records.map((record) => ({
        id: record.id,
        deviceName: record.deviceName,
        userAgent: record.userAgent,
        createdAt: record.createdAt.toISOString(),
        expiresAt: record.expiresAt.toISOString(),
      }));
    },

    async revokeSession(sessionId: string, userId: string) {
      const revoked = await repository.revokeSessionForUser(sessionId, userId);
      if (!revoked) throw notFound("Mobile session not found", "mobile_session_not_found");
      return { id: sessionId };
    },
  };
}

export type MobilePairingService = ReturnType<typeof createMobilePairingService>;
