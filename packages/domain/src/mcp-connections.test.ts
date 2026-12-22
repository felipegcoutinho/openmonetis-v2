import assert from "node:assert/strict";
import test from "node:test";
import {
  getMcpRedirectHost,
  hasMcpAccessTokenFormat,
  isAllowedMcpRedirectUri,
  isLoopbackMcpRedirectUri,
  isRegisteredMcpRedirectUri,
  mcpAccessTokenPrefix,
  mcpClientNameMaximumLength,
  normalizeMcpClientName,
} from "./mcp-connections";

test("only HTTPS and plain HTTP to the same machine are redirect targets", () => {
  for (const uri of [
    "https://claude.ai/api/mcp/auth_callback",
    "https://chatgpt.com/connector/oauth/abc?x=1",
    "http://localhost:3118/callback",
    "http://127.0.0.1/callback",
    "http://[::1]:8080/callback",
  ]) {
    assert.equal(isAllowedMcpRedirectUri(uri), true, uri);
  }
  for (const uri of [
    "",
    "callback",
    "http://example.com/callback",
    "http://localhost.example.com/callback",
    "http://localhost@example.com/callback",
    "http://127.1/callback",
    "http://2130706433/callback",
    "http://0.0.0.0/callback",
    "http://192.168.0.10/callback",
    "https://localhost/callback",
    "https://127.0.0.1/callback",
    "https://user:secret@example.com/callback",
    "https://example.com/callback#fragment",
    "https://example.com/callback#",
    "https://*.example.com/callback",
    "https://example.com\\@evil.example/callback",
    "https://example.com/call back",
    "https://example.com/\ncallback",
    "javascript:alert(1)",
    "data:text/html,x",
    "file:///etc/passwd",
    "com.example.app:/callback",
    "myapp://example.app/callback",
    `https://example.com/${"a".repeat(2_048)}`,
  ]) {
    assert.equal(isAllowedMcpRedirectUri(uri), false, uri);
  }
});

test("the requested redirect must repeat a registered one, including the port", () => {
  const registered = ["http://localhost:3118/callback", "https://claude.ai/callback"];
  assert.equal(isRegisteredMcpRedirectUri("http://localhost:3118/callback", registered), true);
  assert.equal(isRegisteredMcpRedirectUri("https://claude.ai/callback", registered), true);
  for (const uri of [
    "http://localhost:3119/callback",
    "http://127.0.0.1:3118/callback",
    "https://claude.ai/callback/",
    "https://claude.ai/callback?next=1",
    "https://CLAUDE.ai/callback",
  ]) {
    assert.equal(isRegisteredMcpRedirectUri(uri, registered), false, uri);
  }
  assert.equal(isRegisteredMcpRedirectUri("myapp://a/b", ["myapp://a/b"]), false);
});

test("the shown host exposes lookalike names and tells local programs apart", () => {
  assert.equal(getMcpRedirectHost("https://claude.ai/callback"), "claude.ai");
  // The third letter is a Cyrillic "а".
  assert.match(getMcpRedirectHost("https://cl\u0430ude.ai/callback"), /^xn--.+\.ai$/);
  assert.equal(getMcpRedirectHost("http://localhost:3118/callback"), "localhost:3118");
  assert.equal(getMcpRedirectHost("invalid"), "");
  assert.equal(isLoopbackMcpRedirectUri("http://localhost:3118/callback"), true);
  assert.equal(isLoopbackMcpRedirectUri("https://claude.ai/callback"), false);
});

test("a client name cannot hide or reorder text", () => {
  assert.equal(normalizeMcpClientName("  Claude \n\t Code "), "Claude Code");
  assert.equal(normalizeMcpClientName("Cla\u200bude\u202e\u0000"), "Claude");
  assert.equal(normalizeMcpClientName("Claude \u200b Code"), "Claude Code");
  assert.equal(normalizeMcpClientName("\u200b\u202e"), null);
  assert.equal(normalizeMcpClientName(undefined), null);
  assert.equal(normalizeMcpClientName("💰".repeat(200)), "💰".repeat(mcpClientNameMaximumLength));
});

test("an access token is recognized by its prefix and size", () => {
  assert.equal(hasMcpAccessTokenFormat(`${mcpAccessTokenPrefix}${"a".repeat(43)}`), true);
  for (const token of [`opma_${"a".repeat(43)}`, `opmr_${"a".repeat(43)}`, "opmo_short", ""]) {
    assert.equal(hasMcpAccessTokenFormat(token), false, token);
  }
});
