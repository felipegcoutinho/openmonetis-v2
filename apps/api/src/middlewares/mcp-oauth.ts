import { mcpConnectionScopes } from "@openmonetis/domain/mcp-connections";
import { RegisterMcpClientInputSchema } from "@openmonetis/validators/mcp-connections";
import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import type { ApiVariables } from "../types/context";
import type { McpOAuthConfiguration } from "../utils/mcp-oauth";

const basePath = "/api/auth/oauth2";

/** The OAuth plugin has many more endpoints; everything outside this list answers 404. */
const openOperations = {
  [`${basePath}/authorize`]: "GET",
  [`${basePath}/consent`]: "POST",
  [`${basePath}/register`]: "POST",
  [`${basePath}/revoke`]: "POST",
  [`${basePath}/token`]: "POST",
} as const;

type OpenPath = keyof typeof openOperations;

function isOpenPath(pathname: string): pathname is OpenPath {
  return Object.hasOwn(openOperations, pathname);
}

/** Recognizes the provider's addresses however they are spelled, to refuse any odd spelling. */
export function isOAuthProviderPath(pathname: string) {
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return true;
  }
  return decoded
    .toLowerCase()
    .split(/[\\/]+/)
    .some((segment) => segment === "oauth2" || segment === ".well-known");
}

function oauthError(
  context: Context,
  status: 400 | 404 | 405,
  error: string,
  error_description: string,
) {
  return context.json({ error, error_description }, status);
}

/**
 * Completes what the client asked for. The person always sees the consent screen, because a public
 * client cannot prove its identity, and the connection always has the same two scopes.
 */
export function normalizeAuthorizationUrl(url: URL) {
  const normalized = new URL(url);
  const requestedScopes = (normalized.searchParams.get("scope") ?? "").split(" ").filter(Boolean);
  const scopes = new Set([...mcpConnectionScopes, ...requestedScopes]);
  normalized.searchParams.set("scope", [...scopes].join(" "));

  const prompts = (normalized.searchParams.get("prompt") ?? "").split(" ");
  normalized.searchParams.set("prompt", prompts.includes("login") ? "login consent" : "consent");
  // With it, answering the consent returns a new signed request that no longer asks for one. Sent
  // to another person, that request would reuse an older approval without showing the screen.
  normalized.searchParams.delete("max_age");
  return normalized;
}

async function createRegistrationRequest(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const input = RegisterMcpClientInputSchema.safeParse(body);
  if (!input.success) {
    const isRedirectProblem = input.error.issues.some(({ path }) => path[0] === "redirect_uris");
    return { error: isRedirectProblem ? "invalid_redirect_uri" : "invalid_client_metadata" };
  }

  const { client_name, redirect_uris } = input.data;
  const isNative = redirect_uris.some((uri) => uri.startsWith("http://"));
  return {
    // Built from scratch: cookies and credentials of the original request never reach the plugin.
    request: new Request(request.url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...(client_name ? { client_name } : {}),
        redirect_uris,
        application_type: isNative ? "native" : "web",
        token_endpoint_auth_method: "none",
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        scope: mcpConnectionScopes.join(" "),
      }),
    }),
  };
}

async function readClientId(request: Request, pathname: OpenPath) {
  const parameters = pathname.endsWith("/authorize")
    ? new URL(request.url).searchParams
    : new URLSearchParams(await request.clone().text());
  const clientId = parameters.get("client_id") ?? "";
  return /^[A-Za-z0-9_-]{1,128}$/.test(clientId) ? clientId : "unknown";
}

/**
 * Stands before the OAuth plugin and narrows it to what MCP connections need: a fixed list of
 * endpoints, public clients only and a mandatory `resource`.
 */
export function createMcpOAuthGuard(
  configuration: Pick<McpOAuthConfiguration, "enabled" | "errorPage">,
) {
  return createMiddleware<{ Variables: ApiVariables }>(async (context, next) => {
    const request = context.req.raw;
    const url = new URL(request.url);

    if (!isOpenPath(url.pathname)) {
      if (!isOAuthProviderPath(url.pathname)) return next();
      return oauthError(context, 404, "not_found", "Not found");
    }
    if (!configuration.enabled) return oauthError(context, 404, "not_found", "Not found");

    const method = openOperations[url.pathname];
    if (request.method !== method) {
      context.header("Allow", method);
      return oauthError(context, 405, "invalid_request", "Method not allowed");
    }

    if (url.pathname.endsWith("/register")) {
      const registration = await createRegistrationRequest(request);
      if (!registration.request) {
        return oauthError(context, 400, registration.error, "Invalid client metadata");
      }
      context.req.raw = registration.request;
      return next();
    }

    if (!url.pathname.endsWith("/consent")) {
      context.set("oauthClientId", await readClientId(request, url.pathname));
    }
    if (url.pathname.endsWith("/authorize")) {
      // Without it the token would have no audience. The plugin checks the value when it is sent.
      if (!url.searchParams.get("resource")) {
        return context.redirect(`${configuration.errorPage}?error=invalid_target`, 302);
      }
      // Always opened by a browser, but the proxy of the web sends it as a script request, which the
      // plugin would answer with JSON instead of a redirect.
      const headers = new Headers(request.headers);
      headers.set("sec-fetch-mode", "navigate");
      context.req.raw = new Request(normalizeAuthorizationUrl(url), { headers });
    }
    return next();
  });
}
