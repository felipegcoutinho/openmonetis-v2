import { createHash, randomBytes, randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";

const webOrigin = "http://localhost:17002";
const resource = `${webOrigin}/api/v1/mcp`;
const redirectUri = "http://localhost:17999/callback";
const password = "browser-test-password-123";

async function createPerson(page: Page) {
  const email = `${randomUUID()}@example.test`;
  const signup = await page.request.post("/api/auth/sign-up/email", {
    data: { name: "MCP user", email, password },
  });
  expect(signup.ok(), await signup.text()).toBeTruthy();
  return email;
}

test("an assistant finds the server, connects after sign-in and consent, and is revoked", async ({
  page,
  playwright,
}) => {
  const email = await createPerson(page);
  await page.context().clearCookies();
  const assistant = await playwright.request.newContext({ baseURL: webOrigin });
  const listTools = (token?: string) =>
    assistant.post("/api/v1/mcp", {
      headers: {
        Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": "2025-06-18",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      data: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
    });

  // Everything is found from the 401, as a real client does.
  const challenge = (await listTools()).headers()["www-authenticate"];
  const metadataUrl = /resource_metadata="([^"]+)"/.exec(challenge)?.[1] ?? "";
  const protectedResource = await (await assistant.get(metadataUrl)).json();
  expect(protectedResource.resource).toBe(resource);
  const issuer = new URL(protectedResource.authorization_servers[0]);
  const server = await (
    await assistant.get(`${issuer.origin}/.well-known/oauth-authorization-server${issuer.pathname}`)
  ).json();
  expect((await assistant.get("/.well-known/openid-configuration")).status()).toBe(404);
  const registration = await assistant.post(server.registration_endpoint, {
    data: { client_name: "Assistente", redirect_uris: [redirectUri] },
  });
  expect(registration.status(), await registration.text()).toBe(201);
  const { client_id } = await registration.json();

  await page.route(`${redirectUri}**`, (route) =>
    route.fulfill({ contentType: "text/html", body: "<p>Conectado</p>" }),
  );
  const verifier = randomBytes(32).toString("base64url");
  const authorizationUrl = (state: string) =>
    `${server.authorization_endpoint}?${new URLSearchParams({
      response_type: "code",
      client_id,
      redirect_uri: redirectUri,
      scope: "mcp:read",
      state,
      resource,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
    })}`;

  // A router could rewrite this value as 100000, which would break the signature of the request.
  await page.goto(authorizationUrl("1e5"));
  await expect(page).toHaveURL(/\/oauth\/login\?/);
  await page.waitForLoadState("networkidle");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill("wrong-password-123");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("E-mail ou senha inválidos.");
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Conectar Assistente?" })).toBeVisible();
  await expect(page.getByText("Neste computador (localhost:17999)")).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
  await page.getByRole("button", { name: "Negar" }).click();
  await page.waitForURL(`${redirectUri}**`);
  const refusal = new URL(page.url()).searchParams;
  expect(refusal.get("error")).toBe("access_denied");
  expect(refusal.get("state")).toBe("1e5");

  const state = '"true"&ação';
  await page.goto(authorizationUrl(state));
  await page.getByRole("button", { name: "Permitir acesso" }).click();
  await page.waitForURL(`${redirectUri}**`);
  const callback = new URL(page.url()).searchParams;
  expect(callback.get("state")).toBe(state);
  expect(callback.get("iss")).toBe(server.issuer);

  const exchange = await assistant.post(server.token_endpoint, {
    form: {
      grant_type: "authorization_code",
      client_id,
      code: callback.get("code") ?? "",
      code_verifier: verifier,
      redirect_uri: redirectUri,
      resource,
    },
  });
  expect(exchange.status(), await exchange.text()).toBe(200);
  const { access_token } = await exchange.json();
  expect((await listTools(access_token)).status()).toBe(200);

  await page.goto("/settings?tab=integrations");
  await expect(page.getByText("Assistente", { exact: true })).toBeVisible();
  await expect(page.getByText(resource)).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Revogar conexão Assistente" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Revogar" }).click();
  await expect(page.getByText("Nenhum aplicativo conectado.")).toBeVisible();
  expect((await listTools(access_token)).status()).toBe(401);
  await assistant.dispose();
});

test("an altered or incomplete request shows an error instead of the consent", async ({ page }) => {
  await createPerson(page);
  await page.goto("/oauth/consent?client_id=unknown&redirect_uri=https%3A%2F%2Fattacker.example");
  await expect(page.getByRole("heading", { name: "Conexão não concluída" })).toBeVisible();
  await expect(page.getByText("attacker.example")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Permitir acesso" })).toHaveCount(0);

  await page.goto("/api/auth/oauth2/authorize?client_id=unknown&response_type=code");
  await expect(page).toHaveURL(/\/oauth\/error/);
  await expect(page.getByRole("heading", { name: "Conexão não concluída" })).toBeVisible();
});
