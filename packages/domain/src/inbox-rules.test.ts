import assert from "node:assert/strict";
import test from "node:test";
import {
  createInboxRuleDraft,
  type InboxRuleCandidate,
  type InboxRuleDraftInput,
  InboxRuleError,
  type InboxRuleMatchItem,
  inboxRuleMaximumConditions,
  resolveInboxRules,
} from "./inbox-rules";

const item: InboxRuleMatchItem = {
  sourceApp: "com.nu.production",
  sourceAppName: "Nubank",
  originalTitle: "Compra aprovada",
  originalText: "Compra aprovada no IFOOD *RESTAURANTE no valor de R$ 42,90",
  parsedName: "iFood Restaurante",
  parsedAmount: 42.9,
};

function rule(overrides: Partial<InboxRuleCandidate>): InboxRuleCandidate {
  return {
    id: "rule-default",
    name: "Regra padrão",
    priority: 100,
    isActive: true,
    matchMode: "all",
    conditions: [{ field: "originalText", operator: "contains", value: "ifood" }],
    categoryId: null,
    personId: null,
    ...overrides,
  };
}

test("inbox rules match text without case or accent sensitivity", () => {
  const result = resolveInboxRules(item, [
    rule({
      categoryId: "food",
      conditions: [{ field: "originalText", operator: "contains", value: "COMPRA APROVÁDA" }],
    }),
  ]);

  assert.equal(result.categoryId, "food");
  assert.deepEqual(result.appliedRules[0]?.fields, ["categoryId"]);
});

test("inbox rules combine fields from different matching rules", () => {
  const result = resolveInboxRules(item, [
    rule({ id: "person", name: "Nubank", priority: 20, personId: "felipe" }),
    rule({ id: "category", name: "iFood", priority: 10, categoryId: "restaurants" }),
  ]);

  assert.equal(result.categoryId, "restaurants");
  assert.equal(result.personId, "felipe");
  assert.deepEqual(
    result.appliedRules.map((applied) => applied.id),
    ["category", "person"],
  );
});

test("the first matching rule wins independently for each field", () => {
  const result = resolveInboxRules(item, [
    rule({ id: "generic", name: "Genérica", priority: 100, categoryId: "other" }),
    rule({ id: "specific", name: "Específica", priority: 5, categoryId: "restaurants" }),
  ]);

  assert.equal(result.categoryId, "restaurants");
  assert.deepEqual(
    result.appliedRules.map((applied) => applied.id),
    ["specific"],
  );
});

test("all, any and inactive rules are evaluated deterministically", () => {
  const result = resolveInboxRules(item, [
    rule({
      id: "inactive",
      priority: 1,
      isActive: false,
      personId: "inactive-person",
    }),
    rule({
      id: "all-miss",
      priority: 2,
      matchMode: "all",
      conditions: [
        { field: "sourceAppName", operator: "equals", value: "Nubank" },
        { field: "parsedAmount", operator: "greaterThan", value: 100 },
      ],
      personId: "wrong-person",
    }),
    rule({
      id: "any-hit",
      priority: 3,
      matchMode: "any",
      conditions: [
        { field: "sourceAppName", operator: "equals", value: "Outro banco" },
        { field: "parsedAmount", operator: "lessThan", value: 50 },
      ],
      personId: "right-person",
    }),
  ]);

  assert.equal(result.personId, "right-person");
});

test("text conditions support equals, startsWith and endsWith and never match missing fields", () => {
  const matches = (condition: InboxRuleCandidate["conditions"][number], subject = item) =>
    resolveInboxRules(subject, [rule({ categoryId: "hit", conditions: [condition] })]).categoryId;

  assert.equal(
    matches({ field: "parsedName", operator: "equals", value: " IFOOD   restaurante " }),
    "hit",
  );
  assert.equal(matches({ field: "parsedName", operator: "equals", value: "iFood" }), null);
  assert.equal(matches({ field: "originalTitle", operator: "startsWith", value: "compra" }), "hit");
  assert.equal(matches({ field: "originalText", operator: "endsWith", value: "42,90" }), "hit");
  assert.equal(
    matches(
      { field: "sourceAppName", operator: "contains", value: "nu" },
      { ...item, sourceAppName: null },
    ),
    null,
  );
});

