import assert from "node:assert/strict";
import test from "node:test";
import {
  getIdempotencyKeyExpiration,
  hasValidIdempotencyKeyFormat,
  normalizeIdempotencyKey,
} from "./idempotency";

test("idempotency domain normalizes and validates key format", () => {
  assert.equal(normalizeIdempotencyKey(undefined), null);
  assert.equal(normalizeIdempotencyKey("   "), null);
  assert.equal(
    normalizeIdempotencyKey("  550e8400-e29b-41d4-a716-446655440000  "),
    "550e8400-e29b-41d4-a716-446655440000",
  );

  assert.equal(hasValidIdempotencyKeyFormat("550e8400-e29b-41d4-a716-446655440000"), true);
  assert.equal(hasValidIdempotencyKeyFormat("short"), false);
  assert.equal(hasValidIdempotencyKeyFormat("invalid key with spaces"), false);
  assert.equal(hasValidIdempotencyKeyFormat("a".repeat(129)), false);
});

test("idempotency domain sets 72-hour expiration", () => {
  const createdAt = new Date("2026-12-09T12:00:00.000Z");
  assert.equal(getIdempotencyKeyExpiration(createdAt).toISOString(), "2026-12-12T12:00:00.000Z");
});
