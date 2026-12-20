import { createHmac } from "node:crypto";
import { getRequiredProductionEnv, parseBooleanEnv } from "./env";

const publicMcpPath = "/api/v1/mcp";
const authorizationServerPath = "/api/auth";

export type McpOAuthConfiguration = {
  enabled: boolean;
  /** Public address of the MCP server, which is also the only audience of its access tokens. */
  resource: string;
  resourceMetadataUrl: string;
  issuer: string;
  loginPage: string;
  consentPage: string;
  errorPage: string;
};

export function readMcpOAuthConfiguration(): McpOAuthConfiguration {
  const webOrigin = new URL(getRequiredProductionEnv("WEB_URL", "http://localhost:7002")).origin;
  const authOrigin = new URL(getRequiredProductionEnv("BETTER_AUTH_URL", "http://localhost:7001"))
    .origin;
  return {
    enabled: parseBooleanEnv("MCP_ENABLED"),
    resource: `${webOrigin}${publicMcpPath}`,
    resourceMetadataUrl: `${webOrigin}/.well-known/oauth-protected-resource${publicMcpPath}`,
    issuer: `${authOrigin}${authorizationServerPath}`,
    loginPage: `${webOrigin}/oauth/login`,
    consentPage: `${webOrigin}/oauth/consent`,
    errorPage: `${webOrigin}/oauth/error`,
  };
}

/** The kind is part of the digest, so a leaked row of one kind never matches another. */
export function createMcpTokenDigest(secret: string) {
  if (secret.length < 32) {
    throw new Error("DEVICE_TOKEN_SECRET must contain at least 32 characters");
  }
  return (token: string, kind: string) =>
    createHmac("sha256", secret)
      .update(`mcp-oauth:${kind}:`, "utf8")
      .update(token, "utf8")
      .digest("hex");
}
