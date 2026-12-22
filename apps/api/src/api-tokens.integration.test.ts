import assert from "node:assert/strict";
import test from "node:test";
import { apiTokenOperations, canApiTokenPerform } from "@openmonetis/domain/api-tokens";
import type { ApiTokenOutput, CreatedApiTokenOutput } from "@openmonetis/validators/api-tokens";
import type { TransactionOutput } from "@openmonetis/validators/transactions";
import { createTestApiClient, type TestIdentity } from "./test-support/api-client";
import { withIntegrationDatabase } from "./test-support/integration-database";

type DocumentedOperation = {
  security?: Record<string, string[]>[];
  "x-api-token-permission"?: string;
};

const documentedMethods = ["get", "post", "put", "patch", "delete"];
const placeholderId = "00000000-0000-4000-8000-000000000001";

test("personal API tokens reach only the listed operations, within their permission", {
  skip: process.env.API_TOKENS_INTEGRATION_TEST !== "1",
}, async (t) => {
  await withIntegrationDatabase(
    async () => {
      const api = await createTestApiClient();
      const { db, apiTokens, transactions } = await import("@openmonetis/db");
      const { eq } = await import("drizzle-orm");
      const owner = await api.register();
      const stranger = await api.register();

      async function createToken(identity: TestIdentity, permission: "read" | "readWrite") {
        return api.data<CreatedApiTokenOutput>(
          await api.request("/api-tokens", identity, "POST", {
            name: `Token ${permission}`,
            permission,
            lifetimeInDays: 30,
          }),
          201,
        );
      }

      function requestWithToken(token: string, path: string, method = "GET", body?: unknown) {
        return api.request(path, undefined, method, body, { Authorization: `Bearer ${token}` });
      }

      const reader = await createToken(owner, "read");
      const writer = await createToken(owner, "readWrite");
      const expense = await api.expense(owner);
      assert.ok(expense.recordId);
      const expensePath = `/transactions/${expense.recordId}`;

      await t.test("a token defaults to read-only for 90 days", async () => {
        const created = await api.data<CreatedApiTokenOutput>(
          await api.request("/api-tokens", owner, "POST", { name: "Defaults" }),
          201,
        );
        assert.equal(created.permission, "read");
        assert.equal(created.lifetimeInDays, 90);
        await api.error(
          await api.request("/api-tokens", owner, "POST", {
            name: "Forever",
            lifetimeInDays: 3650,
          }),
          400,
        );
      });

      await t.test("a token reads its owner's data only", async () => {
        const transaction = await api.data<TransactionOutput>(
          await requestWithToken(reader.token, expensePath),
        );
        assert.equal(transaction.recordId, expense.recordId);

        const strangerToken = await createToken(stranger, "readWrite");
        await api.error(await requestWithToken(strangerToken.token, expensePath), 404);
      });

      await t.test("a read token cannot write", async () => {
        await api.error(
          await requestWithToken(reader.token, expensePath, "PATCH", { name: "Changed" }),
          403,
          "api_token_read_only",
        );
        const transaction = await api.data<TransactionOutput>(
          await api.request(expensePath, owner),
        );
        assert.equal(transaction.name, expense.name);
      });

      await t.test("a write token creates and edits but does not delete", async () => {
        const created = await api.data<TransactionOutput>(
          await requestWithToken(writer.token, "/transactions", "POST", {
            type: "expense",
            paymentMethod: "pix",
            name: "Created by a script",
            amount: 12.34,
            purchaseDate: "2020-01-11",
            personId: owner.personId,
            categoryId: owner.expenseCategoryId,
            accountId: expense.accountId,
          }),
          201,
        );
        const createdPath = `/transactions/${created.recordId}`;
        await api.data(
          await requestWithToken(writer.token, createdPath, "PATCH", { name: "Edited" }),
        );
        for (const [path, method, body] of [
          [createdPath, "DELETE", undefined],
          ["/transactions/bulk/delete", "POST", { ids: [created.recordId] }],
        ] as const) {
          await api.error(
            await requestWithToken(writer.token, path, method, body),
            403,
            "api_token_operation_not_allowed",
          );
        }
        const kept = await api.data<TransactionOutput>(await api.request(createdPath, owner));
        assert.equal(kept.name, "Edited");
      });

      await t.test("a write token settles a bill but cannot undo it", async () => {
        const bill = await api.expense(owner, {
          paymentMethod: "boleto",
          dueDate: "2020-01-15",
          isSettled: false,
        });
        const settlement = { ids: [bill.recordId] };
        await api.data(
          await requestWithToken(writer.token, "/transactions/settlement", "PATCH", {
            ...settlement,
            isSettled: true,
            settledDate: "2020-01-20",
            lateCharge: { amount: 2.5, categoryId: owner.expenseCategoryId },
          }),
        );
        const listLateCharges = () =>
          db
            .select()
            .from(transactions)
            .where(eq(transactions.lateChargeSourceTransactionId, bill.recordId ?? ""));
        assert.equal((await listLateCharges()).length, 1);

        const undo = { ...settlement, isSettled: false };
        await api.error(
          await requestWithToken(writer.token, "/transactions/settlement", "PATCH", undo),
          403,
          "api_token_operation_not_allowed",
        );
        assert.equal((await listLateCharges()).length, 1);

        await api.data(await api.request("/transactions/settlement", owner, "PATCH", undo));
        assert.equal((await listLateCharges()).length, 0);
      });

      await t.test("a write token cannot undo a paid transfer by editing it", async () => {
        const [source, destination] = [await api.account(owner), await api.account(owner)];
        await api.data(
          await api.request("/transactions", owner, "POST", {
            type: "income",
            paymentMethod: "pix",
            name: "Transfer funds",
            amount: 1000,
            purchaseDate: "2020-01-10",
            personId: owner.personId,
            categoryId: owner.incomeCategoryId,
            accountId: source.id,
            isSettled: true,
          }),
          201,
        );
        const transfer = await api.data<TransactionOutput>(
          await api.request("/transactions", owner, "POST", {
            type: "transfer",
            paymentMethod: "bank_transfer",
            name: "Paid transfer",
            amount: 1000,
            purchaseDate: "2020-01-11",
            personId: owner.personId,
            sourceAccountId: source.id,
            destinationAccountId: destination.id,
            isSettled: true,
          }),
          201,
        );
        const path = `/transactions/${transfer.recordId}`;
        await api.error(
          await requestWithToken(writer.token, path, "PATCH", { isSettled: false }),
          403,
          "api_token_operation_not_allowed",
        );
        const isSettled = async () =>
          (await api.data<TransactionOutput>(await api.request(path, owner))).isSettled;
        assert.equal(await isSettled(), true);

        await api.data(
          await requestWithToken(writer.token, path, "PATCH", { name: "Renamed", isSettled: true }),
        );
        await api.data(await api.request(path, owner, "PATCH", { isSettled: false }));
        assert.equal(await isSettled(), false);
      });

      await t.test("a write token cannot undo a recurring settlement", async () => {
        await api.error(
          await requestWithToken(
            writer.token,
            "/transactions/recurring-occurrences/settlement",
            "PATCH",
            { recurringRuleId: placeholderId, purchaseDate: "2020-01-10", isSettled: false },
          ),
          403,
          "api_token_operation_not_allowed",
        );
      });

      await t.test("use is recorded without renewing the token", async () => {
        const listed = await api.data<ApiTokenOutput[]>(await api.request("/api-tokens", owner));
        const used = listed.find((token) => token.id === reader.id);
        assert.ok(used?.lastUsedAt);
        assert.equal(used.expiresAt, reader.expiresAt);
        assert.equal(JSON.stringify(listed).includes(reader.token), false);
      });

      await t.test("the API document and the list of open operations agree", async (t) => {
        const response = await api.request("/openapi.json");
        const document: { paths: Record<string, Record<string, DocumentedOperation>> } =
          await response.json();
        const operations = Object.entries(document.paths).flatMap(([path, pathItem]) =>
          documentedMethods.flatMap((method) => {
            const operation = pathItem[method];
            return operation ? [{ path, method: method.toUpperCase(), operation }] : [];
          }),
        );
        const documented = new Set(operations.map(({ method, path }) => `${method} ${path}`));
        assert.deepEqual(
          apiTokenOperations.readWrite.filter((operation) => !documented.has(operation)),
          [],
        );

        const open = new Set(apiTokenOperations.readWrite);
        const acceptsOtherCredential = new Set([
          "/health",
          "/api/health",
          "/auth-config",
          "/api/auth/mobile/pair/exchange",
          "/api/auth/device/verify",
          "/api/inbox",
          "/api/inbox/batch",
        ]);
        for (const { method, operation, path } of operations) {
          const name = `${method} ${path}`;
          const acceptsApiToken = operation.security?.some((entry) => "apiTokenBearer" in entry);
          assert.equal(Boolean(acceptsApiToken), open.has(name), name);
          if (open.has(name) || acceptsOtherCredential.has(path)) continue;

          await t.test(`${name} is closed`, async () => {
            const url = path.replace(/\{[^}]+\}/g, placeholderId);
            assert.equal(canApiTokenPerform("readWrite", method, url), false);
            await api.error(
              await requestWithToken(writer.token, url, method, method === "GET" ? undefined : {}),
              403,
              "api_token_operation_not_allowed",
            );
          });
        }
      });

      await t.test("an API token does not open the session endpoints", async () => {
        const response = await requestWithToken(writer.token, "/api/auth/get-session");
        assert.equal(await response.json(), null);
      });

      await t.test("a token in the header is never replaced by the browser session", async () => {
        const response = await api.request("/settings/security", owner, "GET", undefined, {
          Authorization: `Bearer ${writer.token}`,
        });
        await api.error(response, 403, "api_token_operation_not_allowed");
      });

      await t.test("only the owner renews and revokes, and the previous token stops", async () => {
        await api.error(
          await api.request(`/api-tokens/${writer.id}`, stranger, "DELETE"),
          404,
          "api_token_not_found",
        );
        const renewed = await api.data<CreatedApiTokenOutput>(
          await api.request(`/api-tokens/${writer.id}/rotate`, owner, "POST"),
          201,
        );
        assert.equal(renewed.permission, "readWrite");
        await api.error(await requestWithToken(writer.token, "/accounts"), 401);
        await api.data(await requestWithToken(renewed.token, "/accounts"));

        await api.data(await api.request(`/api-tokens/${renewed.id}`, owner, "DELETE"));
        await api.error(await requestWithToken(renewed.token, "/accounts"), 401);
        const listed = await api.data<ApiTokenOutput[]>(await api.request("/api-tokens", owner));
        assert.equal(
          listed.some((token) => token.id === renewed.id),
          false,
        );
      });

      await t.test("an expired token stops working", async () => {
        const token = await createToken(owner, "read");
        await db
          .update(apiTokens)
          .set({
            createdAt: new Date("2020-01-01T00:00:00.000Z"),
            expiresAt: new Date("2020-01-31T00:00:00.000Z"),
          })
          .where(eq(apiTokens.id, token.id));
        await api.error(await requestWithToken(token.token, "/accounts"), 401);
      });

      await t.test("resetting the data revokes the tokens", async () => {
        await api.data(await requestWithToken(reader.token, "/accounts"));
        await api.data(
          await api.request("/settings/reset", owner, "POST", { confirmation: "ZERAR" }),
        );
        await api.error(await requestWithToken(reader.token, "/accounts"), 401);
      });
    },
    { environment: { API_RATE_LIMIT_ENABLED: "false" } },
  );
});
