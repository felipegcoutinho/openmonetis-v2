export const mobilePairingDeviceNameMaximumLength = 80;
export const mobilePairingCodeLifetimeMinutes = 5;
export const mobilePairingMaximumPendingCount = 5;
export const mobilePairingCodePrefix = "opmp_";
export const mobilePairingStatuses = ["pending", "consumed", "expired"] as const;

export type MobilePairingStatus = (typeof mobilePairingStatuses)[number];

const minuteInMilliseconds = 60 * 1_000;

export function normalizeMobilePairingDeviceName(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

export function getMobilePairingCodeExpiration(createdAt = new Date()) {
  return new Date(createdAt.getTime() + mobilePairingCodeLifetimeMinutes * minuteInMilliseconds);
}

export function hasMobilePairingCodeFormat(value: string) {
  return new RegExp(`^${mobilePairingCodePrefix}[A-Za-z0-9_-]{43}$`).test(value);
}

export function resolveMobilePairingStatus(
  record: { consumedAt: Date | null; expiresAt: Date },
  now = new Date(),
): MobilePairingStatus {
  if (record.consumedAt) return "consumed";
  if (record.expiresAt.getTime() <= now.getTime()) return "expired";
  return "pending";
}

export function formatMobilePairingQrPayload(input: { serverOrigin: string; code: string }) {
  const params = new URLSearchParams({
    v: "1",
    server: input.serverOrigin,
    code: input.code,
  });
  return `openmonetis://mobile/pair?${params.toString()}`;
}
