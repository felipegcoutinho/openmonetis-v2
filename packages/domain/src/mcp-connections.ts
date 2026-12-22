export const mcpReadScope = "mcp:read";
/** Protocol scope that only keeps the connection alive: it opens no data of its own. */
export const mcpOfflineScope = "offline_access";
export const mcpConnectionScopes = [mcpReadScope, mcpOfflineScope] as const;

export const mcpAccessTokenPrefix = "opmo_";
export const mcpRefreshTokenPrefix = "opmr_";
export const mcpAccessTokenLifetimeInSeconds = 15 * 60;
export const mcpRefreshTokenLifetimeInSeconds = 30 * 24 * 60 * 60;
/** Covers both the sign-in and consent screens and the authorization code that follows them. */
export const mcpAuthorizationLifetimeInSeconds = 10 * 60;

export const mcpClientNameMaximumLength = 80;
export const mcpClientMaximumRedirectUris = 10;
export const mcpRedirectUriMaximumLength = 2_048;

const dayInMilliseconds = 24 * 60 * 60 * 1_000;
const unusedClientLifetimeInDays = 1;

const loopbackHttpPattern = /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?(?:[/?]|$)/;
const loopbackHostnamePattern = /^(?:localhost|.+\.localhost|127(?:\.\d{1,3}){3}|\[::1\])\.?$/;

function parseUrl(value: string) {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/** Only HTTPS, or plain HTTP to the person's own machine. Custom schemes are refused. */
export function isAllowedMcpRedirectUri(value: string) {
  if (value.length > mcpRedirectUriMaximumLength || !/^[\x21-\x7e]+$/.test(value)) return false;
  if (/[#\\*]/.test(value)) return false;
  const url = parseUrl(value);
  if (!url || url.username || url.password) return false;
  if (url.protocol === "https:") return !loopbackHostnamePattern.test(url.hostname);
  return url.protocol === "http:" && loopbackHttpPattern.test(value);
}

export function isLoopbackMcpRedirectUri(value: string) {
  return loopbackHttpPattern.test(value);
}

/** No port or path may vary, not even on localhost: the request must repeat a registered value. */
export function isRegisteredMcpRedirectUri(value: string, registered: readonly string[]) {
  return isAllowedMcpRedirectUri(value) && registered.includes(value);
}

/** Host shown to the person. `URL` turns lookalike international names into punycode. */
export function getMcpRedirectHost(value: string) {
  return parseUrl(value)?.host ?? "";
}

/** The name is chosen by whoever registers, so characters that could disguise the text go away. */
export function normalizeMcpClientName(value: string | null | undefined) {
  const visible = (value ?? "")
    .normalize("NFKC")
    .replace(/[^\P{C}\s]/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
  return [...visible].slice(0, mcpClientNameMaximumLength).join("").trim() || null;
}

export function hasMcpAccessTokenFormat(value: string) {
  return new RegExp(`^${mcpAccessTokenPrefix}[A-Za-z0-9_-]{43}$`).test(value);
}

/** An approval without tokens is over once the code issued with it can no longer be exchanged. */
export function getAbandonedMcpConsentCutoff(now: Date) {
  return new Date(now.getTime() - 2 * mcpAuthorizationLifetimeInSeconds * 1_000);
}

/** Registration is open to anyone, so a client nobody approved is kept only for a short time. */
export function getUnusedMcpClientCutoff(now: Date) {
  return new Date(now.getTime() - unusedClientLifetimeInDays * dayInMilliseconds);
}
