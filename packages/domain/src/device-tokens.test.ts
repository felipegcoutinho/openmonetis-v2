import assert from "node:assert/strict";
import test from "node:test";
import {
  deviceTokenPrefix,
  getDeviceTokenActivityStart,
  getDeviceTokenExpiration,
  hasDeviceTokenFormat,
  isDeviceTokenExpiringSoon,
  normalizeDeviceTokenName,
} from "./device-tokens";

const now = new Date("2026-11-28T12:00:00.000Z");
const day = 24 * 60 * 60 * 1_000;

test("a device token name is trimmed and has its spaces collapsed", () => {
  assert.equal(normalizeDeviceTokenName("  Celular   da   Ana \n"), "Celular da Ana");
});

test("a device token expires 365 days after its creation", () => {
  assert.equal(getDeviceTokenExpiration(now).toISOString(), "2027-11-28T12:00:00.000Z");
});

test("a device token is expiring soon within 30 days of its expiration, inclusive", () => {
  assert.equal(isDeviceTokenExpiringSoon(new Date(now.getTime() + 30 * day), now), true);
  assert.equal(isDeviceTokenExpiringSoon(new Date(now.getTime() + 30 * day + 1), now), false);
  assert.equal(isDeviceTokenExpiringSoon(new Date(now.getTime() - day), now), true);
});

test("device token activity is counted over the last seven days", () => {
  assert.equal(getDeviceTokenActivityStart(now).toISOString(), "2026-11-21T12:00:00.000Z");
});

test("a device token has the prefix and exactly 43 URL-safe characters", () => {
  const body = `${"A".repeat(40)}z-_`;

  assert.equal(hasDeviceTokenFormat(`${deviceTokenPrefix}${body}`), true);
  assert.equal(hasDeviceTokenFormat(`${deviceTokenPrefix}${body}x`), false);
  assert.equal(hasDeviceTokenFormat(`${deviceTokenPrefix}${body.slice(1)}`), false);
  assert.equal(hasDeviceTokenFormat(`opx_${body}`), false);
  assert.equal(hasDeviceTokenFormat(`${deviceTokenPrefix}${"A".repeat(42)}=`), false);
  assert.equal(hasDeviceTokenFormat(` ${deviceTokenPrefix}${body}`), false);
});
