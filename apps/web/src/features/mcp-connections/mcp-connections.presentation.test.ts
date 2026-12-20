import assert from "node:assert/strict";
import test from "node:test";
import { ApiClientError } from "../../lib/api-client";
import {
  getMcpClientErrorMessage,
  getMcpClientLabel,
  getMcpClientOrigin,
  getMcpConnectionOrigins,
  getMcpConsentErrorMessage,
} from "./mcp-connections.presentation";

test("a client is named by itself and located by its address", () => {
  assert.equal(getMcpClientLabel({ clientName: "Claude" }), "Claude");
  assert.equal(getMcpClientLabel({ clientName: null }), "Aplicativo sem nome");
  assert.equal(
    getMcpClientOrigin({ isLocalClient: false, redirectHost: "claude.ai" }),
    "claude.ai",
  );
  assert.equal(
    getMcpClientOrigin({ isLocalClient: true, redirectHost: "localhost:3118" }),
    "Neste computador (localhost:3118)",
  );
  assert.equal(
    getMcpConnectionOrigins({
      redirectTargets: [
        { isLocalClient: false, redirectHost: "claude.ai" },
        { isLocalClient: false, redirectHost: "other.example" },
      ],
    }),
    "claude.ai, other.example",
  );
});

test("errors say what to do next", () => {
  const failure = (status: number) => new ApiClientError("failed", undefined, status);
  assert.match(getMcpClientErrorMessage(failure(401)), /sessão terminou/);
  assert.match(getMcpClientErrorMessage(failure(404)), /expirou/);
  assert.match(getMcpClientErrorMessage(failure(500)), /Tente novamente/);
  assert.match(getMcpConsentErrorMessage(failure(400)), /expirou/);
  assert.match(getMcpConsentErrorMessage(failure(429)), /Muitas tentativas/);
  assert.match(getMcpConsentErrorMessage(new TypeError("offline")), /Tente novamente/);
});
