import { createHash } from "node:crypto";
import {
  getIdempotencyKeyExpiration,
  hasValidIdempotencyKeyFormat,
  normalizeIdempotencyKey,
} from "@openmonetis/domain/idempotency";
import { badRequest, conflict } from "../utils/errors";

type IdempotencyKeyRecord = {
  id: string;
  userId: string;
  scope: string;
  key: string;
  requestHash: string;
  statusCode: number;
  responseBody: unknown;
  expiresAt: Date;
  createdAt: Date;
};

type NewIdempotencyKeyData = {
  userId: string;
  scope: string;
  key: string;
  requestHash: string;
  statusCode: number;
  responseBody: unknown;
  expiresAt: Date;
};

export type IdempotencyRepository = {
  findActive(
    userId: string,
    scope: string,
    key: string,
    now: Date,
  ): Promise<IdempotencyKeyRecord | null>;
  saveOrFindActive(
    data: NewIdempotencyKeyData,
    now: Date,
  ): Promise<{ stored: boolean; record: IdempotencyKeyRecord | null }>;
  deleteExpired(now: Date): Promise<void>;
};

function stableSerialize(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableSerialize(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entryValue]) => entryValue !== undefined)
    .sort(([left], [right]) => left.localeCompare(right));
  return `{${entries.map(([key, entryValue]) => `${JSON.stringify(key)}:${stableSerialize(entryValue)}`).join(",")}}`;
}

export function hashIdempotencyPayload(payload: unknown) {
  return createHash("sha256").update(stableSerialize(payload), "utf8").digest("hex");
}

export function createIdempotencyService(
  repository: IdempotencyRepository,
  options: { now?: () => Date } = {},
) {
  const now = options.now ?? (() => new Date());
  const inFlight = new Map<string, Promise<unknown>>();

  return {
    async execute<T>(params: {
      userId: string;
      scope: string;
      rawKey: string | undefined | null;
      payload: unknown;
      statusCode: number;
      run: () => Promise<T>;
    }): Promise<{ statusCode: number; body: T; replayed: boolean }> {
      const key = normalizeIdempotencyKey(params.rawKey);
      if (!key) {
        const body = await params.run();
        return { statusCode: params.statusCode, body, replayed: false };
      }

      if (!hasValidIdempotencyKeyFormat(key)) {
        throw badRequest("Invalid Idempotency-Key header", "invalid_idempotency_key");
      }

      const requestHash = hashIdempotencyPayload(params.payload);
      const flightKey = `${params.userId}:${params.scope}:${key}`;

      const pending = inFlight.get(flightKey);
      if (pending) {
        await pending.catch(() => undefined);
      }

      const startedAt = now();
      const existing = await repository.findActive(params.userId, params.scope, key, startedAt);
      if (existing) {
        if (existing.requestHash !== requestHash) {
          throw conflict(
            "Idempotency-Key was already used with a different request payload",
            "idempotency_key_conflict",
          );
        }
        return {
          statusCode: existing.statusCode,
          body: existing.responseBody as T,
          replayed: true,
        };
      }

      const execution = (async () => {
        const body = await params.run();
        const completedAt = now();
        const saved = await repository.saveOrFindActive(
          {
            userId: params.userId,
            scope: params.scope,
            key,
            requestHash,
            statusCode: params.statusCode,
            responseBody: body,
            expiresAt: getIdempotencyKeyExpiration(completedAt),
          },
          completedAt,
        );

        if (!saved.stored && saved.record) {
          if (saved.record.requestHash !== requestHash) {
            throw conflict(
              "Idempotency-Key was already used with a different request payload",
              "idempotency_key_conflict",
            );
          }
          return {
            statusCode: saved.record.statusCode,
            body: saved.record.responseBody as T,
            replayed: true,
          };
        }

        // Opportunistic cleanup never blocks or fails the confirmed write.
        void repository.deleteExpired(completedAt).catch(() => undefined);
        return { statusCode: params.statusCode, body, replayed: false };
      })();

      inFlight.set(flightKey, execution);
      try {
        return await execution;
      } finally {
        if (inFlight.get(flightKey) === execution) {
          inFlight.delete(flightKey);
        }
      }
    },
  };
}

export type IdempotencyService = ReturnType<typeof createIdempotencyService>;
