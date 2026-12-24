import { getPreviousBudgetPeriod } from "@openmonetis/domain/budgets";
import type { BudgetOutput, CopyPreviousBudgetsOutput } from "@openmonetis/validators/budgets";
import { useQuery } from "@tanstack/react-query";
import { Copy, RefreshCw } from "lucide-react";
import { useState } from "react";
import { MobileFormContent as DialogContent } from "@/components/forms/mobile-form-content";
import { MobileFormDialog as Dialog } from "@/components/forms/mobile-form-dialog";
import { MobileFormState } from "@/components/forms/mobile-form-state";
import { MoneyValue } from "@/components/money-value";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { CategoryIcon } from "@/features/categories/category-icons";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useCopyPreviousBudgetsMutation } from "../budgets.mutations";
import { formatBudgetPeriod, getCopyableBudgets } from "../budgets.presentation";
import { budgetsQueryOptions } from "../budgets.queries";

type CopyBudgetsDialogProps = {
  currentCategoryIds: string[];
  onOpenChange: (open: boolean) => void;
  open: boolean;
  period: string;
};

export function CopyBudgetsDialog({
  currentCategoryIds,
  onOpenChange,
  open,
  period,
}: CopyBudgetsDialogProps) {
  const previousPeriod = getPreviousBudgetPeriod(period);
  const previousQuery = useQuery({ ...budgetsQueryOptions(previousPeriod), enabled: open });
  const copyMutation = useCopyPreviousBudgetsMutation();

  function changeOpen(nextOpen: boolean) {
    if (!nextOpen && copyMutation.isPending) return;
    if (!nextOpen) copyMutation.reset();
    onOpenChange(nextOpen);
  }

  return (
    <Dialog onOpenChange={changeOpen} open={open}>
      <DialogContent guarded className="sm:max-w-xl" showCloseButton={!copyMutation.isPending}>
        <DialogHeader>
          <DialogTitle>Limites de {formatBudgetPeriod(previousPeriod)}</DialogTitle>
          <DialogDescription>
            Escolha os limites que passam a valer em {formatBudgetPeriod(period)}.
          </DialogDescription>
        </DialogHeader>

        {previousQuery.isLoading ? <CopyBudgetsLoading /> : null}

        {previousQuery.isError ? (
          <div className="grid justify-items-center gap-3 rounded-lg border border-dashed p-5 text-center">
            <p className="text-muted-foreground text-sm">
              Não foi possível carregar os orçamentos do mês anterior.
            </p>
            <Button
              onClick={() => void previousQuery.refetch()}
              size="sm"
              type="button"
              variant="outline"
            >
              <RefreshCw aria-hidden="true" />
              Tentar novamente
            </Button>
          </div>
        ) : null}

        {previousQuery.data ? (
          <CopyBudgetSelection
            budgets={previousQuery.data.items}
            currentCategoryIds={currentCategoryIds}
            key={`${period}-${previousQuery.dataUpdatedAt}-${open ? "open" : "closed"}`}
            onCancel={() => changeOpen(false)}
            onCopy={async (sourceBudgetIds, repeatMonthly) => {
              const result = await copyMutation.mutateAsync({
                period,
                sourceBudgetIds,
                repeatMonthly,
              });
              showCopySuccess(result, repeatMonthly);
              changeOpen(false);
            }}
            pending={copyMutation.isPending}
            previousPeriod={previousPeriod}
          />
        ) : null}

        {previousQuery.isLoading || previousQuery.isError ? (
          <DialogFooter>
            <Button
              data-mobile-cancel
              onClick={() => changeOpen(false)}
              type="button"
              variant="outline"
            >
              Cancelar
            </Button>
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function CopyBudgetSelection({
  budgets,
  currentCategoryIds,
  onCancel,
  onCopy,
  pending,
  previousPeriod,
}: {
  budgets: BudgetOutput[];
  currentCategoryIds: string[];
  onCancel: () => void;
  onCopy: (sourceBudgetIds: string[], repeatMonthly: boolean) => Promise<void>;
  pending: boolean;
  previousPeriod: string;
}) {
  const existingCategoryIds = new Set(currentCategoryIds);
  const availableBudgets = getCopyableBudgets(budgets, currentCategoryIds);
  const copyableIds = new Set(availableBudgets.map((budget) => budget.id));
  const [selectedIds, setSelectedIds] = useState(
    availableBudgets.map((budget) => budget.budgetId as string),
  );
  const [repeatMonthly, setRepeatMonthly] = useState(true);
  const selectedSet = new Set(selectedIds);
  const allSelected = availableBudgets.length > 0 && selectedIds.length === availableBudgets.length;

  async function copySelected() {
    try {
      await onCopy(selectedIds, repeatMonthly);
    } catch {
      toast.error("Não foi possível copiar os orçamentos.", {
        description: "Tente novamente em instantes.",
      });
    }
  }

  return (
    <>
      <MobileFormState
        isDirty={selectedIds.length !== availableBudgets.length}
        isSubmitting={pending}
      />
      {budgets.length > 0 ? (
        <div data-mobile-form-body className="grid gap-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-muted-foreground text-xs">
              {selectedIds.length} de {availableBudgets.length} selecionados
            </p>
            {availableBudgets.length > 0 ? (
              <Button
                disabled={pending}
                onClick={() =>
                  setSelectedIds(
                    allSelected ? [] : availableBudgets.map((budget) => budget.budgetId as string),
                  )
                }
                size="xs"
                type="button"
                variant="ghost"
              >
                {allSelected ? "Limpar seleção" : "Selecionar todos"}
              </Button>
            ) : null}
          </div>
          <div className="grid max-h-72 gap-2 overflow-y-auto pr-1">
            {budgets.map((budget) => {
              const alreadyExists = existingCategoryIds.has(budget.categoryId);
              const unavailable = !copyableIds.has(budget.id);
              const sourceId = budget.budgetId ?? budget.id;
              const fieldId = `copy-budget-${budget.id}`;
              return (
                <div
                  className={cn(
                    "flex items-center gap-3 rounded-lg border border-input bg-field p-3 transition-colors has-data-checked:border-brand-strong has-data-checked:bg-accent",
                    unavailable && "bg-muted/30 opacity-70",
                  )}
                  key={budget.id}
                >
                  <Checkbox
                    checked={selectedSet.has(sourceId)}
                    disabled={unavailable || pending}
                    id={fieldId}
                    onCheckedChange={(checked) =>
                      setSelectedIds((current) =>
                        checked
                          ? current.includes(sourceId)
                            ? current
                            : [...current, sourceId]
                          : current.filter((id) => id !== sourceId),
                      )
                    }
                  />
                  <Label
                    className={cn(
                      "min-w-0 flex-1 gap-3 font-sans font-normal",
                      unavailable ? "cursor-not-allowed" : "cursor-pointer",
                    )}
                    htmlFor={fieldId}
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                      <CategoryIcon className="size-4" name={budget.categoryIcon} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-sm">
                        {budget.categoryName}
                      </span>
                      <span className="block text-muted-foreground text-xs">
                        Limite de <MoneyValue amount={budget.amount} />
                      </span>
                    </span>
                  </Label>
                  {alreadyExists ? (
                    <Badge variant="secondary">Já existe</Badge>
                  ) : unavailable ? (
                    <Badge variant="secondary">Recorrente</Badge>
                  ) : null}
                </div>
              );
            })}
          </div>
          {availableBudgets.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Todos os limites do mês anterior já existem neste mês.
            </p>
          ) : (
            <div className="flex items-start justify-between gap-4 rounded-lg border border-input bg-field p-3">
              <Label className="grid gap-0.5 font-sans font-normal" htmlFor="copy-budgets-repeat">
                <span className="font-medium text-sm">Repetir todo mês</span>
                <span className="text-muted-foreground text-xs">
                  {repeatMonthly
                    ? "Os limites copiados passam a valer também nos próximos meses."
                    : "Os limites copiados valem só para este mês."}
                </span>
              </Label>
              <Switch
                checked={repeatMonthly}
                className="mt-0.5 shrink-0"
                disabled={pending}
                id="copy-budgets-repeat"
                onCheckedChange={setRepeatMonthly}
              />
            </div>
          )}
        </div>
      ) : (
        <div className="grid justify-items-center gap-2 rounded-lg border border-dashed p-6 text-center">
          <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
            <Copy aria-hidden="true" className="size-4" />
          </span>
          <p className="font-medium text-sm">Nenhum orçamento no mês anterior</p>
          <p className="text-muted-foreground text-xs">
            Não há limites definidos em {formatBudgetPeriod(previousPeriod)}.
          </p>
        </div>
      )}

      <DialogFooter>
        <Button
          data-mobile-cancel
          disabled={pending}
          onClick={onCancel}
          type="button"
          variant="outline"
        >
          Cancelar
        </Button>
        <Button
          disabled={pending || selectedIds.length === 0}
          onClick={() => void copySelected()}
          type="button"
        >
          {pending
            ? "Salvando…"
            : `${repeatMonthly ? "Repetir" : "Copiar"} ${
                selectedIds.length === 1 ? "1 limite" : `${selectedIds.length} limites`
              }`}
        </Button>
      </DialogFooter>
    </>
  );
}

function CopyBudgetsLoading() {
  return (
    <div aria-label="Carregando orçamentos do mês anterior" className="grid gap-2" role="status">
      <Skeleton className="h-16" />
      <Skeleton className="h-16" />
      <Skeleton className="h-16" />
      <span className="sr-only">Carregando…</span>
    </div>
  );
}

function showCopySuccess(result: CopyPreviousBudgetsOutput, repeatMonthly: boolean) {
  if (result.createdCount === 0) {
    toast.info("Nenhum limite foi trazido", {
      description: "Os limites selecionados já existem neste mês.",
    });
    return;
  }

  const count = result.createdCount === 1 ? "1 limite" : `${result.createdCount} limites`;
  toast.success(
    repeatMonthly
      ? `${count} ${result.createdCount === 1 ? "passa" : "passam"} a se repetir todo mês`
      : `${count} ${result.createdCount === 1 ? "copiado" : "copiados"} do mês anterior`,
    result.skippedCount > 0
      ? { description: `${result.skippedCount} já existiam e foram ignorados.` }
      : undefined,
  );
}
