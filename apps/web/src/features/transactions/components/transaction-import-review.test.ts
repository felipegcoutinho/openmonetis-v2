import assert from "node:assert/strict";
import test from "node:test";
import type { CategoryOutput } from "@openmonetis/validators/categories";
import {
  applyImportMatch,
  changeRowType,
  findCategoryByImportedName,
  fitRowToDestination,
  getImportTransferDirection,
  getRowSignedAmount,
} from "./transaction-import-review";
import type { ReviewRow } from "./transaction-import-screen.types";

const reviewRow: ReviewRow = {
  externalId: "row-1",
  purchaseDate: "2026-11-10",
  amount: 250,
  name: "TED poupança",
  type: "expense",
  statementType: "expense",
  categoryName: null,
  suggestedCategoryId: null,
  isDuplicate: false,
  rowKey: "key-1",
  selected: true,
  personId: "person",
  categoryId: "groceries",
  paymentMethod: "pix",
  reconcileTransactionId: "existing",
  transferAccountId: "",
};

test("import matches full category paths and leaves duplicate leaf names for review", () => {
  const root: CategoryOutput = {
    id: "home",
    name: "Casa",
    icon: null,
    type: "expense",
    isSystem: false,
    createdAt: "2026-09-01T00:00:00.000Z",
    updatedAt: "2026-09-01T00:00:00.000Z",
  };
  const categories = [
    root,
    { ...root, id: "home-light", name: "Luz", parentId: "home", parentName: "Casa" },
    { ...root, id: "travel-light", name: "Luz", parentId: "travel", parentName: "Viagem" },
  ];
  const transaction = {
    type: "expense" as const,
    categoryName: "Casa > Luz",
    suggestedCategoryId: null,
  };
  assert.equal(findCategoryByImportedName(categories, transaction), "home-light");
  assert.equal(
    findCategoryByImportedName(categories, { ...transaction, categoryName: "Viagem › Luz" }),
    "travel-light",
  );
  assert.equal(findCategoryByImportedName(categories, { ...transaction, categoryName: "Luz" }), "");
  assert.equal(
    findCategoryByImportedName(categories, { ...transaction, categoryName: "Casa" }),
    "home",
  );
});

test("turning a statement debit into a transfer drops what a transfer cannot carry", () => {
  const categories = [
    { id: "groceries", type: "expense" as const },
    { id: "salary", type: "income" as const },
  ];
  const transfer = changeRowType(reviewRow, "transfer", categories);
  assert.equal(transfer.type, "transfer");
  assert.equal(transfer.categoryId, "");
  assert.equal(transfer.paymentMethod, null);
  assert.equal(transfer.reconcileTransactionId, null);
  assert.equal(getImportTransferDirection(transfer), "outgoing");
  assert.equal(getRowSignedAmount(transfer), -250);

  const back = changeRowType({ ...transfer, transferAccountId: "savings" }, "expense", categories);
  assert.equal(back.transferAccountId, "");
  assert.equal(back.categoryId, "");

  const income = changeRowType(reviewRow, "income", categories);
  assert.equal(income.categoryId, "", "an expense category does not fit an income");
  assert.equal(income.reconcileTransactionId, null, "the match was found for the debit");
  assert.equal(income.paymentMethod, "pix");
  assert.equal(getRowSignedAmount(income), 250);
  assert.equal(changeRowType(reviewRow, "expense", categories), reviewRow);
  assert.equal(getImportTransferDirection({ statementType: "income" }), "incoming");
});

test("a transfer row follows the import destination", () => {
  const transfer = { ...reviewRow, type: "transfer" as const, transferAccountId: "savings" };
  assert.equal(fitRowToDestination(transfer, "account", "checking"), transfer);
  assert.equal(fitRowToDestination(transfer, "account", "savings").transferAccountId, "");
  const onCard = fitRowToDestination(transfer, "card", "card-1");
  assert.equal(onCard.type, "expense");
  assert.equal(onCard.transferAccountId, "");
  assert.equal(fitRowToDestination(reviewRow, "card", "card-1"), reviewRow);
});

test("a match found for the file's type applies only while the row keeps that type", () => {
  const row = { ...reviewRow, reconcileTransactionId: null };
  const match = {
    rowKey: row.rowKey,
    status: "single" as const,
    suggestedTransactionId: "existing",
    candidates: [],
  };
  assert.equal(applyImportMatch(row, match).reconcileTransactionId, "existing");
  const multiple = applyImportMatch(row, { ...match, status: "multiple" });
  assert.equal(multiple.selected, false);
  assert.equal(multiple.reconcileTransactionId, null);
  assert.equal(applyImportMatch(row, undefined), row);

  for (const type of ["income", "transfer"] as const) {
    const changed = { ...row, type };
    assert.equal(applyImportMatch(changed, match), changed, `a row turned into ${type} keeps it`);
    assert.equal(applyImportMatch(changed, { ...match, status: "multiple" }), changed);
  }
});
