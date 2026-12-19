import assert from "node:assert/strict";
import test from "node:test";
import { createMcpService, type McpServiceDependencies } from "./mcp.service";

const ownerId = "1ddfd4b7-939e-4890-8842-c5c40faaf4c0";
const friendId = "d444b7d4-ca96-48a3-8fe2-50e1f5686c25";
const purchaseId = "4c99d40c-51d6-40f4-a84d-cce9e719f0d2";

function entry(overrides: Record<string, unknown>) {
  return {
    id: purchaseId,
    type: "expense",
    origin: "regular",
    name: "Passagem",
    amount: -428.1,
    purchaseDate: "2026-09-11",
    period: "2027-01",
    dueDate: null,
    isSettled: null,
    paymentMethod: "credit_card",
    condition: "single",
    currentInstallment: null,
    installmentCount: null,
    recurrenceFrequency: null,
    categoryId: null,
    categoryName: null,
    personId: ownerId,
    personName: "Ana",
    accountId: null,
    accountName: null,
    cardId: null,
    cardName: null,
    sourceAccountName: null,
    destinationAccountName: null,
    tagIds: [],
    isDivided: false,
    refundedAmount: 0,
    allocation: null,
    ...overrides,
  };
}

function serviceListing(items: ReturnType<typeof entry>[]) {
  const transactions = {
    listTransactionEntries: async () => ({ items, total: 2, page: 1, pageSize: 20 }),
  } as unknown as McpServiceDependencies["transactions"];
  return createMcpService({ transactions } as McpServiceDependencies);
}

test("a divided purchase lists each person's share, adding up to the purchase", async () => {
  const share = (personId: string, personName: string) =>
    entry({
      id: `${purchaseId}:${personId}`,
      isDivided: true,
      allocation: { personId, personName, personAvatarUrl: null, amount: -214.05 },
    });
  const service = serviceListing([
    share(ownerId, "Ana"),
    share(friendId, "Eduardo Lima"),
    entry({ id: "ea63eca1-5022-413c-bf51-16838d884e7c", name: "iFood", amount: -98.5 }),
  ]);

  const { items, total } = await service.searchTransactions("user", { page: 1, pageSize: 20 });

  assert.equal(total, 2);
  assert.deepEqual(
    items.map((item) => [item.personId, item.personName, item.amount, item.purchaseAmount]),
    [
      [ownerId, "Ana", -214.05, -428.1],
      [friendId, "Eduardo Lima", -214.05, -428.1],
      [ownerId, "Ana", -98.5, -98.5],
    ],
  );
  assert.equal(
    items.reduce((sum, item) => sum + Math.round(item.amount * 100), 0),
    -(428.1 + 98.5) * 100,
  );
  assert.doesNotMatch(JSON.stringify(items), /allocation|AvatarUrl/);
});
