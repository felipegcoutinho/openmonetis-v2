import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { mcpToolOperations } from "@openmonetis/domain/mcp";
import type { CreatedApiTokenOutput } from "@openmonetis/validators/api-tokens";
import type { DashboardSnapshotOutput } from "@openmonetis/validators/dashboard";
import { createTestApiClient, type TestIdentity } from "./test-support/api-client";
import { withIntegrationDatabase } from "./test-support/integration-database";

const period = "2020-01";
const modernVersion = "2026-07-28";
const legacyVersion = "2025-06-18";

type ToolResult = {
  isError?: boolean;
  content: { type: string; text: string }[];
  // biome-ignore lint/suspicious/noExplicitAny: each tool has its own shape, asserted field by field.
  structuredContent?: any;
};

async function loadAppWithMcp(value: string | undefined) {
  const previous = process.env.MCP_ENABLED;
  if (value === undefined) delete process.env.MCP_ENABLED;
  else process.env.MCP_ENABLED = value;
  try {
    const moduleUrl = new URL(`./app.ts?mcpCase=${randomUUID()}`, import.meta.url).href;
    return ((await import(moduleUrl)) as typeof import("./app")).app;
  } finally {
    if (previous === undefined) delete process.env.MCP_ENABLED;
    else process.env.MCP_ENABLED = previous;
  }
}

