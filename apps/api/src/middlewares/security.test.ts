import assert from "node:assert/strict";
import test from "node:test";
import { Hono } from "hono";
import { createMutationRateLimit, resolveMutationRateLimitConfig } from "./security";

test("rate limiting supports compatibility responses and Retry-After", async () => {
  const app = new Hono();
  app.use(
    "*",
    createMutationRateLimit({
      windowMs: 60_000,
      max: 1,
      key: (context) => context.req.header("x-test-key") ?? "anonymous",
      onLimit: (context) => context.json({ error: "Muitas solicitações" }, 429),
    }),
  );
  app.post("/", (context) => context.json({ accepted: true }));

  const first = await app.request("/", { method: "POST", headers: { "x-test-key": "device" } });
  const limited = await app.request("/", {
    method: "POST",
    headers: { "x-test-key": "device" },
  });

  assert.equal(first.status, 200);
  assert.equal(limited.status, 429);
  assert.deepEqual(await limited.json(), { error: "Muitas solicitações" });
  assert.match(limited.headers.get("Retry-After") ?? "", /^\d+$/);
});

test("rate limiting evicts entries when its memory cap is reached", async () => {
  const app = new Hono();
  app.use(
    "*",
    createMutationRateLimit({
      windowMs: 60_000,
      max: 1,
      maxEntries: 2,
      key: (context) => context.req.header("x-test-key") ?? "anonymous",
    }),
  );
  app.post("/", (context) => context.json({ accepted: true }));

  for (const key of ["first", "second", "third"]) {
    assert.equal(
      (await app.request("/", { method: "POST", headers: { "x-test-key": key } })).status,
      200,
    );
  }

  assert.equal(
    (await app.request("/", { method: "POST", headers: { "x-test-key": "first" } })).status,
    200,
  );
});

test("rate limiting isolates authenticated identities", async () => {
  const app = new Hono();
  app.use(
    "*",
    createMutationRateLimit({
      windowMs: 60_000,
      max: 1,
      key: (context) => context.req.header("x-user-id") ?? null,
    }),
  );
  app.post("/", (context) => context.json({ accepted: true }));

  assert.equal(
    (await app.request("/", { method: "POST", headers: { "x-user-id": "user-a" } })).status,
    200,
  );
  assert.equal(
    (await app.request("/", { method: "POST", headers: { "x-user-id": "user-a" } })).status,
    429,
  );
  assert.equal(
    (await app.request("/", { method: "POST", headers: { "x-user-id": "user-b" } })).status,
    200,
  );
});

test("rate limiting skips requests without a trusted identity", async () => {
  const app = new Hono();
  app.use(
    "*",
    createMutationRateLimit({
      windowMs: 60_000,
      max: 1,
      key: () => null,
    }),
  );
  app.post("/", (context) => context.json({ accepted: true }));

  assert.equal((await app.request("/", { method: "POST" })).status, 200);
  assert.equal((await app.request("/", { method: "POST" })).status, 200);
});

test("rate limiting bypasses requests when disabled", async () => {
  const app = new Hono();
  app.use(
    "*",
    createMutationRateLimit({
      windowMs: 60_000,
      max: 1,
      enabled: false,
      key: () => "user-a",
    }),
  );
  app.post("/", (context) => context.json({ accepted: true }));

  for (let i = 0; i < 5; i += 1) {
    assert.equal((await app.request("/", { method: "POST" })).status, 200);
  }
});

test("rate limiting scales max with multiplier and never drops below 1", async () => {
  const scaled = new Hono();
  scaled.use(
    "*",
    createMutationRateLimit({
      windowMs: 60_000,
      max: 2,
      multiplier: 3,
      key: () => "user-a",
    }),
  );
  scaled.post("/", (context) => context.json({ accepted: true }));

  for (let i = 0; i < 6; i += 1) {
    assert.equal((await scaled.request("/", { method: "POST" })).status, 200);
  }
  assert.equal((await scaled.request("/", { method: "POST" })).status, 429);

  const clamped = new Hono();
  clamped.use(
    "*",
    createMutationRateLimit({
      windowMs: 60_000,
      max: 1,
      multiplier: 0.1,
      key: () => "user-a",
    }),
  );
  clamped.post("/", (context) => context.json({ accepted: true }));

  assert.equal((await clamped.request("/", { method: "POST" })).status, 200);
  assert.equal((await clamped.request("/", { method: "POST" })).status, 429);
});

test("resolveMutationRateLimitConfig reads env defaults and overrides", () => {
  const previousEnabled = process.env.API_RATE_LIMIT_ENABLED;
  const previousMultiplier = process.env.API_RATE_LIMIT_MULTIPLIER;

  try {
    delete process.env.API_RATE_LIMIT_ENABLED;
    delete process.env.API_RATE_LIMIT_MULTIPLIER;
    assert.deepEqual(resolveMutationRateLimitConfig(), { enabled: true, multiplier: 1 });

    process.env.API_RATE_LIMIT_ENABLED = "false";
    process.env.API_RATE_LIMIT_MULTIPLIER = "5";
    assert.deepEqual(resolveMutationRateLimitConfig(), { enabled: false, multiplier: 5 });

    process.env.API_RATE_LIMIT_ENABLED = "maybe";
    assert.throws(
      () => resolveMutationRateLimitConfig(),
      /API_RATE_LIMIT_ENABLED must be true or false/,
    );

    process.env.API_RATE_LIMIT_ENABLED = "true";
    process.env.API_RATE_LIMIT_MULTIPLIER = "0";
    assert.throws(
      () => resolveMutationRateLimitConfig(),
      /API_RATE_LIMIT_MULTIPLIER must be a positive number/,
    );
  } finally {
    if (previousEnabled === undefined) delete process.env.API_RATE_LIMIT_ENABLED;
    else process.env.API_RATE_LIMIT_ENABLED = previousEnabled;
    if (previousMultiplier === undefined) delete process.env.API_RATE_LIMIT_MULTIPLIER;
    else process.env.API_RATE_LIMIT_MULTIPLIER = previousMultiplier;
  }
});
