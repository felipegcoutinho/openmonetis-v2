import { mcpConnectionScopes, mcpReadScope } from "@openmonetis/domain/mcp-connections";
import { Hono } from "hono";
import type { McpOAuthConfiguration } from "../utils/mcp-oauth";

/**
 * Discovery documents of RFC 9728 and RFC 8414. They are written here, instead of reusing the ones
 * of the OAuth plugin, because those also announce endpoints and methods that stay closed.
 */
export function createMcpOAuthMetadataRoute(configuration: McpOAuthConfiguration) {
  const { issuer, resource } = configuration;
  const protectedResource = {
    resource,
    resource_name: "OpenMonetis",
    authorization_servers: [issuer],
    scopes_supported: [mcpReadScope],
    bearer_methods_supported: ["header"],
  };
  const authorizationServer = {
    issuer,
    authorization_endpoint: `${issuer}/oauth2/authorize`,
    token_endpoint: `${issuer}/oauth2/token`,
    registration_endpoint: `${issuer}/oauth2/register`,
    revocation_endpoint: `${issuer}/oauth2/revoke`,
    scopes_supported: [...mcpConnectionScopes],
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
    authorization_response_iss_parameter_supported: true,
  };

  // Each document also answers at the root, for clients that do not insert the path of the issuer.
  const route = new Hono();
  for (const path of ["", new URL(resource).pathname]) {
    route.get(`/oauth-protected-resource${path}`, (context) => context.json(protectedResource));
  }
  for (const path of ["", new URL(issuer).pathname]) {
    route.get(`/oauth-authorization-server${path}`, (context) => context.json(authorizationServer));
  }
  return route;
}
