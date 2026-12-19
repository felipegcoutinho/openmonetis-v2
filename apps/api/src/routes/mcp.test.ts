import assert from "node:assert/strict";
import test from "node:test";
import { badRequest } from "../utils/errors";
import { runMcpTool } from "./mcp";

test("a tool result carries the same data as text and as structured content", async () => {
  const result = await runMcpTool(async () => ({ period: "2026-12" }));
  assert.deepEqual(result.structuredContent, { period: "2026-12" });
  assert.deepEqual(result.content, [{ type: "text", text: '{"period":"2026-12"}' }]);
});

test("the model sees client errors, but never internal ones", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const rejected = await runMcpTool(async () => {
    throw badRequest("Period range must not exceed 24 months", "validation_error");
  });
  assert.equal(rejected.isError, true);
  assert.deepEqual(rejected.content, [
    { type: "text", text: "Period range must not exceed 24 months" },
  ]);
  assert.equal(log.mock.callCount(), 0);

  const failed = await runMcpTool(async () => {
    throw new Error('relation "transactions" does not exist at /srv/app');
  });
  assert.equal(failed.isError, true);
  assert.deepEqual(failed.content, [{ type: "text", text: "Internal server error" }]);
  assert.equal(log.mock.callCount(), 1);
});
