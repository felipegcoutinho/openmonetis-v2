export const idempotencyKeyMinimumLength = 8;
export const idempotencyKeyMaximumLength = 128;
export const idempotencyKeyLifetimeHours = 72;
export const idempotencyHeaderName = "Idempotency-Key";

const hourInMilliseconds = 60 * 60 * 1_000;
const idempotencyKeyPattern = /^[A-Za-z0-9._:-]{8,128}$/;

export function normalizeIdempotencyKey(value: string | undefined | null) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function hasValidIdempotencyKeyFormat(value: string) {
  return idempotencyKeyPattern.test(value);
}

export function getIdempotencyKeyExpiration(createdAt = new Date()) {
  return new Date(createdAt.getTime() + idempotencyKeyLifetimeHours * hourInMilliseconds);
}
