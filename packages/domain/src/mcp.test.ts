import assert from "node:assert/strict";
import test from "node:test";
import { apiTokenOperations } from "./api-tokens";
import { canUseMcpTool, type McpToolName, mcpToolOperations } from "./mcp";

const toolNames = Object.keys(mcpToolOperations) as McpToolName[];

test("every tool reads only operations already open to read-only tokens", () => {
  for (const name of toolNames) {
    for (const operation of mcpToolOperations[name]) {
      assert.match(operation, /^GET /, name);
      assert.ok(apiTokenOperations.read.includes(operation), `${name}: ${operation}`);
    }
    assert.equal(canUseMcpTool("read", name), true, name);
    assert.equal(canUseMcpTool("readWrite", name), true, name);
  }
});
