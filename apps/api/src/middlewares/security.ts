import { fail } from "@openmonetis/shared/api";
import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import type { ApiVariables } from "../types/context";
import { parseBooleanEnv, parsePositiveNumberEnv } from "../utils/env";

const MUTATION_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

type RateLimitEntry = {
  count: number;
  resetAt: number;
};

export type MutationRateLimitConfig = {
  enabled: boolean;
  multiplier: number;
};

export function resolveMutationRateLimitConfig(): MutationRateLimitConfig {
  return {
    enabled: parseBooleanEnv("API_RATE_LIMIT_ENABLED", true),
    multiplier: parsePositiveNumberEnv("API_RATE_LIMIT_MULTIPLIER", 1),
  };
}

export const securityHeaders = createMiddleware(async (context, next) => {
  await next();

  context.header("X-Content-Type-Options", "nosniff");
  context.header("X-Frame-Options", "DENY");
  context.header("Referrer-Policy", "strict-origin-when-cross-origin");
  context.header("X-Permitted-Cross-Domain-Policies", "none");
  context.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");

  if (process.env.NODE_ENV === "production") {
    context.header("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
});

export const privateCache = createMiddleware(async (context, next) => {
  await next();
  context.header("Cache-Control", "private, no-store");
});

export function createMutationRateLimit(options: {
  windowMs: number;
  max: number;
  key: (context: Context<{ Variables: ApiVariables }>) => string | null;
  /** Defaults to the methods that write. */
  methods?: ReadonlySet<string>;
  maxEntries?: number;
  enabled?: boolean;
  multiplier?: number;
  onLimit?: (context: Context<{ Variables: ApiVariables }>, retryAfter: number) => Response;
}) {
  if (options.enabled === false) {
    return createMiddleware<{ Variables: ApiVariables }>(async (_context, next) => {
      await next();
    });
  }

  const methods = options.methods ?? MUTATION_METHODS;
  const multiplier = options.multiplier ?? 1;
  const effectiveMax = Math.min(
    Number.MAX_SAFE_INTEGER,
    Math.max(1, Math.round(options.max * multiplier)),
  );
  const entries = new Map<string, RateLimitEntry>();

  return createMiddleware<{ Variables: ApiVariables }>(async (context, next) => {
    if (!methods.has(context.req.method)) {
      await next();
      return;
    }

    const now = Date.now();
    const key = options.key(context);
    if (key === null) {
      await next();
      return;
    }

    const entry = entries.get(key);

    if (!entry || entry.resetAt <= now) {
      if (entries.size >= (options.maxEntries ?? 10_000)) {
        for (const [candidateKey, candidate] of entries) {
          if (candidate.resetAt <= now) entries.delete(candidateKey);
        }

        if (entries.size >= (options.maxEntries ?? 10_000)) {
          const oldestKey = entries.keys().next().value;
          if (oldestKey) entries.delete(oldestKey);
        }
      }
      entries.set(key, { count: 1, resetAt: now + options.windowMs });
      await next();
      return;
    }

    if (entry.count >= effectiveMax) {
      const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      context.header("Retry-After", String(retryAfter));
      if (options.onLimit) return options.onLimit(context, retryAfter);
      return context.json(fail("Too many requests", "rate_limited"), 429);
    }

    entry.count += 1;
    await next();
  });
}
