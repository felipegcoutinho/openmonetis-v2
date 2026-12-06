import assert from "node:assert/strict";
import test from "node:test";
import {
  formatBudgetRulePercentage,
  formatBudgetRulePeriodLong,
  formatBudgetRuleRuleTitle,
  getBudgetBucketProgressWidth,
  getBudgetBucketStatusLabel,
} from "./budget-rule.presentation";

test("formats percentages, periods, rule title and progress width safely", () => {
  assert.equal(
    formatBudgetRuleRuleTitle({ needsPercentage: 50, wantsPercentage: 30, savingsPercentage: 20 }),
    "50/30/20",
  );
  assert.equal(formatBudgetRulePercentage(null), "—");
  assert.equal(formatBudgetRulePercentage(-0), "0%");
  assert.equal(formatBudgetRulePercentage(-0.01), "0%");
  assert.equal(formatBudgetRulePercentage(48.5), "48,5%");
  assert.equal(formatBudgetRulePeriodLong("2026-10"), "outubro de 2026");
  assert.equal(formatBudgetRulePeriodLong("invalid"), "invalid");
  assert.equal(getBudgetBucketProgressWidth(25, 50), 50);
  assert.equal(getBudgetBucketProgressWidth(70, 50), 100);
  assert.equal(getBudgetBucketProgressWidth(null, 50), 0);
  assert.equal(getBudgetBucketProgressWidth(Number.NaN, 50), 0);
  assert.equal(getBudgetBucketProgressWidth(25, Number.NaN), 0);
});

test("returns direction-aware labels for spending limits vs savings goal", () => {
  assert.equal(getBudgetBucketStatusLabel("needs", "overTarget"), "Acima do ideal");
  assert.equal(getBudgetBucketStatusLabel("wants", "onTrack"), "Dentro do ideal");
  assert.equal(getBudgetBucketStatusLabel("savings", "onTrack"), "Meta atingida");
  assert.equal(getBudgetBucketStatusLabel("savings", "underTarget"), "Abaixo da meta");
  assert.equal(getBudgetBucketStatusLabel("savings", "noIncome"), "Sem receita no mês");
});
