import assert from "node:assert/strict";
import test from "node:test";
import { formatApiTokenDate, formatApiTokenLastUsed } from "./api-tokens.presentation";

test("API token dates stay short enough for one line on a phone", () => {
  assert.equal(formatApiTokenDate("2027-12-18T12:00:00.000Z"), "18 dez 2027");
  assert.equal(formatApiTokenLastUsed("2027-03-05T12:00:00.000Z"), "Usado em 05 mar 2027");
  assert.equal(formatApiTokenLastUsed(null), "Ainda não usado");
});
