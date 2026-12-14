import assert from "node:assert/strict";
import test from "node:test";
import {
  formatMobilePairingQrPayload,
  getMobilePairingCodeExpiration,
  hasMobilePairingCodeFormat,
  mobilePairingCodePrefix,
  normalizeMobilePairingDeviceName,
  resolveMobilePairingStatus,
} from "./mobile-pairing";

test("mobile pairing domain normalizes device names and validates code format", () => {
  assert.equal(normalizeMobilePairingDeviceName("  Pixel   8  Pro  "), "Pixel 8 Pro");
  assert.equal(hasMobilePairingCodeFormat(`${mobilePairingCodePrefix}${"A".repeat(43)}`), true);
  assert.equal(hasMobilePairingCodeFormat("opm_short"), false);
  assert.equal(hasMobilePairingCodeFormat(`${mobilePairingCodePrefix}${"!".repeat(43)}`), false);
});

test("mobile pairing domain resolves pending, consumed and expired states", () => {
  const createdAt = new Date("2026-12-09T12:00:00.000Z");
  const expiresAt = getMobilePairingCodeExpiration(createdAt);
  assert.equal(expiresAt.toISOString(), "2026-12-09T12:05:00.000Z");

  assert.equal(
    resolveMobilePairingStatus({ consumedAt: null, expiresAt }, new Date("2026-12-09T12:04:59Z")),
    "pending",
  );
  assert.equal(
    resolveMobilePairingStatus({ consumedAt: null, expiresAt }, new Date("2026-12-09T12:05:00Z")),
    "expired",
  );
  assert.equal(
    resolveMobilePairingStatus(
      { consumedAt: new Date("2026-12-09T12:01:00Z"), expiresAt },
      new Date("2026-12-09T12:10:00Z"),
    ),
    "consumed",
  );
});

test("mobile pairing QR payload encodes the version, server origin and secret code", () => {
  const payload = formatMobilePairingQrPayload({
    serverOrigin: "https://financas.exemplo.com",
    code: `${mobilePairingCodePrefix}${"a".repeat(43)}`,
  });
  const parsed = new URL(payload);
  assert.equal(parsed.protocol, "openmonetis:");
  assert.equal(parsed.hostname, "mobile");
  assert.equal(parsed.pathname, "/pair");
  assert.equal(parsed.searchParams.get("v"), "1");
  assert.equal(parsed.searchParams.get("server"), "https://financas.exemplo.com");
  assert.equal(parsed.searchParams.get("code"), `${mobilePairingCodePrefix}${"a".repeat(43)}`);
});
