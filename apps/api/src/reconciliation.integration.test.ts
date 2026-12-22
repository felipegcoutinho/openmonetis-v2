import assert from "node:assert/strict";
import test from "node:test";
import type { AccountOutput } from "@openmonetis/validators/accounts";
import type { CreatedApiTokenOutput } from "@openmonetis/validators/api-tokens";
import type { CardOutput } from "@openmonetis/validators/cards";
import type { DashboardSnapshotOutput } from "@openmonetis/validators/dashboard";
import type { DashboardInvoicesOutput } from "@openmonetis/validators/invoices";
import type { TransactionOutput } from "@openmonetis/validators/transactions";
import { createTestApiClient } from "./test-support/api-client";
import { withIntegrationDatabase } from "./test-support/integration-database";

const periods = ["2024-10", "2024-11", "2024-12", "2025-01", "2025-02", "2025-03"] as const;
const mcpVersion = "2026-07-28";

/**
 * The whole ledger recomputed from the stored rows, one line per person and movement, in cents.
 * It deliberately repeats the accounting rules in SQL: reusing the domain or the repositories
 * would make both sides of the comparison wrong together. Only monthly series are supported.
 */
const ledgerSql = `
with card_months as (
  select c.id as card_id, m::date as month,
    least(
      (base + (c.closing_day - 1) * interval '1 day')::date,
      (base + interval '1 month' - interval '1 day')::date
    ) - c.closing_day_purchases_next_invoice::int as closing_date
  from cards c
  cross join generate_series(date '2024-08-01', date '2025-08-01', interval '1 month') m
  cross join lateral (
    select m - case when c.due_day <= c.closing_day then interval '1 month' else interval '0' end as base
  ) b
  where c.user_id = $1
), persisted as (
  select t.type::text, t.origin::text, t.card_id, t.account_id, t.category_id,
    coalesce(s.person_id, t.person_id) as person_id,
    sign(t.amount) * abs(case
      when s.id is not null then coalesce(s.settled_amount, s.amount)
      when t.is_settled then coalesce(t.settled_amount, t.amount)
      else t.amount
    end) as amount,
    t.period,
    case when t.is_settled then coalesce(
      to_char(t.settled_date, 'YYYY-MM'),
      case when t.payment_method = 'boleto' then to_char(t.boleto_payment_date, 'YYYY-MM') end,
      t.period
    ) end as cash_month
  from transactions t
  left join transaction_splits s on s.transaction_id = t.id
  where t.user_id = $1
), recurring as (
  select r.type::text, 'regular' as origin, r.card_id,
    coalesce(o.account_id, r.account_id) as account_id, r.category_id,
    coalesce(s.person_id, r.person_id) as person_id,
    case when r.type = 'expense' then -1 else 1 end * abs(case when o.is_settled then coalesce(
      (select (a ->> 'amount')::numeric from jsonb_array_elements(o.settled_allocations) a
        where s.id is not null and a ->> 'personId' = s.person_id::text),
      s.amount, o.settled_amount, r.amount
    ) else coalesce(s.amount, r.amount) end) as amount,
    p.period,
    case when coalesce(o.is_settled, r.is_settled) and r.card_id is null
      then coalesce(to_char(o.settled_date, 'YYYY-MM'), p.period) end as cash_month
  from recurring_transaction_rules r
  cross join generate_series(0, 11) n
  cross join lateral (select (r.anchor_date + n * interval '1 month')::date as purchase_date) d
  cross join lateral (
    select case when r.card_id is null then to_char(d.purchase_date, 'YYYY-MM') else (
      select to_char(min(cm.month), 'YYYY-MM') from card_months cm
      where cm.card_id = r.card_id and d.purchase_date <= cm.closing_date
    ) end as period
  ) p
  left join recurring_transaction_splits s on s.recurring_rule_id = r.id
  left join recurring_transaction_occurrences o
    on o.recurring_series_id = r.series_id and o.purchase_date = d.purchase_date
  where r.user_id = $1 and r.status = 'active'
    and d.purchase_date >= r.start_date
    and d.purchase_date <= coalesce(r.end_date, 'infinity')
    and d.purchase_date <= coalesce(r.recurrence_end_date, 'infinity')
), ledger as (
  select e.*, people.role::text as role,
    coalesce(own.exclude_from_balance, card_account.exclude_from_balance, false) as excluded,
    (e.origin = 'refund' and e.type = 'income')
      or (e.origin = 'invoiceAdjustment' and e.amount > 0) as reduction,
    e.origin in ('invoicePayment', 'recordedDebtPayment', 'accountBalanceAdjustment', 'personSettlement')
      or e.type = 'transfer' as neutral
  from (select * from persisted union all select * from recurring) e
  join people on people.id = e.person_id
  left join financial_accounts own on own.id = e.account_id
  left join cards on cards.id = e.card_id
  left join financial_accounts card_account on card_account.id = cards.account_id
)`;

