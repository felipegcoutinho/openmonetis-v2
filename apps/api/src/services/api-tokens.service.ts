import { createHmac, randomBytes } from "node:crypto";
import {
  type ApiTokenLifetimeInDays,
  type ApiTokenPermission,
  apiTokenMaximumActiveCount,
  apiTokenPrefix,
  getApiTokenExpiration,
  hasApiTokenFormat,
  isApiTokenExpiringSoon,
  normalizeApiTokenName,
} from "@openmonetis/domain/api-tokens";
import type {
  ApiTokenOutput,
  CreateApiTokenInput,
  CreatedApiTokenOutput,
} from "@openmonetis/validators/api-tokens";
import { conflict, notFound } from "../utils/errors";

type NewApiTokenData = {
  userId: string;
  name: string;
  permission: ApiTokenPermission;
  lifetimeInDays: ApiTokenLifetimeInDays;
  tokenDigest: string;
  tokenPrefix: string;
  expiresAt: Date;
};

export type ApiTokenRecord = NewApiTokenData & {
  id: string;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
};

export type ApiTokenRepository = {
  insertIfBelowActiveLimit(
    data: NewApiTokenData,
    now: Date,
    maximumActiveCount: number,
  ): Promise<ApiTokenRecord | null>;
  /** Revokes an active owned token and inserts its replacement atomically. */
  replaceForUser(id: string, data: NewApiTokenData, now: Date): Promise<ApiTokenRecord | null>;
  listActiveForUser(userId: string, now: Date): Promise<ApiTokenRecord[]>;
  findActiveByDigest(tokenDigest: string, now: Date): Promise<ApiTokenRecord | null>;
  touchLastUsed(id: string, usedAt: Date): Promise<void>;
  revokeForUser(id: string, userId: string, revokedAt: Date): Promise<boolean>;
};

export type ApiTokenPrincipal = {
  userId: string;
  permission: ApiTokenPermission;
};

function toOutput(record: ApiTokenRecord, now: Date): ApiTokenOutput {
  return {
    id: record.id,
    name: record.name,
    permission: record.permission,
    lifetimeInDays: record.lifetimeInDays,
    tokenPrefix: record.tokenPrefix,
    lastUsedAt: record.lastUsedAt?.toISOString() ?? null,
    expiresAt: record.expiresAt.toISOString(),
    expiresSoon: isApiTokenExpiringSoon(record.expiresAt, now),
    createdAt: record.createdAt.toISOString(),
  };
}

export function createApiTokensService(
  repository: ApiTokenRepository,
  options: { secret: string; now?: () => Date },
) {
  if (options.secret.length < 32) {
    throw new Error("DEVICE_TOKEN_SECRET must contain at least 32 characters");
  }

  const now = options.now ?? (() => new Date());
  const digest = (token: string) =>
    createHmac("sha256", options.secret)
      .update("api-token:", "utf8")
      .update(token, "utf8")
      .digest("hex");

  function issueToken(userId: string, input: CreateApiTokenInput, createdAt: Date) {
    const token = `${apiTokenPrefix}${randomBytes(32).toString("base64url")}`;
    const data: NewApiTokenData = {
      userId,
      name: normalizeApiTokenName(input.name),
      permission: input.permission,
      lifetimeInDays: input.lifetimeInDays,
      tokenDigest: digest(token),
      tokenPrefix: token.slice(0, 12),
      expiresAt: getApiTokenExpiration(createdAt, input.lifetimeInDays),
    };
    return { token, data };
  }

  return {
    async create(input: CreateApiTokenInput, userId: string): Promise<CreatedApiTokenOutput> {
      const createdAt = now();
      const { token, data } = issueToken(userId, input, createdAt);
      const record = await repository.insertIfBelowActiveLimit(
        data,
        createdAt,
        apiTokenMaximumActiveCount,
      );
      if (!record) {
        throw conflict(
          "Revoke an existing API token before creating another",
          "api_token_limit_reached",
        );
      }
      return { ...toOutput(record, createdAt), token };
    },

    async rotate(id: string, userId: string): Promise<CreatedApiTokenOutput> {
      const createdAt = now();
      const activeTokens = await repository.listActiveForUser(userId, createdAt);
      const current = activeTokens.find((record) => record.id === id);
      if (!current) throw notFound("API token not found", "api_token_not_found");

      const { token, data } = issueToken(userId, current, createdAt);
      const record = await repository.replaceForUser(id, data, createdAt);
      if (!record) throw notFound("API token not found", "api_token_not_found");
      return { ...toOutput(record, createdAt), token };
    },

    async list(userId: string): Promise<ApiTokenOutput[]> {
      const listedAt = now();
      const records = await repository.listActiveForUser(userId, listedAt);
      return records.map((record) => toOutput(record, listedAt));
    },

    async revoke(id: string, userId: string) {
      const revoked = await repository.revokeForUser(id, userId, now());
      if (!revoked) throw notFound("API token not found", "api_token_not_found");
      return { id };
    },

    async authenticate(rawToken: string): Promise<ApiTokenPrincipal | null> {
      if (!hasApiTokenFormat(rawToken)) return null;

      const usedAt = now();
      const record = await repository.findActiveByDigest(digest(rawToken), usedAt);
      if (!record) return null;

      await repository.touchLastUsed(record.id, usedAt);
      return { userId: record.userId, permission: record.permission };
    },
  };
}

export type ApiTokensService = ReturnType<typeof createApiTokensService>;