test("amount conditions compare in cents and never match without a parsed amount", () => {
  const matches = (
    value: number,
    operator: "equals" | "greaterThan" | "lessThan",
    subject = item,
  ) =>
    resolveInboxRules(subject, [
      rule({ personId: "hit", conditions: [{ field: "parsedAmount", operator, value }] }),
    ]).personId;

  assert.equal(matches(42.9, "equals", { ...item, parsedAmount: 0.1 + 42.8 }), "hit");
  assert.equal(matches(42.89, "greaterThan"), "hit");
  assert.equal(matches(42.9, "greaterThan"), null);
  assert.equal(matches(42.91, "lessThan"), "hit");
  assert.equal(matches(1, "greaterThan", { ...item, parsedAmount: null }), null);
});

test("rules with the same priority are applied by name, then id", () => {
  const result = resolveInboxRules(item, [
    rule({ id: "b", name: "Beta", priority: 1, categoryId: "beta" }),
    rule({ id: "a2", name: "Alfa", priority: 1, categoryId: "alfa-2" }),
    rule({ id: "a1", name: "Alfa", priority: 1, categoryId: "alfa-1" }),
  ]);

  assert.equal(result.categoryId, "alfa-1");
});

test("a rule that fills nothing new is not reported as applied", () => {
  const result = resolveInboxRules(item, [
    rule({ id: "first", priority: 1, categoryId: "food" }),
    rule({ id: "repeat", priority: 2, categoryId: "other" }),
  ]);

  assert.deepEqual(
    result.appliedRules.map((applied) => applied.id),
    ["first"],
  );
  assert.equal(resolveInboxRules(item, []).appliedRules.length, 0);
});

function draft(overrides: Partial<InboxRuleDraftInput> = {}): InboxRuleDraftInput {
  return {
    userId: "user",
    name: "iFood",
    priority: 10,
    isActive: true,
    matchMode: "all",
    conditions: [{ field: "originalText", operator: "contains", value: "ifood" }],
    categoryId: "food",
    personId: null,
    ...overrides,
  };
}

function rejectsWith(code: string) {
  return (error: unknown) => error instanceof InboxRuleError && error.code === code;
}

test("an inbox rule draft normalizes its name, text values and amount", () => {
  const result = createInboxRuleDraft(
    draft({
      name: "  Comida   delivery ",
      conditions: [
        { field: "parsedName", operator: "equals", value: "  iFood   Restaurante " },
        { field: "parsedAmount", operator: "greaterThan", value: 10.005 },
      ],
    }),
  );

  assert.equal(result.name, "Comida delivery");
  assert.deepEqual(result.conditions, [
    { field: "parsedName", operator: "equals", value: "iFood Restaurante" },
    { field: "parsedAmount", operator: "greaterThan", value: 10.01 },
  ]);
});

test("an inbox rule draft accepts the priority limits and a person as its only action", () => {
  assert.equal(createInboxRuleDraft(draft({ priority: 0 })).priority, 0);
  assert.equal(createInboxRuleDraft(draft({ priority: 9_999 })).priority, 9_999);
  assert.equal(createInboxRuleDraft(draft({ categoryId: null, personId: "ana" })).personId, "ana");
});

test("an inbox rule draft rejects invalid names, conditions, actions and priorities", () => {
  const condition = draft().conditions[0] as InboxRuleDraftInput["conditions"][number];
  const cases: Array<[Partial<InboxRuleDraftInput>, string]> = [
    [{ name: "   " }, "inbox_rule_name_blank"],
    [{ conditions: [] }, "inbox_rule_conditions_required"],
    [
      { conditions: Array.from({ length: inboxRuleMaximumConditions + 1 }, () => condition) },
      "inbox_rule_too_many_conditions",
    ],
    [{ categoryId: null, personId: null }, "inbox_rule_actions_required"],
    [{ priority: -1 }, "inbox_rule_invalid_priority"],
    [{ priority: 10_000 }, "inbox_rule_invalid_priority"],
    [{ priority: 1.5 }, "inbox_rule_invalid_priority"],
    [
      { conditions: [{ field: "originalText", operator: "contains", value: "  " }] },
      "inbox_rule_invalid_condition",
    ],
    [
      { conditions: [{ field: "originalText", operator: "contains", value: "\u0301 \u0303" }] },
      "inbox_rule_invalid_condition",
    ],
    [
      { conditions: [{ field: "parsedAmount", operator: "equals", value: 0 }] },
      "inbox_rule_invalid_condition",
    ],
    [
      { conditions: [{ field: "parsedAmount", operator: "equals", value: Number.NaN }] },
      "inbox_rule_invalid_condition",
    ],
  ];

  for (const [overrides, code] of cases) {
    assert.throws(() => createInboxRuleDraft(draft(overrides)), rejectsWith(code), code);
  }
});
