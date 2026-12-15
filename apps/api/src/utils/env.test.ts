import assert from "node:assert/strict";
import test from "node:test";
import { parsePositiveNumberEnv } from "./env";

function withEnv(name: string, value: string | undefined, fn: () => void) {
  const previous = process.env[name];
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
  try {
    fn();
  } finally {
    if (previous === undefined) delete process.env[name];
    else process.env[name] = previous;
  }
}

test("parsePositiveNumberEnv returns fallback when unset or blank", () => {
  withEnv("TEST_POSITIVE_NUMBER", undefined, () => {
    assert.equal(parsePositiveNumberEnv("TEST_POSITIVE_NUMBER", 1), 1);
  });
  withEnv("TEST_POSITIVE_NUMBER", "   ", () => {
    assert.equal(parsePositiveNumberEnv("TEST_POSITIVE_NUMBER", 2.5), 2.5);
  });
});

test("parsePositiveNumberEnv parses positive integers and decimals", () => {
  withEnv("TEST_POSITIVE_NUMBER", "5", () => {
    assert.equal(parsePositiveNumberEnv("TEST_POSITIVE_NUMBER", 1), 5);
  });
  withEnv("TEST_POSITIVE_NUMBER", " 1.5 ", () => {
    assert.equal(parsePositiveNumberEnv("TEST_POSITIVE_NUMBER", 1), 1.5);
  });
});

test("parsePositiveNumberEnv rejects zero, negative, and non-numeric values", () => {
  for (const invalid of ["0", "-2", "abc", "5x", "Infinity", "NaN"]) {
    withEnv("TEST_POSITIVE_NUMBER", invalid, () => {
      assert.throws(
        () => parsePositiveNumberEnv("TEST_POSITIVE_NUMBER", 1),
        /TEST_POSITIVE_NUMBER must be a positive number/,
      );
    });
  }
});
