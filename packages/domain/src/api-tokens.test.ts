import assert from "node:assert/strict";
import test from "node:test";
import {
  apiTokenOperations,
  apiTokenPrefix,
  canApiTokenPerform,
  getApiTokenExpiration,
  hasApiTokenFormat,
  isApiTokenExpiringSoon,
} from "./api-tokens";

const now = new Date("2026-12-18T12:00:00.000Z");
const day = 24 * 60 * 60 * 1_000;
const id = "00000000-0000-4000-8000-000000000001";

test("an API token lasts exactly the chosen number of days", () => {
  assert.equal(getApiTokenExpiration(now, 30).toISOString(), "2027-01-17T12:00:00.000Z");
  assert.equal(getApiTokenExpiration(now, 365).toISOString(), "2027-12-18T12:00:00.000Z");
});

test("an API token is expiring soon within 7 days of its expiration, inclusive", () => {
  assert.equal(isApiTokenExpiringSoon(new Date(now.getTime() + 7 * day), now), true);
  assert.equal(isApiTokenExpiringSoon(new Date(now.getTime() + 7 * day + 1), now), false);
});

test("an API token format does not accept the other credentials", () => {
  const body = "A".repeat(43);

  assert.equal(hasApiTokenFormat(`${apiTokenPrefix}${body}`), true);
  assert.equal(hasApiTokenFormat(`${apiTokenPrefix}${body}A`), false);
  assert.equal(hasApiTokenFormat(`opm_${body}`), false);
  assert.equal(hasApiTokenFormat(`opmp_${body}`), false);
});

test("a read token reads and simulates, and cannot change anything", () => {
  assert.equal(canApiTokenPerform("read", "GET", "/transactions"), true);
  assert.equal(canApiTokenPerform("read", "GET", `/transactions/${id}`), true);
  assert.equal(canApiTokenPerform("read", "POST", "/reports/installments/quote"), true);
  assert.equal(canApiTokenPerform("read", "POST", "/transactions"), false);
  assert.equal(canApiTokenPerform("read", "PATCH", `/transactions/${id}`), false);
});

test("a write token creates and edits, and cannot delete, end or undo", () => {
  assert.equal(canApiTokenPerform("readWrite", "GET", "/transactions"), true);
  assert.equal(canApiTokenPerform("readWrite", "POST", "/transactions"), true);
  assert.equal(canApiTokenPerform("readWrite", "PATCH", `/transactions/${id}`), true);
  for (const [method, path] of [
    ["DELETE", `/transactions/${id}`],
    ["POST", "/transactions/bulk/delete"],
    ["POST", `/transactions/recurring-rules/${id}/actions`],
    ["PATCH", `/transactions/recurring-rules/${id}/status`],
    ["POST", `/recurring-expenses/${id}/occurrences/2026-12-18/stop`],
    ["POST", `/recurring-expenses/${id}/occurrences/2026-12-18/pause`],
    ["PUT", `/budgets/recurring-rules/${id}`],
    ["POST", `/budgets/recurring-rules/${id}/stop`],
    ["POST", `/debts/${id}/undo`],
    ["POST", `/invoices/${id}/2026-12/reopen`],
  ]) {
    assert.equal(canApiTokenPerform("readWrite", method, path), false, `${method} ${path}`);
  }
});

test("a path outside the list is closed, including variations of an open one", () => {
  for (const path of [
    "/settings/security",
    "/api-tokens",
    "/device-tokens",
    "/mobile-pairing",
    "/person-connections",
    `/person-reports/${id}`,
    "/transactions/",
    "/api/v1/transactions",
    "/a-route-created-later",
  ]) {
    assert.equal(canApiTokenPerform("readWrite", "GET", path), false, path);
  }
});

test("no operation open to API tokens uses the DELETE method", () => {
  assert.deepEqual(
    apiTokenOperations.readWrite.filter((operation) => operation.startsWith("DELETE ")),
    [],
  );
});
