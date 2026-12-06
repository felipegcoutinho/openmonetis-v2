import type {
  BudgetBucket,
  BudgetRuleBucketStatus,
  BudgetRuleTargets,
} from "@openmonetis/domain/budget-rule";
import { formatDateInBrazil, periodToSafeInstant } from "@openmonetis/shared/date-time";
import { ApiClientError } from "../../lib/api-client";

export type BudgetBucketMetadata = {
  bucket: BudgetBucket;
  label: string;
  shortLabel: string;
  defaultPercentage: number;
  colorToken: string;
  indicatorClassName: string;
  summary: string;
  description: string;
  examples: string;
  ruleDirection: "limit" | "goal";
};

/**
 * Semantic theme tokens and PT-BR educational copy for each pillar of the 50/30/20 rule.
 * Colors follow theme CSS variables so every light/dark palette stays harmonious.
 */
export const budgetBucketMeta: Record<BudgetBucket, BudgetBucketMetadata> = {
  needs: {
    bucket: "needs",
    label: "Essenciais",
    shortLabel: "Essencial",
    defaultPercentage: 50,
    colorToken: "var(--chart-2)",
    indicatorClassName: "bg-(--chart-2)",
    summary: "Contas e necessidades indispensáveis do mês",
    description:
      "Tudo o que é obrigatório para manter sua rotina funcionando com tranquilidade. O ideal é manter esses gastos abaixo do percentual definido.",
    examples: "Moradia, mercado, luz, água, internet, saúde, transporte e educação.",
    ruleDirection: "limit",
  },
  wants: {
    bucket: "wants",
    label: "Desejos",
    shortLabel: "Desejo",
    defaultPercentage: 30,
    colorToken: "var(--budget-rule-wants)",
    indicatorClassName: "bg-(--budget-rule-wants)",
    summary: "Estilo de vida, lazer e escolhas opcionais",
    description:
      "Gastos que trazem conforto e diversão, mas que você pode reduzir ou pausar quando precisar ajustar o orçamento.",
    examples: "Restaurantes, delivery, assinaturas, viagens, lazer, roupas e presentes.",
    ruleDirection: "limit",
  },
  savings: {
    bucket: "savings",
    label: "Poupança",
    shortLabel: "Poupança",
    defaultPercentage: 20,
    colorToken: "var(--success)",
    indicatorClassName: "bg-success",
    summary: "Investimentos, reservas e quitação de dívidas",
    description:
      "Soma apenas o que você marcar explicitamente como Poupança (aportes, transferências para reservas/investimentos ou pagamento de dívidas). O objetivo é atingir ou superar a meta.",
    examples: "Transferências para reserva, investimentos, metas de longo prazo e dívidas.",
    ruleDirection: "goal",
  },
};

export const budgetBucketOptions: readonly BudgetBucketMetadata[] = [
  budgetBucketMeta.needs,
  budgetBucketMeta.wants,
  budgetBucketMeta.savings,
];

export function formatBudgetRuleRuleTitle(targets: BudgetRuleTargets) {
  return `${targets.needsPercentage}/${targets.wantsPercentage}/${targets.savingsPercentage}`;
}

export function formatBudgetRulePercentage(value: number | null) {
  if (value === null || !Number.isFinite(value)) return "—";
  const rounded = Math.round(value * 10) / 10;
  const safeValue = Object.is(rounded, -0) ? 0 : rounded;
  return `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(safeValue)}%`;
}

export function formatBudgetRulePeriodShort(period: string) {
  const match = /^([1-9]\d{3})-(0[1-9]|1[0-2])$/.exec(period);
  if (!match) return period;
  return formatDateInBrazil(periodToSafeInstant(period), { month: "short" })
    .replace(".", "")
    .toLocaleLowerCase("pt-BR");
}

export function formatBudgetRulePeriodLong(period: string) {
  const match = /^([1-9]\d{3})-(0[1-9]|1[0-2])$/.exec(period);
  if (!match) return period;
  return formatDateInBrazil(periodToSafeInstant(period), { month: "long", year: "numeric" });
}

export function getBudgetBucketStatusLabel(
  bucket: BudgetBucket,
  status: BudgetRuleBucketStatus,
): string {
  if (status === "noIncome") return "Sem receita no mês";
  if (bucket === "savings") {
    if (status === "onTrack") return "Meta atingida";
    if (status === "nearTarget") return "Quase na meta";
    return "Abaixo da meta";
  }
  if (status === "overTarget") return "Acima do ideal";
  if (status === "nearTarget") return "Perto do limite";
  return "Dentro do ideal";
}

export function getBudgetBucketStatusToneClassName(
  bucket: BudgetBucket,
  status: BudgetRuleBucketStatus,
): string {
  if (status === "noIncome") return "text-muted-foreground";
  if (bucket === "savings") {
    if (status === "onTrack") return "text-success";
    if (status === "nearTarget") return "text-warning";
    return "text-destructive";
  }
  if (status === "overTarget") return "text-destructive";
  if (status === "nearTarget") return "text-warning";
  return "text-success";
}

export function getBudgetBucketProgressWidth(
  actualPercentage: number | null,
  targetPercentage: number,
) {
  if (actualPercentage === null || !Number.isFinite(actualPercentage) || actualPercentage <= 0) {
    return 0;
  }
  if (!Number.isFinite(targetPercentage)) return 0;
  if (targetPercentage <= 0) return 100;
  const width = Math.min(100, Math.round((actualPercentage / targetPercentage) * 1000) / 10);
  return Object.is(width, -0) ? 0 : width;
}

export function getBudgetRuleMutationErrorMessage(error: unknown) {
  if (error instanceof ApiClientError) {
    if (error.code === "invalid_budget_rule_targets") {
      return "Os três percentuais precisam somar exatamente 100%.";
    }
    if (error.code === "budget_rule_target_unsupported") {
      return "Esse tipo de lançamento não pode receber classificação da regra 50/30/20.";
    }
  }
  return "Não foi possível salvar a alteração. Tente novamente.";
}

export function formatBudgetRuleCount(count: number) {
  return `${count} ${count === 1 ? "lançamento" : "lançamentos"}`;
}
