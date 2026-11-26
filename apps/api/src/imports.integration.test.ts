import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import type {
  TransactionImportMatchesOutput,
  TransactionImportPreview,
  TransactionImportResult,
} from "@openmonetis/validators/transactions";
import ExcelJS from "exceljs";
import { createTestApiClient } from "./test-support/api-client";
import { withIntegrationDatabase } from "./test-support/integration-database";

const ofx = `OFXHEADER:100\nDATA:OFXSGML\n\n<OFX><SIGNONMSGSRSV1><SONRS><FI><ORG>Test Bank</ORG><FID>123</FID></FI></SONRS></SIGNONMSGSRSV1><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKACCTFROM><BANKID>123</BANKID><ACCTID>456</ACCTID></BANKACCTFROM><BANKTRANLIST><DTSTART>20200101000000</DTSTART><DTEND>20200131000000</DTEND><STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20200110120000[-3:BRT]</DTPOSTED><TRNAMT>-10.01</TRNAMT><FITID>purchase-1</FITID><MEMO>Mercado &amp; Cia</MEMO></STMTTRN><STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20200111</DTPOSTED><TRNAMT>100.35</TRNAMT><FITID>income-1</FITID><MEMO>Income</MEMO></STMTTRN></BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

test("OFX and spreadsheet imports persist reviewed data, deduplicate and undo owned batches", {
  skip: process.env.IMPORTS_INTEGRATION_TEST !== "1",
}, async (t) => {
  await withIntegrationDatabase(async () => {
    const api = await createTestApiClient();
    const owner = await api.register();
    const stranger = await api.register();
    const { db, transactions } = await import("@openmonetis/db");
    const { eq } = await import("drizzle-orm");
    async function apiResponse() {
      return api.request("/transactions/imports/preview", owner, "POST", {
        fileName: "statement.ofx",
        contentBase64: Buffer.from(ofx).toString("base64"),
      });
    }
    async function readPreview() {
      return api.data<TransactionImportPreview>(await apiResponse());
    }
    const account = await api.account(owner);
    const foreign = await api.account(stranger);
    const parsed = await readPreview();
    const input = {
      sourceFingerprint: parsed.sourceFingerprint,
      destinationType: "account",
      destinationId: account.id,
      paymentMethod: "pix",
      rows: parsed.transactions.map((row) => ({
        externalId: row.externalId,
        name: row.name,
        amount: row.amount,
        type: row.type,
        purchaseDate: row.purchaseDate,
        personId: owner.personId,
        categoryId: row.type === "expense" ? owner.expenseCategoryId : owner.incomeCategoryId,
      })),
    };
    await t.test(
      "OFX preview preserves identifiers, signed transaction types, decoded text and calendar dates",
      async () => {
        assert.equal(parsed.sourceName, "Test Bank");
        assert.equal(parsed.accountNumber, "456");
        assert.deepEqual(
          parsed.transactions.map((row) => [
            row.externalId,
            row.type,
            row.amount,
            row.purchaseDate,
          ]),
          [
            ["purchase-1", "expense", 10.01, "2020-01-10"],
            ["income-1", "income", 100.35, "2020-01-11"],
          ],
        );
        assert.equal(parsed.transactions[0].name, "Mercado & Cia");
        assert.ok(parsed.transactions.every((row) => !row.isDuplicate));
      },
    );
    await t.test(
      "real Excel bytes support Brazilian amounts, Date cells and valid rows beside invalid rows",
      async () => {
        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet("Extrato");
        sheet.addRow(["Data", "Descrição", "Valor", "Tipo", "Categoria"]);
        sheet.addRow([
          new Date("2020-01-10T00:00:00Z"),
          "Compra",
          "-1.234,56",
          "despesa",
          "Mercado",
        ]);
        sheet.addRow(["11/01/2020", "Receita", "100,35", "receita", "Salário"]);
        sheet.addRow(["invalid", "Broken", 10, "despesa", ""]);
        const output = await api.data<TransactionImportPreview>(
          await api.request("/transactions/imports/preview", owner, "POST", {
            fileName: "statement.xlsx",
            contentBase64: Buffer.from(await workbook.xlsx.writeBuffer()).toString("base64"),
          }),
        );
        assert.deepEqual(
          output.transactions.map((row) => [row.purchaseDate, row.type, row.amount]),
          [
            ["2020-01-10", "expense", 1234.56],
            ["2020-01-11", "income", 100.35],
          ],
        );
      },
    );
    await t.test(
      "repeated and concurrent imports deduplicate per user and update the preview",
      async () => {
        const responses = await Promise.all([
          api.request("/transactions/imports", owner, "POST", input),
          api.request("/transactions/imports", owner, "POST", input),
        ]);
        const results = await Promise.all(
          responses.map((response) => api.data<TransactionImportResult>(response, 201)),
        );
        assert.equal(
          results.reduce((total, row) => total + row.imported, 0),
          2,
        );
        assert.equal(
          results.reduce((total, row) => total + row.skipped, 0),
          2,
        );
        assert.ok((await readPreview()).transactions.every((row) => row.isDuplicate));
        const rows = await db
          .select()
          .from(transactions)
          .where(eq(transactions.accountId, account.id));
        assert.deepEqual(rows.map((row) => row.amount).sort(), ["-10.01", "100.35"]);
        const other = {
          ...input,
          destinationId: foreign.id,
          rows: input.rows.map((row) => ({
            ...row,
            personId: stranger.personId,
            categoryId:
              row.type === "expense" ? stranger.expenseCategoryId : stranger.incomeCategoryId,
          })),
        };
        assert.equal(
          (
            await api.data<TransactionImportResult>(
              await api.request("/transactions/imports", stranger, "POST", other),
              201,
            )
          ).imported,
          2,
        );
      },
    );
    await t.test(
      "foreign destination, person and category reject the whole batch before writing",
      async () => {
        const before = await db.select().from(transactions);
        for (const patch of [
          { destinationId: foreign.id },
          { rows: [{ ...input.rows[0], externalId: randomUUID(), personId: stranger.personId }] },
          {
            rows: [
              {
                ...input.rows[0],
                externalId: randomUUID(),
                categoryId: stranger.expenseCategoryId,
              },
            ],
          },
        ])
          await api.error(
            await api.request("/transactions/imports", owner, "POST", { ...input, ...patch }),
            404,
          );
        assert.deepEqual(await db.select().from(transactions), before);
      },
    );
    await t.test(
      "undo cannot remove a foreign batch and removes only the requested owned batch",
      async () => {
        const result = await api.data<TransactionImportResult>(
          await api.request("/transactions/imports", owner, "POST", {
            ...input,
            rows: input.rows.map((row) => ({ ...row, externalId: randomUUID() })),
          }),
          201,
        );
        await api.error(
          await api.request(`/transactions/imports/${result.batchId}`, stranger, "DELETE"),
          404,
          "IMPORT_BATCH_NOT_FOUND",
        );
        assert.equal(
          (
            await db
              .select()
              .from(transactions)
              .where(eq(transactions.importBatchId, result.batchId))
          ).length,
          2,
        );
        const undo = await api.data<{ deleted: number }>(
          await api.request(`/transactions/imports/${result.batchId}`, owner, "DELETE"),
        );
        assert.equal(undo.deleted, 2);
        assert.equal(
          (await db.select().from(transactions).where(eq(transactions.accountId, account.id)))
            .length,
          2,
        );
        assert.equal(
          (await db.select().from(transactions).where(eq(transactions.accountId, foreign.id)))
            .length,
          2,
        );
      },
    );
    await t.test(
      "a statement row marked as a transfer creates both legs and undo removes them",
      async () => {
        const { and } = await import("drizzle-orm");
        const statementAccount = await api.account(owner);
        const savings = await api.account(owner);
        const transferInput = {
          sourceFingerprint: "c".repeat(64),
          destinationType: "account",
          destinationId: statementAccount.id,
          paymentMethod: "pix",
          rows: [
            {
              externalId: "to-savings",
              name: "TED para poupança",
              amount: 250.55,
              type: "transfer",
              transferDirection: "outgoing",
              transferAccountId: savings.id,
              purchaseDate: "2020-02-03",
              personId: owner.personId,
            },
            {
              externalId: "from-savings",
              name: "Resgate poupança",
              amount: 40,
              type: "transfer",
              transferDirection: "incoming",
              transferAccountId: savings.id,
              purchaseDate: "2020-02-04",
              personId: owner.personId,
            },
          ],
        };
        for (const [change, status] of [
          [{ transferAccountId: foreign.id }, 404],
          [{ transferAccountId: statementAccount.id }, 400],
          [{ categoryId: owner.expenseCategoryId }, 400],
          [{ transferDirection: undefined }, 400],
          [{ resolution: "reconcile", reconcileTransactionId: randomUUID() }, 400],
        ] as const) {
          await api.error(
            await api.request("/transactions/imports", owner, "POST", {
              ...transferInput,
              rows: [{ ...transferInput.rows[0], ...change }],
            }),
            status,
          );
        }
        const result = await api.data<TransactionImportResult>(
          await api.request("/transactions/imports", owner, "POST", transferInput),
          201,
        );
        assert.equal(result.imported, 2);
        const legs = await db
          .select()
          .from(transactions)
          .where(eq(transactions.importBatchId, result.batchId));
        assert.equal(legs.length, 4);
        const byRow = (externalName: string) =>
          legs
            .filter((leg) => leg.name === externalName)
            .map((leg) => [leg.accountId, leg.amount, leg.type, leg.isSettled])
            .sort();
        assert.deepEqual(
          byRow("TED para poupança"),
          [
            [savings.id, "250.55", "transfer", true],
            [statementAccount.id, "-250.55", "transfer", true],
          ].sort(),
        );
        assert.deepEqual(
          byRow("Resgate poupança"),
          [
            [savings.id, "-40.00", "transfer", true],
            [statementAccount.id, "40.00", "transfer", true],
          ].sort(),
        );
        assert.equal(new Set(legs.map((leg) => leg.transferId)).size, 2, "one pair per row");

        // Sending the same rows again creates nothing: the statement's leg is recognised.
        const again = await api.data<TransactionImportResult>(
          await api.request("/transactions/imports", owner, "POST", transferInput),
          201,
        );
        assert.deepEqual([again.imported, again.skipped], [0, 2]);

        const undo = await api.data<{ deleted: number; unlinked: number }>(
          await api.request(`/transactions/imports/${result.batchId}`, owner, "DELETE"),
        );
        assert.equal(undo.deleted, 4);
        assert.deepEqual(
          await db
            .select()
            .from(transactions)
            .where(and(eq(transactions.userId, owner.id), eq(transactions.accountId, savings.id))),
          [],
          "no lone leg is left in the other account",
        );
      },
    );

    await t.test(
      "reconciling settles a pending transaction with the statement and undo restores it",
      async () => {
        const { transactionImportReconciliations } = await import("@openmonetis/db");
        const target = await api.account(owner);
        const pending = await api.data<{ recordId: string }>(
          await api.request("/transactions", owner, "POST", {
            type: "expense",
            paymentMethod: "boleto",
            name: "Conta de luz",
            amount: 100,
            purchaseDate: "2020-01-08",
            personId: owner.personId,
            categoryId: owner.expenseCategoryId,
            accountId: target.id,
          }),
          201,
        );
        const statementRow = {
          externalId: "light-bill",
          name: "PAGAMENTO CONTA DE LUZ",
          amount: 103.5,
          type: "expense",
          purchaseDate: "2020-01-10",
        };
        const matches = await api.data<TransactionImportMatchesOutput>(
          await api.request("/transactions/imports/matches", owner, "POST", {
            destinationType: "account",
            destinationId: target.id,
            rows: [{ rowKey: "light", ...statementRow, amount: 100 }],
          }),
        );
        assert.equal(matches.rows[0]?.suggestedTransactionId, pending.recordId);
        await api.error(
          await api.request("/transactions/imports/matches", stranger, "POST", {
            destinationType: "account",
            destinationId: target.id,
            rows: [{ rowKey: "light", ...statementRow }],
          }),
          404,
        );

        const reconcileInput = {
          sourceFingerprint: "b".repeat(64),
          destinationType: "account",
          destinationId: target.id,
          paymentMethod: "pix",
          rows: [
            {
              ...statementRow,
              amount: 100,
              resolution: "reconcile",
              reconcileTransactionId: pending.recordId,
            },
          ],
        };
        const responses = await Promise.all([
          api.request("/transactions/imports", owner, "POST", reconcileInput),
          api.request("/transactions/imports", owner, "POST", reconcileInput),
        ]);
        const statuses = responses.map((response) => response.status).sort();
        assert.deepEqual(statuses, [201, 409], "a transaction is reconciled by a single batch");
        const created = responses.find((response) => response.status === 201) as Response;
        const result = await api.data<TransactionImportResult>(created, 201);
        assert.deepEqual([result.imported, result.reconciled, result.settled], [0, 1, 1]);

        const [settled] = await db
          .select()
          .from(transactions)
          .where(eq(transactions.id, pending.recordId));
        assert.equal(settled?.isSettled, true);
        assert.equal(settled?.amount, "-100.00", "the expected amount is preserved");
        assert.equal(settled?.settledDate?.toISOString().slice(0, 10), "2020-01-10");
        assert.equal(
          (await db.select().from(transactions).where(eq(transactions.accountId, target.id)))
            .length,
          1,
          "no duplicate transaction was created",
        );

        const again = await api.data<TransactionImportMatchesOutput>(
          await api.request("/transactions/imports/matches", owner, "POST", {
            destinationType: "account",
            destinationId: target.id,
            rows: [{ rowKey: "light", ...statementRow, amount: 100 }],
          }),
        );
        assert.deepEqual(again.rows[0]?.candidates, [], "a reconciled transaction is not offered");

        const undo = await api.data<{ deleted: number; unlinked: number }>(
          await api.request(`/transactions/imports/${result.batchId}`, owner, "DELETE"),
        );
        assert.deepEqual([undo.deleted, undo.unlinked], [0, 1]);
        const [restored] = await db
          .select()
          .from(transactions)
          .where(eq(transactions.id, pending.recordId));
        assert.equal(restored?.isSettled, false);
        assert.equal(restored?.settledDate, null);
        assert.equal(restored?.amount, "-100.00");
        assert.deepEqual(
          await db
            .select()
            .from(transactionImportReconciliations)
            .where(eq(transactionImportReconciliations.transactionId, pending.recordId)),
          [],
        );
      },
    );
    await t.test(
      "unsupported, corrupt and empty files return controlled errors without writes",
      async () => {
        const before = await db.select().from(transactions);
        for (const fileName of ["statement.exe", "statement.ofx", "statement.xlsx"])
          await api.error(
            await api.request("/transactions/imports/preview", owner, "POST", {
              fileName,
              contentBase64: Buffer.from("not a statement").toString("base64"),
            }),
            400,
          );
        await api.error(
          await api.request("/transactions/imports", owner, "POST", { ...input, rows: [] }),
          400,
        );
        assert.deepEqual(await db.select().from(transactions), before);
      },
    );
  });
});
