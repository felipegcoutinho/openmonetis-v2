import { createHmac, randomBytes } from "node:crypto";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { oauthProvider } from "@better-auth/oauth-provider";
import { passkey } from "@better-auth/passkey";
import { db } from "@openmonetis/db";
import * as schema from "@openmonetis/db/schema";
import {
  isRegisteredMcpRedirectUri,
  mcpAccessTokenLifetimeInSeconds,
  mcpAccessTokenPrefix,
  mcpAuthorizationLifetimeInSeconds,
  mcpConnectionScopes,
  mcpRefreshTokenLifetimeInSeconds,
  mcpRefreshTokenPrefix,
} from "@openmonetis/domain/mcp-connections";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware, freshSessionMiddleware } from "better-auth/api";
import { bearer } from "better-auth/plugins";
import type { GoogleProfile } from "better-auth/social-providers";
import { enforcePasswordChangePolicy } from "./middlewares/password-change";
import { categoriesRepository } from "./repositories/categories.repository";
import { peopleRepository } from "./repositories/people.repository";
import { createCategoriesService } from "./services/categories.service";
import { createPeopleService } from "./services/people.service";
import { readDeviceTokenSecret } from "./utils/device-token-secret";
import {
  assertProductionSecret,
  getRequiredProductionEnv,
  parseBooleanEnv,
  parseCsvEnv,
  parsePositiveIntegerEnv,
} from "./utils/env";
import { createMcpTokenDigest, readMcpOAuthConfiguration } from "./utils/mcp-oauth";

const DEFAULT_SESSION_EXPIRES_IN_DAYS = 30;
const DEFAULT_SESSION_UPDATE_AGE_HOURS = 24;
const PASSKEY_FRESH_SESSION_AGE_SECONDS = 10 * 60;
const PASSKEY_SENSITIVE_MANAGEMENT_PATHS = new Set([
  "/passkey/update-passkey",
  "/passkey/delete-passkey",
]);
const DEVELOPMENT_AUTH_SECRET = "openmonetis-local-development-secret-change-me";

const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
const disableSignup = parseBooleanEnv("DISABLE_SIGNUP");
export const authConfiguration = {
  signupEnabled: !disableSignup,
  googleEnabled: Boolean(googleClientId && googleClientSecret),
};

if (Boolean(googleClientId) !== Boolean(googleClientSecret)) {
  throw new Error("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be configured together");
}

if (!googleClientId && process.env.NODE_ENV === "development") {
  console.warn(
    "[Auth] Google OAuth is disabled. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to enable it.",
  );
}

