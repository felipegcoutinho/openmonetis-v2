import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { withIntegrationDatabase } from "./test-support/integration-database";

test("inbox reconciliation migration resolves processed captures and keeps one capture per transaction", {
  skip: process.env.MIGRATIONS_INTEGRATION_TEST !== "1",
}, async () => {
  const source = new URL("../../../packages/db/drizzle", import.meta.url).pathname;
  const temporary = mkdtempSync(join(tmpdir(), "openmonetis-inbox-migration-"));
  const journal = JSON.parse(readFileSync(join(source, "meta/_journal.json"), "utf8"));
  const lastBefore = journal.entries.findIndex(
    (entry: { tag: string }) => entry.tag === "0036_inbox_reconciliation",
  );
  assert.ok(lastBefore > 0);
  const previous = join(temporary, "previous");
  mkdirSync(join(previous, "meta"), { recursive: true });
  const entries = journal.entries.slice(0, lastBefore);
  writeFileSync(join(previous, "meta/_journal.json"), JSON.stringify({ ...journal, entries }));
  for (const entry of entries)
    copyFileSync(join(source, `${entry.tag}.sql`), join(previous, `${entry.tag}.sql`));
  try {
    await withIntegrationDatabase(
      async () => {
        const { db, pool } = await import("@openmonetis/db");
        const user = randomUUID();
        const person = randomUUID();
        const account = randomUUID();
        const category = randomUUID();
        const transaction = randomUUID();
        await pool.query('insert into "user" (id, name, email) values ($1, $2, $3)', [
          user,
          "Legacy",
          "legacy-inbox@example.test",
        ]);
        await pool.query(
          "insert into people (id, user_id, name, role) values ($1, $2, 'Admin', 'admin')",
          [person, user],
        );
        await pool.query(
          "insert into financial_accounts (id, user_id, name, type) values ($1, $2, 'Account', 'checking')",
          [account, user],
        );
        await pool.query(
          "insert into categories (id, user_id, name, type) values ($1, $2, 'Category', 'expense')",
          [category, user],
        );
        await pool.query(
          "insert into transactions (id, user_id, person_id, type, condition, payment_method, name, amount, purchase_date, period, account_id, category_id, is_settled) values ($1, $2, $3, 'expense', 'single', 'pix', 'Expense', -10.01, '2020-01-10', '2020-01', $4, $5, true)",
          [transaction, user, person, account, category],
        );
        const captures = {
          pending: randomUUID(),
          discarded: randomUUID(),
          orphan: randomUUID(),
          first: randomUUID(),
          later: randomUUID(),
        };
        const insert = `insert into inbox_items (id, user_id, source_app, original_text, notification_timestamp, client_id, payload_fingerprint, status, transaction_id, processed_at, discarded_at) values ($1::uuid, $2, 'app', 'text', '2020-01-10T12:00:00Z', $1::text, 'f', $3, $4, $5, $6)`;
        await pool.query(insert, [captures.pending, user, "pending", null, null, null]);
        await pool.query(insert, [captures.discarded, user, "discarded", null, null, "2020-01-11"]);
        await pool.query(insert, [captures.orphan, user, "processed", null, "2020-01-11", null]);
        await pool.query(insert, [
          captures.first,
          user,
          "processed",
          transaction,
          "2020-01-11",
          null,
        ]);
        await pool.query(insert, [
          captures.later,
          user,
          "processed",
          transaction,
          "2020-01-12",
          null,
        ]);

        await migrate(db, { migrationsFolder: source });

        const rows = Object.fromEntries(
          (
            await pool.query("select id, status, transaction_id, resolution from inbox_items")
          ).rows.map((row) => [row.id, row]),
        );
        assert.deepEqual(
          [captures.pending, captures.discarded].map((id) => rows[id].resolution),
          [null, null],
        );
        assert.deepEqual(
          [captures.orphan, captures.first, captures.later].map((id) => [
            rows[id].status,
            rows[id].resolution,
            rows[id].transaction_id,
          ]),
          [
            ["processed", "created", null],
            ["processed", "created", transaction],
            ["processed", "created", null],
          ],
        );
        assert.equal(
          (await pool.query("select amount from transactions where id=$1", [transaction])).rows[0]
            .amount,
          "-10.01",
        );
      },
      { migrationsFolder: previous },
    );
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});
