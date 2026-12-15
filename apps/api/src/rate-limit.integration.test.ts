import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createTestApiClient } from "./test-support/api-client";
import { withIntegrationDatabase } from "./test-support/integration-database";

async function loadAppWithRateLimitEnv(env: { enabled?: string; multiplier?: string }) {
  const previousEnabled = process.env.API_RATE_LIMIT_ENABLED;
  const previousMultiplier = process.env.API_RATE_LIMIT_MULTIPLIER;

  if (env.enabled === undefined) delete process.env.API_RATE_LIMIT_ENABLED;
  else process.env.API_RATE_LIMIT_ENABLED = env.enabled;

  if (env.multiplier === undefined) delete process.env.API_RATE_LIMIT_MULTIPLIER;
  else process.env.API_RATE_LIMIT_MULTIPLIER = env.multiplier;

  try {
    const moduleUrl = new URL(`./app.ts?rateLimitCase=${randomUUID()}`, import.meta.url).href;
    const loaded = (await import(moduleUrl)) as typeof import("./app");
    return loaded.app;
  } finally {
    if (previousEnabled === undefined) delete process.env.API_RATE_LIMIT_ENABLED;
    else process.env.API_RATE_LIMIT_ENABLED = previousEnabled;

    if (previousMultiplier === undefined) delete process.env.API_RATE_LIMIT_MULTIPLIER;
    else process.env.API_RATE_LIMIT_MULTIPLIER = previousMultiplier;
  }
}

test("API rate limit env configuration controls mutations while keeping auth limits enforced", {
  skip: process.env.RATE_LIMIT_INTEGRATION_TEST !== "1",
}, async (t) => {
  await withIntegrationDatabase(async () => {
    const api = await createTestApiClient();
    const user = await api.register();

    await t.test(
      "API_RATE_LIMIT_ENABLED=false bypasses API mutation limits but keeps mobile and Better Auth limits active",
      async () => {
        const disabledApp = await loadAppWithRateLimitEnv({ enabled: "false" });

        // /settings/* has a default limit of 5 req/min; with API_RATE_LIMIT_ENABLED=false it must not return 429.
        for (let i = 0; i < 8; i += 1) {
          const response = await disabledApp.request("http://localhost:7001/settings/reset", {
            method: "POST",
            headers: {
              origin: "http://localhost:7002",
              cookie: user.cookie,
              "content-type": "application/json",
            },
            body: JSON.stringify({ confirmation: "invalid" }),
          });
          assert.equal(response.status, 400);
        }

        // /api/auth/mobile/* has a fixed 10 req/min limit that must remain enforced even when disabled.
        const mobileClientIp = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
        for (let i = 0; i < 10; i += 1) {
          const response = await disabledApp.request(
            "http://localhost:7001/api/auth/mobile/pair/exchange",
            {
              method: "POST",
              headers: {
                "content-type": "application/json",
                "x-forwarded-for": mobileClientIp,
              },
              body: JSON.stringify({ code: "000000" }),
            },
          );
          assert.notEqual(response.status, 429);
        }
        const limitedMobile = await disabledApp.request(
          "http://localhost:7001/api/auth/mobile/pair/exchange",
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-forwarded-for": mobileClientIp,
            },
            body: JSON.stringify({ code: "000000" }),
          },
        );
        assert.equal(limitedMobile.status, 429);

        // Better Auth disables rateLimit by default outside NODE_ENV=production; enable it
        // explicitly here to verify /api/auth/sign-in/email still enforces 429 through disabledApp.
        const { auth } = await import("./auth");
        const authContext = await auth.$context;
        assert.equal(authContext.options.rateLimit.max, 100);
        const previousAuthRateLimitEnabled = authContext.rateLimit.enabled;
        authContext.rateLimit.enabled = true;
        try {
          const authClientIp = `203.0.113.${Math.floor(Math.random() * 200) + 1}`;
          for (let i = 0; i < 5; i += 1) {
            const response = await disabledApp.request(
              "http://localhost:7001/api/auth/sign-in/email",
              {
                method: "POST",
                headers: {
                  origin: "http://localhost:7002",
                  "content-type": "application/json",
                  "x-forwarded-for": authClientIp,
                },
                body: JSON.stringify({
                  email: "nonexistent@example.test",
                  password: "wrong-password-123",
                }),
              },
            );
            assert.notEqual(response.status, 429);
          }
          const limitedSignIn = await disabledApp.request(
            "http://localhost:7001/api/auth/sign-in/email",
            {
              method: "POST",
              headers: {
                origin: "http://localhost:7002",
                "content-type": "application/json",
                "x-forwarded-for": authClientIp,
              },
              body: JSON.stringify({
                email: "nonexistent@example.test",
                password: "wrong-password-123",
              }),
            },
          );
          assert.equal(limitedSignIn.status, 429);
        } finally {
          authContext.rateLimit.enabled = previousAuthRateLimitEnabled;
        }
      },
    );

    await t.test(
      "API_RATE_LIMIT_MULTIPLIER=2 doubles API mutation limits without scaling auth limits",
      async () => {
        const scaledApp = await loadAppWithRateLimitEnv({ enabled: "true", multiplier: "2" });

        // /settings/* scales from 5 to 10 req/min and blocks the 11th request.
        for (let i = 0; i < 10; i += 1) {
          const response = await scaledApp.request("http://localhost:7001/settings/reset", {
            method: "POST",
            headers: {
              origin: "http://localhost:7002",
              cookie: user.cookie,
              "content-type": "application/json",
            },
            body: JSON.stringify({ confirmation: "invalid" }),
          });
          assert.equal(response.status, 400);
        }
        const limitedSettings = await scaledApp.request("http://localhost:7001/settings/reset", {
          method: "POST",
          headers: {
            origin: "http://localhost:7002",
            cookie: user.cookie,
            "content-type": "application/json",
          },
          body: JSON.stringify({ confirmation: "invalid" }),
        });
        assert.equal(limitedSettings.status, 429);

        // /api/auth/mobile/* stays at 10 req/min (not scaled to 20).
        const mobileClientIp = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
        for (let i = 0; i < 10; i += 1) {
          const response = await scaledApp.request(
            "http://localhost:7001/api/auth/mobile/pair/exchange",
            {
              method: "POST",
              headers: {
                "content-type": "application/json",
                "x-forwarded-for": mobileClientIp,
              },
              body: JSON.stringify({ code: "000000" }),
            },
          );
          assert.notEqual(response.status, 429);
        }
        const limitedMobile = await scaledApp.request(
          "http://localhost:7001/api/auth/mobile/pair/exchange",
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-forwarded-for": mobileClientIp,
            },
            body: JSON.stringify({ code: "000000" }),
          },
        );
        assert.equal(limitedMobile.status, 429);
      },
    );
  });
});