const cents = (amount: number) => Math.round(amount * 100);

/** Adds amounts by key, leaving out what nets to zero so that both sides compare the same keys. */
function sumByKey(entries: Iterable<readonly [string, number]>) {
  const totals = new Map<string, number>();
  for (const [key, amount] of entries) totals.set(key, (totals.get(key) ?? 0) + amount);
  return Object.fromEntries([...totals].filter(([, total]) => total !== 0).sort());
}

const sumValues = (totals: Record<string, number>) =>
  Object.values(totals).reduce((sum, total) => sum + total, 0);

test("statement, dashboard, invoices, accounts and MCP agree with the stored rows", {
  skip: process.env.RECONCILIATION_INTEGRATION_TEST !== "1",
}, async (t) => {
  await withIntegrationDatabase(
    async () => {
      const api = await createTestApiClient();
      const owner = await api.register();
      const { pool } = await import("@openmonetis/db");

      async function create<T = { id: string }>(path: string, body: unknown) {
        return api.data<T>(await api.request(path, owner, "POST", body), 201);
      }
      async function get<T>(path: string) {
        return api.data<T>(await api.request(path, owner));
      }
      /** Rows of [key, cents] taken from the SQL ledger. */
      async function ledger(select: string, ...parameters: string[]) {
        const { rows } = await pool.query<{ key: string; total: number }>(
          `${ledgerSql} ${select}`,
          [owner.id, ...parameters],
        );
        return sumByKey(rows.map((row) => [row.key, row.total] as const));
      }

      const bruno = await create("/people", { name: "Bruno" });
      const health = await create("/categories", { name: "Health", type: "expense" });
      const wallet = await create("/accounts", { name: "Wallet", type: "checking" });
      const savings = await create("/accounts", { name: "Savings", type: "savings" });
      const reserve = await create("/accounts", {
        name: "Reserve",
        type: "savings",
        excludeFromBalance: true,
      });
      const card = { accountId: wallet.id, brand: "visa", limit: 5000 };
      const sameMonthCard = await create("/cards", {
        ...card,
        name: "Closes and falls due in the same month",
        closingDay: 10,
        dueDay: 17,
      });
      const previousMonthCard = await create("/cards", {
        ...card,
        name: "Closes in the previous month",
        closingDay: 28,
        dueDay: 5,
        closingDayPurchasesNextInvoice: true,
      });

      const shares = (admin: number, external: number) => [
        { personId: owner.personId, amount: admin },
        { personId: bruno.id, amount: external },
      ];
      const add = (body: Record<string, unknown>) =>
        create<TransactionOutput>("/transactions", {
          type: "expense",
          paymentMethod: "pix",
          personId: owner.personId,
          categoryId: owner.expenseCategoryId,
          ...body,
        });
      const settleOccurrence = async (
        rule: TransactionOutput,
        purchaseDate: string,
        settledAmount?: number,
      ) =>
        api.data(
          await api.request("/transactions/recurring-occurrences/settlement", owner, "PATCH", {
            recurringRuleId: rule.recurringRuleId,
            purchaseDate,
            isSettled: true,
            settledDate: purchaseDate,
            settledAmount,
          }),
        );

      await api.data(
        await api.request(`/accounts/${wallet.id}/balance-adjustments`, owner, "POST", {
          balance: 1000,
          date: "2024-11-01",
        }),
      );
      const salary = await add({
        type: "income",
        condition: "recurring",
        recurrenceFrequency: "monthly",
        paymentMethod: "bank_transfer",
        name: "Salary",
        amount: 4000,
        purchaseDate: "2024-11-05",
        categoryId: owner.incomeCategoryId,
        accountId: wallet.id,
      });
      for (const date of ["2024-11-05", "2024-12-05", "2025-01-05"]) {
        await settleOccurrence(salary, date);
      }
      const gym = await add({
        condition: "recurring",
        recurrenceFrequency: "monthly",
        recurrenceEndDate: "2025-02-28",
        name: "Divided, on the last day of the month",
        amount: 80,
        categoryId: health.id,
        purchaseDate: "2024-10-31",
        accountId: wallet.id,
        splitShares: shares(50, 30),
      });
      await settleOccurrence(gym, "2024-12-31", 88);
      await add({
        condition: "recurring",
        recurrenceFrequency: "monthly",
        paymentMethod: "credit_card",
        name: "Subscription bought the day after closing",
        amount: 29.9,
        purchaseDate: "2024-11-11",
        cardId: sameMonthCard.id,
      });
      const dinner = await add({
        name: "Divided, paid in the next month",
        amount: 100.01,
        purchaseDate: "2024-11-30",
        accountId: wallet.id,
        isSettled: true,
        settledDate: "2024-12-01",
        splitShares: shares(33.34, 66.67),
      });
      await create(`/transactions/${dinner.recordId}/refunds`, {
        amount: 10.01,
        receivedAt: "2024-12-05",
      });
      await add({
        condition: "installment",
        installmentCount: 3,
        paymentMethod: "credit_card",
        name: "Divided installments bought on the closing day",
        amount: 100,
        purchaseDate: "2024-12-10",
        cardId: sameMonthCard.id,
        splitShares: shares(60, 40),
      });
      const closingDayPurchase = await add({
        paymentMethod: "credit_card",
        name: "Bought on the closing day, billed in the next year",
        amount: 50,
        purchaseDate: "2024-11-28",
        cardId: previousMonthCard.id,
      });
      await create(`/transactions/${closingDayPurchase.recordId}/refunds`, {
        amount: 20,
        receivedAt: "2024-12-15",
        invoicePeriod: "2025-01",
      });
      await api.data(
        await api.request(`/invoices/${previousMonthCard.id}/2025-01/adjustments`, owner, "POST", {
          amount: 28,
          date: "2025-01-03",
          personId: owner.personId,
        }),
      );
      const boleto = await add({
        paymentMethod: "boleto",
        name: "Bill bought in one year and paid in the next",
        amount: 200,
        purchaseDate: "2024-12-20",
        dueDate: "2025-01-10",
        accountId: wallet.id,
      });
      await api.data(
        await api.request("/transactions/settlement", owner, "PATCH", {
          ids: [boleto.recordId],
          isSettled: true,
          settledDate: "2025-01-09",
          settledAmount: 195,
        }),
      );
      await create(`/transactions/${boleto.recordId}/refunds`, {
        amount: 30,
        receivedAt: "2025-02-05",
      });
      const receivedBoleto = await add({
        type: "income",
        paymentMethod: "boleto",
        name: "Bill issued to a customer",
        amount: 500,
        purchaseDate: "2024-11-10",
        dueDate: "2024-12-10",
        categoryId: owner.incomeCategoryId,
        accountId: wallet.id,
      });
      await api.data(
        await api.request("/transactions/settlement", owner, "PATCH", {
          ids: [receivedBoleto.recordId],
          isSettled: true,
          settledDate: "2024-12-12",
        }),
      );
      const rent = await add({
        type: "income",
        condition: "recurring",
        recurrenceFrequency: "monthly",
        recurrenceEndDate: "2025-03-31",
        paymentMethod: "boleto",
        name: "Rent charged by bill",
        amount: 700,
        purchaseDate: "2025-02-10",
        dueDate: "2025-02-10",
        categoryId: owner.incomeCategoryId,
        accountId: wallet.id,
      });
      await settleOccurrence(rent, "2025-02-10");
      for (const [destination, amount, date] of [
        [savings, 150, "2024-12-31"],
        [reserve, 300, "2025-01-15"],
      ] as const) {
        await add({
          type: "transfer",
          paymentMethod: "bank_transfer",
          name: "Transfer",
          amount,
          purchaseDate: date,
          settledDate: date,
          isSettled: true,
          categoryId: undefined,
          sourceAccountId: wallet.id,
          destinationAccountId: destination.id,
        });
      }
      await add({
        name: "Paid from the account left out of the balance",
        amount: 25,
        purchaseDate: "2025-01-20",
        settledDate: "2025-01-20",
        isSettled: true,
        accountId: reserve.id,
      });
      await add({
        name: "Still pending",
        amount: 12.34,
        purchaseDate: "2025-02-03",
        accountId: wallet.id,
        isSettled: false,
      });
      // December is paid in full by both people; January only in part.
      await create(`/invoices/${sameMonthCard.id}/2024-12/payments`, {
        accountId: wallet.id,
        paidAt: "2024-12-17",
        allocations: shares(49.9, 13.34),
      });
      await create(`/invoices/${sameMonthCard.id}/2025-01/payments`, {
        accountId: wallet.id,
        paidAt: "2025-01-17",
        allocations: [{ personId: owner.personId, amount: 10 }],
      });

      const token = await create<CreatedApiTokenOutput>("/api-tokens", {
        name: "Reconciliation",
        permission: "read",
        lifetimeInDays: 30,
      });
      async function mcp(name: string, input: Record<string, unknown>) {
        const response = await api.app.request("http://localhost:7001/mcp", {
          method: "POST",
          headers: {
            authorization: `Bearer ${token.token}`,
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
            "mcp-protocol-version": mcpVersion,
            "mcp-method": "tools/call",
            "mcp-name": name,
          },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name,
              arguments: input,
              _meta: {
                "io.modelcontextprotocol/protocolVersion": mcpVersion,
                "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
                "io.modelcontextprotocol/clientCapabilities": {},
              },
            },
          }),
        });
        const body = await response.json();
        assert.equal(response.status, 200, JSON.stringify(body));
        assert.notEqual(body.result?.isError, true, JSON.stringify(body));
        return body.result.structuredContent;
      }

      await t.test("the scenario adds up to amounts worked out by hand", async () => {
        const december = await get<DashboardSnapshotOutput>("/dashboard/snapshot?period=2024-12");
        // 20.00 installment + 29.90 subscription + 55.00 gym - 3.34 refund.
        assert.equal(december.metrics.expenses.current, 101.56);
        assert.equal(december.metrics.income.current, 4500);
        assert.equal(december.metrics.balance.current, 4398.44);
        const january = await get<DashboardSnapshotOutput>("/dashboard/snapshot?period=2025-01");
        // 20.00 installment + 29.90 subscription + 28.00 other card + 50.00 gym + 195.00 bill. The
        // 25.00 paid from the account left out of the balance count nowhere.
        assert.equal(january.metrics.expenses.current, 322.9);
        assert.equal(january.categoryBreakdown.expensesTotal, 322.9);
        assert.equal(january.accounts.totalBalance, 12860.1);
      });

      await t.test(
        "card purchases are stored in the invoice that the closing day gives",
        async () => {
          const { rows } = await pool.query<{ name: string; stored: string; expected: string }>(
            `${ledgerSql}
          select t.name, t.period as stored, to_char((
            select min(cm.month) from card_months cm
            where cm.card_id = t.card_id and first.purchase_date <= cm.closing_date
          ) + (coalesce(t.current_installment, 1) - 1) * interval '1 month', 'YYYY-MM') as expected
          from transactions t
          join transactions first on first.id = t.id or (
            first.series_id = t.series_id and first.current_installment = 1
          )
          where t.user_id = $1 and t.card_id is not null and t.origin = 'regular'
            and coalesce(first.current_installment, 1) = 1`,
            [owner.id],
          );
          assert.equal(rows.length, 4);
          for (const row of rows) assert.equal(row.stored, row.expected, row.name);
        },
      );

      for (const period of periods) {
        await t.test(`${period}: every reading matches the stored rows`, async () => {
          const snapshot = await get<DashboardSnapshotOutput>(
            `/dashboard/snapshot?period=${period}`,
          );
          const overview = await mcp("get_month_overview", { period });

          // Dashboard and MCP totals: the admin's share, by month.
          const totals = await ledger(
            `select case when reduction or type = 'expense' then 'expenses' else 'income' end as key,
              sum(round(case when reduction or type = 'expense' then -amount else amount end * 100))::int as total
            from ledger
            where period = $2 and role = 'admin' and not neutral and not excluded
            group by 1`,
            period,
          );
          const income = totals.income ?? 0;
          const expenses = totals.expenses ?? 0;
          for (const [reader, metrics] of [
            ["dashboard", snapshot.metrics],
            ["MCP", overview.metrics],
          ] as const) {
            assert.deepEqual(
              {
                income: cents(metrics.income.current),
                expenses: cents(metrics.expenses.current),
                balance: cents(metrics.balance.current),
              },
              { income, expenses, balance: income - expenses },
              `${reader} metrics`,
            );
          }

          const byCategory = await ledger(
            `select category_id::text as key, sum(round(-amount * 100))::int as total
            from ledger
            where period = $2 and role = 'admin' and not neutral and not excluded
              and (reduction or type = 'expense')
            group by 1`,
            period,
          );
          type CategoryTotal = { categoryId: string; amount: number };
          const toEntries = (items: CategoryTotal[], sign = 1) =>
            items.map((item) => [item.categoryId, sign * cents(item.amount)] as const);
          const onScreen = sumByKey(toEntries(snapshot.categoryBreakdown.expenses));
          assert.equal(sumValues(onScreen), sumValues(byCategory), "dashboard categories total");
          // A category left with a credit is not listed: the credit is taken from the others.
          if (Object.values(byCategory).every((total) => total > 0)) {
            assert.deepEqual(onScreen, byCategory, "dashboard categories");
          } else {
            for (const [id, total] of Object.entries(onScreen)) {
              assert.ok(total <= (byCategory[id] ?? 0), "dashboard category above its spending");
            }
          }
          assert.deepEqual(
            sumByKey([
              ...toEntries(overview.expensesByCategory),
              ...toEntries(overview.expenseCreditsByCategory, -1),
            ]),
            byCategory,
            "MCP categories",
          );
          assert.deepEqual(
            sumByKey(
              snapshot.peopleExpenses.items.map((item) => [item.personId, cents(item.amount)]),
            ),
            await ledger(
              `select person_id::text as key, sum(round(-amount * 100))::int as total
              from ledger
              where period = $2 and not neutral and not excluded
                and (reduction or type = 'expense')
              group by 1`,
              period,
            ),
            "people",
          );

          // Statement and MCP search: everyone's share, by period. Merged transfers have no sign.
          const byPersonAndType = await ledger(
            `select person_id || ':' || type as key, sum(round(amount * 100))::int as total
            from ledger where period = $2 and type <> 'transfer' group by 1`,
            period,
          );
          const listing = await get<{ items: TransactionOutput[]; total: number }>(
            `/transactions?period=${period}&pageSize=100`,
          );
          const found = await mcp("search_transactions", { period, pageSize: 50 });
          assert.ok(found.total <= 50, "the scenario must fit in one page");
          assert.deepEqual(
            sumByKey(
              listing.items
                .filter((item) => item.type !== "transfer")
                .map((item) => [
                  `${item.allocation?.personId ?? item.personId}:${item.type}`,
                  cents(item.allocation?.amount ?? item.amount),
                ]),
            ),
            byPersonAndType,
            "statement",
          );
          assert.deepEqual(
            sumByKey(
              found.items
                .filter((item: TransactionOutput) => item.type !== "transfer")
                .map((item: TransactionOutput) => [
                  `${item.personId}:${item.type}`,
                  cents(item.amount),
                ]),
            ),
            byPersonAndType,
            "MCP search",
          );

          // Account balances: the admin's share of what was settled up to the month.
          const balances = await ledger(
            `select account_id::text as key, sum(round(amount * 100))::int as total
            from ledger
            where cash_month <= $2 and role = 'admin' and origin <> 'personSettlement'
              and account_id is not null
            group by 1`,
            period,
          );
          const accounts = await get<AccountOutput[]>(`/accounts?period=${period}`);
          const wallets = await mcp("list_accounts_and_cards", { period });
          for (const [reader, items] of [
            ["accounts", accounts],
            ["MCP accounts", wallets.accounts],
          ] as const) {
            assert.deepEqual(
              sumByKey(
                items.map((item: Pick<AccountOutput, "id" | "summary">) => [
                  item.id,
                  cents(item.summary.balance),
                ]),
              ),
              balances,
              reader,
            );
          }
          const included = (balances[wallet.id] ?? 0) + (balances[savings.id] ?? 0);
          assert.equal(cents(snapshot.accounts.totalBalance), included, "dashboard balance");
          assert.equal(cents(overview.totalAccountBalance), included, "MCP balance");

          // Each account statement explains how its balance changed in the month.
          for (const account of accounts) {
            const statement = await get<{ items: TransactionOutput[] }>(
              `/transactions?period=${period}&view=accountStatement&accountIds=${account.id}&personIds=${owner.personId}&pageSize=100`,
            );
            assert.equal(
              statement.items
                .filter((item) => item.postingDate !== null)
                .reduce((sum, item) => sum + cents(item.allocation?.amount ?? item.amount), 0),
              cents(account.summary.balance) - cents(account.summary.openingBalance),
              `statement of ${account.name}`,
            );
          }

          // Invoices: everyone's purchases, refunds and adjustments of the card.
          const invoiceTotals = await ledger(
            `select card_id::text as key, greatest(0, sum(round(-amount * 100)))::int as total
            from ledger where card_id is not null and period = $2 group by 1`,
            period,
          );
          const paid = await ledger(
            `select card_id::text as key, sum(round(amount * 100))::int as total
            from invoice_payments where user_id = $1 and period = $2 group by 1`,
            period,
          );
          const remaining = sumByKey(
            Object.entries(invoiceTotals).map(([id, total]) => [id, total - (paid[id] ?? 0)]),
          );
          const invoices = await get<DashboardInvoicesOutput>(`/invoices?period=${period}`);
          // The card total caps the sum of the people, so a wrong share only shows up here.
          assert.deepEqual(
            sumByKey(
              invoices.items.flatMap((invoice) =>
                invoice.people.map((person) => [
                  `${invoice.cardId}:${person.personId}`,
                  cents(person.amount),
                ]),
              ),
            ),
            await ledger(
              `select card_id || ':' || person_id as key,
                greatest(0, sum(round(-amount * 100)))::int as total
              from ledger where card_id is not null and period = $2 group by 1`,
              period,
            ),
            "invoice shares",
          );
          const cards = await get<CardOutput[]>(`/cards?period=${period}`);
          const due = await mcp("get_payments_due", { period });
          type Invoice = { amount: number; paidAmount: number; remainingAmount: number };
          const readers: [string, [string, Invoice][]][] = [
            ["invoices", invoices.items.map((item) => [item.cardId, item])],
            ["cards", cards.map((item) => [item.id, item.invoiceSummary])],
            [
              "MCP invoices",
              due.invoices.items.map((item: Invoice & { cardId: string }) => [item.cardId, item]),
            ],
            [
              "MCP cards",
              wallets.cards.map((item: { id: string; invoice: Invoice }) => [
                item.id,
                item.invoice,
              ]),
            ],
          ];
          for (const [reader, items] of readers) {
            const read = (field: keyof Invoice) =>
              sumByKey(items.map(([id, invoice]) => [id, cents(invoice[field])]));
            assert.deepEqual(read("amount"), invoiceTotals, `${reader}: amount`);
            assert.deepEqual(read("paidAmount"), paid, `${reader}: paid`);
            assert.deepEqual(read("remainingAmount"), remaining, `${reader}: remaining`);
          }
        });
      }
    },
    { environment: { MCP_ENABLED: "true" } },
  );
});
