import assert from "node:assert/strict";
import test from "node:test";
import {
  formatMobilePairingLifetimeLabel,
  formatMobilePairingQrCodeValue,
  formatMobileSessionDate,
} from "./mobile-pairing.presentation";

test("mobile pairing presentation formats QR payload and labels", () => {
  const qr = formatMobilePairingQrCodeValue(
    "https://financas.exemplo.com",
    `opmp_${"A".repeat(43)}`,
  );
  assert.ok(
    qr.startsWith(
      "openmonetis://mobile/pair?v=1&server=https%3A%2F%2Ffinancas.exemplo.com&code=opmp_",
    ),
  );
  assert.ok(formatMobilePairingLifetimeLabel().includes("5 minutos"));
  assert.ok(formatMobileSessionDate("2026-12-09T12:00:00.000Z").includes("2026"));
});
