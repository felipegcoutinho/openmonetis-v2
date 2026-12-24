import type { BudgetBucket } from "@openmonetis/domain/budget-rule";
import type { BudgetRuleItemOutput } from "@openmonetis/validators/budget-rule";
import {
  ArrowLeftRight,
  CheckCircle2,
  Lightbulb,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { type RefObject, useDeferredValue, useState } from "react";
import { MoneyValue } from "@/components/money-value";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EstablishmentLogo } from "@/features/establishments/components/establishment-logo";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import {
  useApplyBudgetRuleSuggestionsMutation,
  useClassifyBudgetRuleItemMutation,
} from "../budget-rule.mutations";
import {
  budgetBucketMeta,
  formatBudgetRuleCount,
  getBudgetRuleMutationErrorMessage,
} from "../budget-rule.presentation";
import { BudgetBucketSelector } from "./budget-bucket-selector";

export type BudgetRuleItemFilter = "unclassified" | "all" | "income" | BudgetBucket;

function formatCompactDate(isoDate: string) {
  const [, month, day] = isoDate.split("-");
  return day && month ? `${day}/${month}` : isoDate;
}

function normalizeSearchText(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

/**
 * Interactive triage and drill-down list for the selected month.
 * Lets the user classify or unclassify any eligible expense/transfer in one click,
 * filter by text, or apply explicit non-binding suggestions in batch.
 */
export function BudgetRuleItemsPanel({
  items,
  activeFilter,
  onFilterChange,
  panelRef,
}: {
  items: BudgetRuleItemOutput[];
  activeFilter: BudgetRuleItemFilter;
  onFilterChange: (filter: BudgetRuleItemFilter) => void;
  panelRef?: RefObject<HTMLElement | null>;
}) {
  const classifyMutation = useClassifyBudgetRuleItemMutation();
  const applySuggestionsMutation = useApplyBudgetRuleSuggestionsMutation();
  const [pendingItemId, setPendingItemId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearch = useDeferredValue(searchQuery);
  const normalizedQuery = normalizeSearchText(deferredSearch);

  const counts = {
    unclassified: items.filter((item) => item.type !== "income" && item.budgetBucket === null)
      .length,
    all: items.length,
    needs: items.filter((item) => item.budgetBucket === "needs").length,
    wants: items.filter((item) => item.budgetBucket === "wants").length,
    savings: items.filter((item) => item.budgetBucket === "savings").length,
    income: items.filter((item) => item.type === "income").length,
  };

  const tabItems = items.filter((item) => {
    if (activeFilter === "all") return true;
    if (activeFilter === "income") return item.type === "income";
    if (activeFilter === "unclassified")
      return item.type !== "income" && item.budgetBucket === null;
    return item.budgetBucket === activeFilter;
  });

  const filteredItems = normalizedQuery
    ? tabItems.filter((item) => {
        const haystack = normalizeSearchText(`${item.name} ${item.categoryName ?? ""}`);
        return haystack.includes(normalizedQuery);
      })
    : tabItems;

  const suggestedItemsInView = filteredItems.filter(
    (item) =>
      item.editable &&
      item.targetKind !== "pendingDebt" &&
      item.budgetBucket === null &&
      item.suggestedBucket !== null,
  );
  const isApplyingBatch = applySuggestionsMutation.isPending;

  async function handleClassify(item: BudgetRuleItemOutput, next: BudgetBucket | null) {
    if (!item.editable || item.targetKind === "pendingDebt") return;
    setPendingItemId(item.id);
    try {
      await classifyMutation.mutateAsync({
        targetKind: item.targetKind,
        targetId: item.targetId,
        budgetBucket: next,
      });
      toast.success(
        next ? `Marcado como ${budgetBucketMeta[next].label}` : "Classificação removida",
        {
          description:
            item.condition === "installment"
              ? `${item.name} — aplicado a todas as parcelas.`
              : item.condition === "recurring"
                ? `${item.name} — aplicado à recorrência.`
                : item.name,
        },
      );
    } catch (error) {
      toast.error("Não foi possível atualizar a classificação", {
        description: getBudgetRuleMutationErrorMessage(error),
      });
    } finally {
      setPendingItemId(null);
    }
  }

  async function handleApplySuggestions() {
    if (suggestedItemsInView.length === 0) return;
    try {
      const appliedCount = await applySuggestionsMutation.mutateAsync(suggestedItemsInView);
      toast.success(
        appliedCount === 1 ? "1 sugestão aplicada" : `${appliedCount} sugestões aplicadas`,
        {
          description: "Você pode ajustar ou limpar qualquer lançamento quando quiser.",
        },
      );
    } catch (error) {
      toast.error("Não foi possível aplicar as sugestões", {
        description: getBudgetRuleMutationErrorMessage(error),
      });
    }
  }

  return (
    <section
      aria-label="Lançamentos da regra 50/30/20"
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3.5 rounded-2xl border bg-card p-3.5 sm:gap-4 sm:p-5"
      ref={panelRef}
    >
      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="font-semibold text-base text-balance">
            Classificação rápida de lançamentos
          </h2>
          <p className="text-pretty text-muted-foreground text-xs">
            Selecione um pilar para classificar ou toque novamente no ativo para limpar. A marcação
            é sempre opcional.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
          {suggestedItemsInView.length > 0 ? (
            <Button
              disabled={isApplyingBatch || pendingItemId !== null}
              onClick={() => void handleApplySuggestions()}
              size="sm"
              type="button"
              variant="outline"
            >
              <Sparkles aria-hidden="true" className="size-3.5" />
              <span className="tabular-nums">
                {isApplyingBatch
                  ? "Aplicando…"
                  : `Aplicar ${suggestedItemsInView.length} ${suggestedItemsInView.length === 1 ? "sugestão" : "sugestões"}`}
              </span>
            </Button>
          ) : null}
          <span className="shrink-0 text-muted-foreground text-xs tabular-nums">
            {formatBudgetRuleCount(filteredItems.length)} nesta aba
          </span>
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="scroll-fade-x -mx-3.5 min-w-0 max-w-full snap-x overflow-x-auto px-3.5 scrollbar-none sm:mx-0 sm:px-0 lg:shrink-0 [&::-webkit-scrollbar]:hidden [&_[data-slot=tabs-trigger]]:snap-start">
          <Tabs
            onValueChange={(value) => onFilterChange(value as BudgetRuleItemFilter)}
            value={activeFilter}
          >
            <TabsList aria-label="Filtrar lançamentos por pilar">
              <TabsTrigger value="unclassified">
                Sem marcação{" "}
                <span className="ml-1 text-muted-foreground tabular-nums">
                  ({counts.unclassified})
                </span>
              </TabsTrigger>
              <TabsTrigger value="all">
                Todos{" "}
                <span className="ml-1 text-muted-foreground tabular-nums">({counts.all})</span>
              </TabsTrigger>
              <TabsTrigger value="needs">
                Essenciais{" "}
                <span className="ml-1 text-muted-foreground tabular-nums">({counts.needs})</span>
              </TabsTrigger>
              <TabsTrigger value="wants">
                Desejos{" "}
                <span className="ml-1 text-muted-foreground tabular-nums">({counts.wants})</span>
              </TabsTrigger>
              <TabsTrigger value="savings">
                Poupança{" "}
                <span className="ml-1 text-muted-foreground tabular-nums">({counts.savings})</span>
              </TabsTrigger>
              <TabsTrigger value="income">
                Receitas{" "}
                <span className="ml-1 text-muted-foreground tabular-nums">({counts.income})</span>
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        {items.length > 0 ? (
          <div className="relative w-full lg:w-64">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              aria-label="Buscar lançamento por nome ou categoria"
              className="h-9 pr-8 pl-8 md:text-xs"
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Buscar lançamento ou categoria…"
              type="search"
              value={searchQuery}
            />
            {searchQuery ? (
              <button
                aria-label="Limpar busca"
                className="absolute top-1/2 right-2 inline-flex size-5 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                data-hit-slop=""
                onClick={() => setSearchQuery("")}
                type="button"
              >
                <X aria-hidden="true" className="size-3" />
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {filteredItems.length === 0 ? (
        <div className="grid place-items-center gap-2 rounded-xl border border-dashed px-6 py-10 text-center">
          <CheckCircle2 aria-hidden="true" className="size-8 text-muted-foreground/60" />
          <p className="font-medium text-sm">
            {normalizedQuery
              ? "Nenhum lançamento encontrado para essa busca"
              : activeFilter === "unclassified"
                ? "Nenhum lançamento pendente de classificação neste mês"
                : "Nenhum lançamento encontrado neste filtro"}
          </p>
          <p className="max-w-md text-pretty text-muted-foreground text-xs">
            {normalizedQuery
              ? "Tente outro termo ou limpe a busca para ver todos os lançamentos desta aba."
              : activeFilter === "unclassified"
                ? "Todas as despesas e transferências elegíveis do mês já foram classificadas ou ainda não há movimentações."
                : "Experimente trocar de aba ou marcar novos lançamentos para vê-los aqui."}
          </p>
        </div>
      ) : (
        <ul className="-mx-3.5 divide-y border-y sm:mx-0 sm:rounded-xl sm:border">
          {filteredItems.map((item) => {
            const isSaving = pendingItemId === item.id || isApplyingBatch;
            const suggestionMeta =
              item.budgetBucket === null && item.suggestedBucket
                ? budgetBucketMeta[item.suggestedBucket]
                : null;

            return (
              <li
                className={cn(
                  "grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2.5 px-3.5 py-3 transition-colors duration-150 hover:bg-muted/25 lg:flex lg:items-center lg:justify-between lg:gap-3 lg:p-3.5",
                  isSaving && "opacity-70",
                )}
                key={item.id}
              >
                <div className="col-start-1 row-start-1 shrink-0 pt-0.5 lg:pt-0">
                  {item.type === "transfer" ? (
                    <span className="grid size-9 place-items-center rounded-full bg-muted text-muted-foreground">
                      <ArrowLeftRight aria-hidden="true" className="size-4" />
                    </span>
                  ) : (
                    <EstablishmentLogo
                      categoryIcon={item.categoryIcon}
                      editable={false}
                      name={item.name}
                      size={36}
                    />
                  )}
                </div>

                <div className="col-start-2 row-start-1 min-w-0 lg:flex-1">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                    <span className="min-w-0 font-medium text-sm leading-snug lg:truncate">
                      {item.name}
                    </span>
                    {item.condition === "recurring" ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                        <RefreshCw aria-hidden="true" className="size-3" />
                        Recorrente
                      </span>
                    ) : null}
                    {item.condition === "installment" ? (
                      <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                        Parcelado
                      </span>
                    ) : null}
                    {item.type === "transfer" ? (
                      <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                        Transferência
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-0.5 flex min-w-0 items-center gap-x-1.5 text-muted-foreground text-xs">
                    <span className="shrink-0 tabular-nums">{formatCompactDate(item.date)}</span>
                    {item.categoryName ? (
                      <>
                        <span aria-hidden="true" className="shrink-0">
                          ·
                        </span>
                        <span className="min-w-0 truncate">{item.categoryName}</span>
                      </>
                    ) : null}
                  </div>
                  {suggestionMeta && item.editable ? (
                    <button
                      className="mt-1 inline-flex items-center gap-1 rounded-md py-0.5 font-medium text-xs underline-offset-2 transition-[opacity,transform] duration-150 ease-out hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 active:scale-[0.96] disabled:pointer-events-none disabled:opacity-50"
                      disabled={isSaving}
                      onClick={() => void handleClassify(item, suggestionMeta.bucket)}
                      style={{ color: suggestionMeta.colorToken }}
                      type="button"
                    >
                      <Lightbulb aria-hidden="true" className="size-3 shrink-0" />
                      <span>Sugestão: {suggestionMeta.shortLabel}</span>
                    </button>
                  ) : null}
                </div>

                <MoneyValue
                  amount={item.amount}
                  className={cn(
                    "col-start-3 row-start-1 shrink-0 justify-self-end pt-0.5 font-semibold text-sm tabular-nums lg:pt-0",
                    item.type === "income" && "text-success",
                  )}
                  showPositiveSign={item.type === "income"}
                />

                {item.type === "income" ? (
                  <div className="col-span-2 col-start-2 row-start-2 lg:shrink-0">
                    <span
                      className="inline-flex rounded-full border border-success/30 bg-success/10 px-2.5 py-1 font-medium text-success text-xs"
                      title="Receitas compõem a base de 100% da regra e não precisam de classificação."
                    >
                      Base 100%
                    </span>
                  </div>
                ) : item.editable ? (
                  <div className="col-span-3 row-start-2 min-w-0 lg:shrink-0">
                    <BudgetBucketSelector
                      compact
                      disabled={isSaving}
                      onChange={(next) => void handleClassify(item, next)}
                      showDescription={false}
                      suggestedBucket={item.suggestedBucket}
                      value={item.budgetBucket}
                    />
                  </div>
                ) : (
                  <div className="col-span-2 col-start-2 row-start-2 lg:shrink-0">
                    <span className="inline-flex rounded-lg bg-muted/60 px-2.5 py-1 text-muted-foreground text-xs">
                      Classifique ao pagar a parcela
                    </span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