function getGoogleProfileName(profile: GoogleProfile) {
  const fullName = profile.name?.trim();
  if (fullName) return fullName;

  const givenAndFamilyName = [profile.given_name, profile.family_name]
    .filter(Boolean)
    .join(" ")
    .trim();
  if (givenAndFamilyName) return givenAndFamilyName;

  const emailName = profile.email
    ?.split("@", 1)[0]
    ?.replace(/[._-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return emailName || "Usuário";
}

function getGoogleAvatarFromIdToken(idToken: string | null | undefined) {
  const payload = idToken?.split(".")[1];
  if (!payload) return null;

  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      picture?: unknown;
    };
    if (typeof claims.picture !== "string") return null;

    const url = new URL(claims.picture);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function getPasskeyOriginConfiguration(url: string) {
  const configuredURL = url.trim();
  const origin = new URL(configuredURL);
  const configuredOrigin = configuredURL.endsWith("/") ? configuredURL.slice(0, -1) : configuredURL;
  const isLocalhostOrigin =
    origin.hostname === "localhost" || origin.hostname.endsWith(".localhost");

  if (origin.origin !== configuredOrigin) {
    throw new Error("WEB_URL must contain only the web origin");
  }

  if (origin.protocol !== "https:" && !isLocalhostOrigin) {
    throw new Error("WEB_URL must use HTTPS for passkey authentication");
  }

  return { origin: origin.origin, rpID: origin.hostname };
}

const baseURL = getRequiredProductionEnv("BETTER_AUTH_URL", "http://localhost:7001");
const passkeyOrigin = getPasskeyOriginConfiguration(
  getRequiredProductionEnv("WEB_URL", "http://localhost:7002"),
);
const webURL = passkeyOrigin.origin;
const trustedOrigins = [webURL, ...parseCsvEnv(process.env.BETTER_AUTH_TRUSTED_ORIGINS)];
const authSecret =
  assertProductionSecret("BETTER_AUTH_SECRET", [
    "change-me",
    "change-me-in-production",
    DEVELOPMENT_AUTH_SECRET,
  ]) ?? DEVELOPMENT_AUTH_SECRET;

const sessionExpiresInDays = parsePositiveIntegerEnv(
  "AUTH_SESSION_EXPIRES_IN_DAYS",
  DEFAULT_SESSION_EXPIRES_IN_DAYS,
);
const sessionUpdateAgeHours = parsePositiveIntegerEnv(
  "AUTH_SESSION_UPDATE_AGE_HOURS",
  DEFAULT_SESSION_UPDATE_AGE_HOURS,
);
const categoriesService = createCategoriesService(categoriesRepository);
const peopleService = createPeopleService(peopleRepository);

function requireVerifiedPasskeyUser(userVerified: boolean) {
  if (!userVerified) {
    throw new Error("Passkey ceremony did not verify the user");
  }
}

async function syncGoogleProviderAvatar(account: {
  idToken?: string | null;
  providerId: string;
  userId: string;
}) {
  if (account.providerId !== "google") return;

  const providerAvatarUrl = getGoogleAvatarFromIdToken(account.idToken);
  if (!providerAvatarUrl) return;

  try {
    await peopleService.syncAdminProviderAvatar(account.userId, providerAvatarUrl);
  } catch (error) {
    console.error("[Auth] Failed to persist the Google profile avatar", error);
  }
}

const mcpOAuthConfiguration = readMcpOAuthConfiguration();

/**
 * Authorization server of the MCP connections. `middlewares/mcp-oauth.ts` stands in front of it and
 * decides which endpoints exist and what a client may register.
 */
function createMcpOAuthProvider() {
  const { consentPage, loginPage, resource } = mcpOAuthConfiguration;
  const scopes = [...mcpConnectionScopes];
  const generateToken = () => randomBytes(32).toString("base64url");
  return oauthProvider({
    loginPage,
    consentPage,
    scopes,
    grantTypes: ["authorization_code", "refresh_token"],
    resources: [{ identifier: resource, name: "OpenMonetis MCP", allowedScopes: scopes }],
    clientRegistrationDefaultResources: [resource],
    allowDynamicClientRegistration: true,
    allowUnauthenticatedClientRegistration: true,
    // Clients only register themselves. No signed-in user creates, edits or administers one.
    clientPrivileges: () => false,
    resourcePrivileges: () => false,
    validateRedirectUri: (uri, registered) => isRegisteredMcpRedirectUri(uri, registered),
    // Without JWTs every token is looked up in the database, so a revocation takes effect at once.
    disableJwtPlugin: true,
    storeTokens: { hash: createMcpTokenDigest(readDeviceTokenSecret()) },
    generateOpaqueAccessToken: generateToken,
    generateRefreshToken: generateToken,
    prefix: { opaqueAccessToken: mcpAccessTokenPrefix, refreshToken: mcpRefreshTokenPrefix },
    codeExpiresIn: mcpAuthorizationLifetimeInSeconds,
    accessTokenExpiresIn: mcpAccessTokenLifetimeInSeconds,
    refreshTokenExpiresIn: mcpRefreshTokenLifetimeInSeconds,
    // A longer interval would keep the new tokens in the database to answer a repeated request.
    refreshTokenReuseInterval: 0,
    // The address of who is calling is unknown here, so these limits are shared by everyone.
    rateLimit: {
      register: { window: 60, max: 10 },
      authorize: { window: 60, max: 120 },
      token: { window: 60, max: 300 },
      revoke: { window: 60, max: 60 },
    },
  });
}

export function createAuth(options: { disableSignup?: boolean } = {}) {
  const signupDisabled = options.disableSignup ?? disableSignup;
  function assertSignupAllowed() {
    if (signupDisabled)
      throw new APIError("FORBIDDEN", {
        code: "SIGNUP_DISABLED",
        message: "Sign up is disabled on this instance",
      });
  }
  return betterAuth({
    appName: "OpenMonetis",
    baseURL,
    trustedOrigins,
    secret: authSecret,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema,
    }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: signupDisabled,
    },
    socialProviders:
      googleClientId && googleClientSecret
        ? {
            google: {
              clientId: googleClientId,
              clientSecret: googleClientSecret,
              disableSignUp: signupDisabled,
              mapProfileToUser: (profile) => ({
                name: getGoogleProfileName(profile),
                email: profile.email,
                image: profile.picture,
                emailVerified: profile.email_verified,
              }),
            },
          }
        : undefined,
    rateLimit: {
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-in/social": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 3 },
        "/change-password": { window: 60, max: 5 },
        "/passkey/generate-authenticate-options": { window: 60, max: 10 },
        "/passkey/verify-authentication": { window: 60, max: 5 },
        "/passkey/generate-register-options": { window: 60, max: 5 },
        "/passkey/verify-registration": { window: 60, max: 5 },
        "/passkey/update-passkey": { window: 60, max: 5 },
        "/passkey/delete-passkey": { window: 60, max: 5 },
      },
    },
    session: {
      expiresIn: sessionExpiresInDays * 24 * 60 * 60,
      freshAge: PASSKEY_FRESH_SESSION_AGE_SECONDS,
      updateAge: sessionUpdateAgeHours * 60 * 60,
    },
    ...(mcpOAuthConfiguration.enabled
      ? { onAPIError: { errorURL: mcpOAuthConfiguration.errorPage } }
      : {}),
    plugins: [
      ...(mcpOAuthConfiguration.enabled ? [createMcpOAuthProvider()] : []),
      bearer({ requireSignature: true }),
      passkey({
        rpID: passkeyOrigin.rpID,
        rpName: "OpenMonetis",
        origin: passkeyOrigin.origin,
        authenticatorSelection: {
          residentKey: "required",
          userVerification: "required",
        },
        registration: {
          requireSession: true,
          afterVerification: ({ verification }) => {
            requireVerifiedPasskeyUser(verification.registrationInfo?.userVerified === true);
          },
        },
        authentication: {
          afterVerification: ({ verification }) => {
            requireVerifiedPasskeyUser(verification.authenticationInfo.userVerified);
          },
        },
      }),
    ],
    hooks: {
      before: createAuthMiddleware(async (context) => {
        if (context.path.startsWith("/sign-up/")) assertSignupAllowed();
        const passwordChangePolicy = enforcePasswordChangePolicy(context);
        if (passwordChangePolicy) return passwordChangePolicy;

        if (PASSKEY_SENSITIVE_MANAGEMENT_PATHS.has(context.path)) {
          await freshSessionMiddleware(context);
        }
      }),
    },
    advanced: {
      cookieOptions: {
        httpOnly: true,
        sameSite: "lax",
        secure: new URL(baseURL).protocol === "https:",
      },
      database: {
        generateId: "uuid",
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            assertSignupAllowed();
            return { data: user };
          },
          after: async (user) => {
            try {
              await peopleService.ensureAdmin({
                id: user.id,
                name: user.name,
                email: user.email,
                image: user.image,
                providerAvatarUrl: user.image,
              });
              await categoriesService.seedDefaults(user.id);
            } catch (error) {
              console.error("[Auth] Failed to provision default user data", error);
            }
          },
        },
      },
      account: {
        create: { after: syncGoogleProviderAvatar },
        update: { after: syncGoogleProviderAvatar },
      },
    },
  });
}

export const auth = createAuth();

export function signSessionBearerToken(rawToken: string) {
  const signature = createHmac("sha256", authSecret).update(rawToken, "utf8").digest("base64");
  return `${rawToken}.${signature}`;
}

export async function createMobileSession(
  userId: string,
  options: { userAgent?: string | null; ipAddress?: string | null } = {},
) {
  const context = await auth.$context;
  const created = await context.internalAdapter.createSession(userId, false, {
    userAgent: options.userAgent ?? undefined,
    ipAddress: options.ipAddress ?? undefined,
  });
  return {
    id: created.id,
    sessionToken: signSessionBearerToken(created.token),
    expiresAt: created.expiresAt,
  };
}