test("MCP server exposes read-only tools to API tokens", {
  skip: process.env.MCP_INTEGRATION_TEST !== "1",
}, async (t) => {
  await withIntegrationDatabase(
    async () => {
      const api = await createTestApiClient();
      const owner = await api.register();
      const stranger = await api.register();

      async function createToken(identity: TestIdentity, permission: "read" | "readWrite") {
        return api.data<CreatedApiTokenOutput>(
          await api.request("/api-tokens", identity, "POST", {
            name: `MCP ${permission}`,
            permission,
            lifetimeInDays: 30,
          }),
          201,
        );
      }

      function post(body: unknown, headers: Record<string, string>, app = api.app) {
        return app.request("http://localhost:7001/mcp", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
            ...headers,
          },
          body: JSON.stringify(body),
        });
      }

      async function rpc(token: string, method: string, params: Record<string, unknown> = {}) {
        const name: Record<string, string> =
          typeof params.name === "string" ? { "mcp-name": params.name } : {};
        const response = await post(
          {
            jsonrpc: "2.0",
            id: 1,
            method,
            params: {
              ...params,
              _meta: {
                "io.modelcontextprotocol/protocolVersion": modernVersion,
                "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
                "io.modelcontextprotocol/clientCapabilities": {},
              },
            },
          },
          {
            authorization: `Bearer ${token}`,
            "mcp-protocol-version": modernVersion,
            "mcp-method": method,
            ...name,
          },
        );
        const body = await response.json();
        assert.equal(response.status, 200, JSON.stringify(body));
        assert.equal(response.headers.get("cache-control"), "private, no-store");
        assert.equal(body.error, undefined, JSON.stringify(body));
        return body.result;
      }

      async function call(token: string, name: string, input: Record<string, unknown> = {}) {
        return (await rpc(token, "tools/call", { name, arguments: input })) as ToolResult;
      }

      async function read(token: string, name: string, input: Record<string, unknown> = {}) {
        const result = await call(token, name, input);
        assert.notEqual(result.isError, true, JSON.stringify(result.content));
        assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
        return result.structuredContent;
      }

      const reader = await createToken(owner, "read");
      const writer = await createToken(owner, "readWrite");
      const strangerToken = await createToken(stranger, "read");
      const expense = await api.expense(owner, { name: "Mercado", note: "private note" });

      await t.test("it does not exist unless it is enabled", async () => {
        for (const value of [undefined, "false"]) {
          const app = await loadAppWithMcp(value);
          const response = await post({}, { authorization: `Bearer ${reader.token}` }, app);
          await api.error(response, 404, "not_found");
        }
        await assert.rejects(loadAppWithMcp("yes"), /MCP_ENABLED must be true or false/);
      });

      await t.test("only a valid API token opens it, never the browser session", async () => {
        const rejected: Record<string, string>[] = [
          {},
          { cookie: owner.cookie },
          { authorization: "Bearer opma_invalid" },
          { authorization: `Bearer ${randomUUID()}` },
        ];
        for (const headers of rejected) {
          const response = await post({}, headers);
          assert.match(
            response.headers.get("www-authenticate") ?? "",
            /^Bearer resource_metadata=/,
          );
          await api.error(response, 401, "unauthorized");
        }
      });

      await t.test("an unknown origin is refused and the instance's own is accepted", async () => {
        const body = { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} };
        const authorization = `Bearer ${reader.token}`;
        await api.error(
          await post(body, { authorization, origin: "https://attacker.example" }),
          403,
          "origin_not_allowed",
        );
        const accepted = await post(body, { authorization, origin: "http://localhost:7002" });
        assert.equal(accepted.status, 200);
      });

      await t.test("both permissions list the same read-only tools", async () => {
        for (const token of [reader, writer]) {
          const { tools } = await rpc(token.token, "tools/list");
          assert.deepEqual(
            tools.map((tool: { name: string }) => tool.name).sort(),
            Object.keys(mcpToolOperations).sort(),
          );
          for (const tool of tools) {
            assert.equal(tool.annotations.readOnlyHint, true, tool.name);
            assert.equal(tool.annotations.openWorldHint, false, tool.name);
            assert.equal(tool.inputSchema.type, "object", tool.name);
            assert.equal(tool.outputSchema.type, "object", tool.name);
          }
        }
      });

      await t.test("clients on the 2025 protocol still connect", async () => {
        const headers = { authorization: `Bearer ${reader.token}` };
        const initialized = await post(
          {
            jsonrpc: "2.0",
            id: 1,
            method: "initialize",
            params: {
              protocolVersion: legacyVersion,
              capabilities: {},
              clientInfo: { name: "test", version: "1" },
            },
          },
          headers,
        );
        assert.equal(initialized.status, 200);
        assert.match(await initialized.text(), /competence month/);
        const called = await post(
          {
            jsonrpc: "2.0",
            id: 2,
            method: "tools/call",
            params: { name: "search_transactions", arguments: { period } },
          },
          { ...headers, "mcp-protocol-version": legacyVersion },
        );
        assert.equal(called.status, 200);
        assert.match(await called.text(), /Mercado/);
      });

      await t.test("the overview matches the dashboard of the API", async () => {
        const snapshot = await api.data<DashboardSnapshotOutput>(
          await api.request(`/dashboard/snapshot?period=${period}`, owner),
        );
        const overview = await read(reader.token, "get_month_overview", { period });
        assert.deepEqual(overview.metrics, snapshot.metrics);
        assert.equal(overview.metrics.expenses.current, 10.01);
        assert.equal(overview.totalAccountBalance, snapshot.accounts.totalBalance);
        assert.equal(overview.expensesByCategory[0].amount, 10.01);
      });

      await t.test("transactions are filtered without leaking private fields", async () => {
        const found = await read(reader.token, "search_transactions", {
          period,
          text: "Mercado",
          categoryIds: [owner.expenseCategoryId],
          accountIds: [expense.accountId],
          minAmount: 10,
          maxAmount: 11,
          pageSize: 10,
        });
        assert.equal(found.total, 1);
        assert.equal(found.items[0].id, expense.id);
        assert.equal(found.items[0].amount, -10.01);
        assert.doesNotMatch(JSON.stringify(found), /private note|"note"|Logo|AvatarUrl/);

        const byDate = { dateStart: "2020-01-10", dateEnd: "2020-01-10" };
        assert.equal((await read(reader.token, "search_transactions", byDate)).total, 1);
        const outside = { dateStart: "2020-01-11", dateEnd: "2020-01-12" };
        assert.equal((await read(reader.token, "search_transactions", outside)).total, 0);
      });

      await t.test("the other tools answer with data of the period", async () => {
        const wallet = await read(reader.token, "list_accounts_and_cards", { period });
        assert.equal(wallet.period, period);
        assert.equal(wallet.accounts[0].id, expense.accountId);
        assert.deepEqual(wallet.cards, []);

        const due = await read(reader.token, "get_payments_due", { period });
        assert.deepEqual(due.bills.items, []);
        assert.equal(due.invoices.totalRemaining, 0);

        await api.data(
          await api.request("/budgets", owner, "POST", {
            categoryId: owner.expenseCategoryId,
            period,
            amount: 100,
          }),
          201,
        );
        const plan = await read(reader.token, "get_budgets_and_goals", { period });
        assert.equal(plan.budgets.items[0].actualSpentAmount, 10.01);
        assert.deepEqual(plan.goals, []);

        const comparison = await read(reader.token, "compare_category_spending", {
          startPeriod: "2019-12",
          endPeriod: period,
          categoryIds: [owner.expenseCategoryId],
        });
        assert.deepEqual(
          comparison.categories[0].values.map(
            (value: { totalAmount: number }) => value.totalAmount,
          ),
          [0, 10.01],
        );

        const reference = await read(reader.token, "list_reference_data");
        assert.ok(
          reference.categories.some(({ id }: { id: string }) => id === owner.expenseCategoryId),
        );
        assert.deepEqual(Object.keys(reference.people[0]).sort(), ["id", "name", "role", "status"]);
      });

      await t.test(
        "subcategories, day movements and transfers are not lost in the totals",
        async () => {
          const person = await api.register();
          const { token } = await createToken(person, "read");
          const create = async (path: string, body: unknown) =>
            api.data<{ id: string }>(await api.request(path, person, "POST", body), 201);
          const home = await create("/categories", { name: "Home", type: "expense" });
          const repairs = await create("/categories", {
            name: "Repairs",
            type: "expense",
            parentId: home.id,
          });
          const wallet = await create("/accounts", { name: "Wallet", type: "checking" });
          const savings = await create("/accounts", { name: "Savings", type: "savings" });
          const entry = {
            type: "expense",
            paymentMethod: "pix",
            purchaseDate: "2020-01-10",
            settledDate: "2020-01-10",
            personId: person.personId,
            accountId: wallet.id,
            isSettled: true,
          };
          await create("/transactions", {
            ...entry,
            type: "income",
            name: "Pay",
            amount: 100,
            categoryId: person.incomeCategoryId,
          });
          await create("/transactions", { ...entry, name: "Rug", amount: 30, categoryId: home.id });
          await create("/transactions", {
            ...entry,
            name: "Sink",
            amount: 10,
            categoryId: repairs.id,
          });
          await create("/transactions", {
            type: "transfer",
            paymentMethod: "bank_transfer",
            name: "Save",
            amount: 20,
            purchaseDate: "2020-01-10",
            settledDate: "2020-01-10",
            personId: person.personId,
            sourceAccountId: wallet.id,
            destinationAccountId: savings.id,
            isSettled: true,
          });

          const { accounts } = await read(token, "list_accounts_and_cards", { period });
          const { summary } = accounts.find(({ id }: { id: string }) => id === wallet.id);
          assert.deepEqual(
            [summary.income, summary.expenses, summary.netAmount, summary.balance],
            [100, 60, 40, 40],
          );

          const comparison = await read(token, "compare_category_spending", {
            startPeriod: period,
            endPeriod: period,
            categoryIds: [home.id, repairs.id],
          });
          assert.deepEqual(
            comparison.categories.map(
              (category: {
                name: string;
                totalAmount: number;
                subcategories: { name: string; totalAmount: number }[];
              }) => [
                category.name,
                category.totalAmount,
                category.subcategories.map((child) => [child.name, child.totalAmount]),
              ],
            ),
            [["Home", 40, [["Repairs", 10]]]],
          );
          assert.equal(comparison.summary.expenseAmount, 40);
          assert.equal(comparison.summary.totalAmount, undefined);

          const card = await create("/cards", {
            accountId: wallet.id,
            name: "Card",
            brand: "visa",
            closingDay: 20,
            dueDay: 27,
            limit: 1000,
          });
          await create("/transactions", {
            type: "expense",
            paymentMethod: "credit_card",
            name: "Lamp",
            amount: 25,
            purchaseDate: "2020-01-05",
            personId: person.personId,
            categoryId: home.id,
            cardId: card.id,
          });
          await create(`/invoices/${card.id}/${period}/payments`, {
            accountId: wallet.id,
            paidAt: "2020-01-27",
            allocations: [{ personId: person.personId, amount: 25 }],
          });
          const due = await read(token, "get_payments_due", { period });
          assert.equal(due.invoices.items[0].status, "paid");
          const onInvoice = await read(token, "search_transactions", {
            period,
            settlement: "invoice",
          });
          assert.deepEqual(
            onInvoice.items.map((item: { name: string; isSettled: null }) => [
              item.name,
              item.isSettled,
            ]),
            [["Lamp", null]],
          );

          for (const [accountIds, amount] of [
            [undefined, 20],
            [[wallet.id], -20],
            [[savings.id], 20],
          ]) {
            const found = await read(token, "search_transactions", {
              period,
              type: "transfer",
              ...(accountIds ? { accountIds } : {}),
            });
            assert.deepEqual(
              found.items.map((item: { amount: number }) => item.amount),
              [amount],
            );
          }
        },
      );

      await t.test("invalid input is an error, not an unfiltered answer", async () => {
        const invalid: [string, Record<string, unknown>][] = [
          ["get_month_overview", { period: "janeiro" }],
          ["search_transactions", { period, category: "Mercado" }],
          ["search_transactions", { dateStart: "2020-01-01" }],
          ["search_transactions", { minAmount: 20, maxAmount: 10 }],
          ["compare_category_spending", { startPeriod: "2018-01", endPeriod: "2020-01" }],
        ];
        for (const [name, input] of invalid) {
          const result = await call(reader.token, name, input);
          assert.equal(result.isError, true, `${name} ${JSON.stringify(input)}`);
          assert.equal(result.structuredContent, undefined);
        }
      });

      await t.test("one request cannot carry several calls or a large body", async () => {
        const headers = { authorization: `Bearer ${reader.token}` };
        const single = { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} };
        const batch = await post([single, { ...single, id: 2 }], {
          ...headers,
          "mcp-protocol-version": "2025-03-26",
        });
        assert.equal(batch.status, 400);
        assert.equal((await batch.json()).error.code, -32600);
        const large = await post({ ...single, params: { text: "a".repeat(70_000) } }, headers);
        assert.equal(large.status, 413);
      });

      await t.test("a token never reaches another person's data", async () => {
        const found = await read(strangerToken.token, "search_transactions", {
          period,
          accountIds: [expense.accountId],
        });
        assert.equal(found.total, 0);
        const wallet = await read(strangerToken.token, "list_accounts_and_cards", { period });
        assert.deepEqual(wallet.accounts, []);
      });

      await t.test("revoking the token closes the server immediately", async () => {
        await api.data(await api.request(`/api-tokens/${reader.id}`, owner, "DELETE"));
        await api.error(
          await post({}, { authorization: `Bearer ${reader.token}` }),
          401,
          "unauthorized",
        );
      });

      await t.test("calls have their own limit, apart from the writes of the API", async () => {
        const authorization = `Bearer ${strangerToken.token}`;
        const statuses = new Set<number>();
        for (let index = 0; index < 125; index += 1) {
          statuses.add((await post({}, { authorization })).status);
        }
        assert.ok(statuses.has(429));
        const strangerWriter = await createToken(stranger, "readWrite");
        const write = await api.request(
          "/accounts",
          undefined,
          "POST",
          { name: "Wallet", type: "checking" },
          { Authorization: `Bearer ${strangerWriter.token}` },
        );
        await api.data(write, 201);
      });
    },
    { environment: { MCP_ENABLED: "true", API_RATE_LIMIT_ENABLED: "true" } },
  );
});
