import { canReceiveLateCharge } from "@openmonetis/domain/settlements";
import { getCurrentPeriodInBrazil } from "@openmonetis/shared/date-time";
import type {
  TransactionActionScope,
  TransactionOutput,
} from "@openmonetis/validators/transactions";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { getCategoryLabel } from "@/features/categories/categories.presentation";
import { tagsQueryOptions } from "@/features/tags/tags.queries";
import { toast } from "@/lib/toast";
import { accountsQueryOptions } from "../../accounts/accounts.queries";
import { cardsQueryOptions } from "../../cards/cards.queries";
import { categoriesQueryOptions } from "../../categories/categories.queries";
import { InvoicesApiError } from "../../invoices/invoices.api";
import { useDeleteInvoiceAdjustmentMutation } from "../../invoices/invoices.mutations";
import { peopleQueryOptions } from "../../people/people.queries";
import { userPreferencesQueryOptions } from "../../preferences/preferences.queries";
import {
  useDeleteTransactionMutation,
  useExportTransactionsMutation,
  useRecurringRuleActionMutation,
  useSettleRecurringOccurrenceMutation,
  useSettleTransactionsMutation,
} from "../transactions.mutations";
import {
  buildFilterSlugMap,
  getTransactionMutationErrorMessage,
  parseFilterSlugs,
  type TransactionsSearch,
  upcomingTransactionsLimit,
} from "../transactions.presentation";
import { transactionsQueryOptions } from "../transactions.queries";
import type { TransactionCreateDefaults } from "./transaction-form.validation";
import {
  type SettlementTarget,
  TransactionSettlementDialog,
} from "./transaction-settlement-dialog";
import {
  type TransactionCreateType,
  type TransactionsFilterKey,
  TransactionsScreen,
  type TransactionsScreenHeader,
} from "./transactions-screen";

type TransactionsContainerProps = {
  search: TransactionsSearch;
  onSearchChange: (search: Partial<TransactionsSearch>) => void;
  scope?: TransactionsScope;
};

type TransactionsScope = {
  personIds?: string[];
  accountIds?: string[];
  cardIds?: string[];
  categoryIds?: string[];
  header?: TransactionsScreenHeader;
  hiddenFilters?: readonly TransactionsFilterKey[];
  allowCreate?: boolean;
  createDefaults?: TransactionCreateDefaults;
  createTypes?: readonly TransactionCreateType[];
  adminPersonOnly?: boolean;
  adminSettledOnly?: boolean;
  view?: "accountStatement";
  periodNavigationPlacement?: "afterPageHeader" | "afterSummary";
  contentNavigation?: ReactNode;
  contentOverride?: ReactNode;
  export?: { fileLabel: string };
};

export function TransactionsContainer({
  search,
  onSearchChange,
  scope,
}: TransactionsContainerProps) {
  const accountsQuery = useQuery(accountsQueryOptions());
  const cardsQuery = useQuery(cardsQueryOptions());
  const categoriesQuery = useQuery(categoriesQueryOptions());
  const tagsQuery = useQuery(tagsQueryOptions());
  const peopleQuery = useQuery(peopleQueryOptions());
  const preferencesQuery = useQuery(userPreferencesQueryOptions());
  const selectedPeriod = search.period ?? getCurrentPeriodInBrazil();
  const defaultPageSize = preferencesQuery.data?.transactionsPageSize ?? 30;
  const effectivePageSize = search.pageSize ?? defaultPageSize;
  const peopleSlugMap = buildFilterSlugMap(peopleQuery.data ?? []);
  const categoriesSlugMap = buildFilterSlugMap(
    (categoriesQuery.data ?? []).map((category) => ({
      ...category,
      name: getCategoryLabel(category),
    })),
  );
  const accountsSlugMap = buildFilterSlugMap(accountsQuery.data ?? []);
  const cardsSlugMap = buildFilterSlugMap(cardsQuery.data ?? []);
  const adminPerson = peopleQuery.data?.find((person) => person.role === "admin");
  const restrictToAdminPerson = scope?.adminPersonOnly || scope?.adminSettledOnly;
  const transactionsSearch = {
    ...search,
    period: selectedPeriod,
    pageSize: effectivePageSize,
    personIds:
      scope?.personIds ??
      (restrictToAdminPerson
        ? adminPerson
          ? [adminPerson.id]
          : []
        : resolveFilterIds(search.people, peopleSlugMap.slugToId)),
    settlement: scope?.adminSettledOnly ? ("paid" as const) : search.settlement,
    view: scope?.view,
    tagIds: parseFilterSlugs(search.tags),
    categoryIds:
      scope?.categoryIds ?? resolveFilterIds(search.categories, categoriesSlugMap.slugToId),
    accountIds: scope?.accountIds ?? resolveFilterIds(search.accounts, accountsSlugMap.slugToId),
    cardIds: scope?.cardIds ?? resolveFilterIds(search.cards, cardsSlugMap.slugToId),
  };
  // In the default order, what is still to come is listed apart and never takes up a page.
  const separatesUpcoming = (search.sort ?? "recent") === "recent" && !scope?.view;
  const transactionsQuery = useQuery({
    ...transactionsQueryOptions({
      ...transactionsSearch,
      timing: separatesUpcoming ? "current" : undefined,
    }),
    enabled: !scope?.contentOverride,
  });
  const upcomingQuery = useQuery({
    ...transactionsQueryOptions({
      ...transactionsSearch,
      timing: "upcoming",
      page: 1,
      pageSize: upcomingTransactionsLimit,
    }),
    enabled: separatesUpcoming && !scope?.contentOverride,
  });
  const upcomingTransactions = (separatesUpcoming && upcomingQuery.data?.items) || [];
  const upcomingTotal = (separatesUpcoming && upcomingQuery.data?.total) || 0;
  const listedTransactions = [...(transactionsQuery.data?.items ?? []), ...upcomingTransactions];
  const deleteTransaction = useDeleteTransactionMutation();
  const exportMutation = useExportTransactionsMutation();
  const deleteInvoiceAdjustment = useDeleteInvoiceAdjustmentMutation();
  const settleTransactions = useSettleTransactionsMutation();
  const settleRecurringOccurrence = useSettleRecurringOccurrenceMutation();
  const recurringStatus = useRecurringRuleActionMutation();
  const [settlementTarget, setSettlementTarget] = useState<SettlementTarget | null>(null);

  async function handleDeleteTransaction(
    transaction: TransactionOutput,
    scope: TransactionActionScope = "single",
  ) {
    try {
      if (transaction.origin === "invoiceAdjustment" && transaction.cardId) {
        await deleteInvoiceAdjustment.mutateAsync({
          cardId: transaction.cardId,
          period: transaction.period,
          adjustmentId: transaction.recordId as string,
        });
        toast.success("Ajuste de fatura removido");
        return;
      }
      await deleteTransaction.mutateAsync({ id: transaction.recordId as string, scope });
      toast.success("Lançamento removido");
    } catch (error) {
      if (error instanceof InvoicesApiError && error.code === "invoice_requires_reopen") {
        toast.error("Reabra a fatura antes de remover o ajuste", {
          description: "A reabertura desfaz os pagamentos para que a fatura possa ser alterada.",
        });
        return;
      }
      toast.error("Não foi possível remover o lançamento", {
        description: "O lançamento permanece salvo. Tente novamente em instantes.",
      });
    }
  }

  return (
    <>
      <TransactionsScreen
        onExport={
          !scope || scope.export
            ? (format) =>
                exportMutation.mutate(
                  { search: transactionsSearch, format, fileLabel: scope?.export?.fileLabel },
                  {
                    onSuccess: () => toast.success("Lançamentos exportados"),
                    onError: () =>
                      toast.error("Não foi possível exportar os lançamentos. Tente novamente."),
                  },
                )
            : undefined
        }
        isExporting={exportMutation.isPending}
        accountStatement={scope?.view === "accountStatement"}
        onRetry={() => {
          void transactionsQuery.refetch();
          if (separatesUpcoming) void upcomingQuery.refetch();
          void accountsQuery.refetch();
          void cardsQuery.refetch();
          void categoriesQuery.refetch();
          void tagsQuery.refetch();
          void peopleQuery.refetch();
        }}
        isUpdating={
          transactionsQuery.isPlaceholderData ||
          (separatesUpcoming && upcomingQuery.isPlaceholderData)
        }
        accounts={accountsQuery.data ?? []}
        cards={cardsQuery.data ?? []}
        categories={categoriesQuery.data ?? []}
        hasLoadError={
          transactionsQuery.isError ||
          (separatesUpcoming && upcomingQuery.isError) ||
          accountsQuery.isError ||
          cardsQuery.isError ||
          categoriesQuery.isError ||
          tagsQuery.isError ||
          peopleQuery.isError
        }
        isLoading={
          (!scope?.contentOverride &&
            (transactionsQuery.isLoading || (separatesUpcoming && upcomingQuery.isLoading))) ||
          accountsQuery.isLoading ||
          cardsQuery.isLoading ||
          categoriesQuery.isLoading ||
          tagsQuery.isLoading ||
          peopleQuery.isLoading
        }
        onDeleteTransaction={handleDeleteTransaction}
        onSettleTransactions={async (ids, isSettled, settledDate) => {
          const selected = listedTransactions.filter((item) =>
            ids.includes(item.recordId ?? item.id),
          );
          const item = selected[0];
          if (isSettled && item && item.type !== "transfer") {
            setSettlementTarget({
              ids,
              type: item.type,
              name: ids.length > 1 ? "Baixa em lote" : item.name,
              plannedAmount: item.plannedAmount ?? item.displayAmount,
              accountId: item.accountId,
              divided: selected.some((entry) => entry.isDivided),
              dueDate: item.dueDate,
              allowsLateCharge: ids.length === 1 && canReceiveLateCharge(item),
            });
            return;
          }
          try {
            await settleTransactions.mutateAsync({ ids, isSettled, settledDate });
            const item = listedTransactions.find((item) => ids.includes(item.recordId ?? item.id));
            toast.success(
              isSettled
                ? item?.type === "income"
                  ? "Recebimento registrado"
                  : item?.type === "transfer"
                    ? "Transferência confirmada"
                    : "Pagamento registrado"
                : item?.lateChargeAmount
                  ? "Lançamento marcado em aberto. Os juros e a multa foram removidos."
                  : "Lançamento marcado em aberto",
              {
                action:
                  isSettled && item && !item.isDivided
                    ? {
                        label: "Desfazer",
                        onClick: () =>
                          settleTransactions.mutate(
                            { ids, isSettled: false },
                            {
                              onError: () =>
                                toast.error(
                                  "Não foi possível desfazer. Tente pela lista de lançamentos.",
                                ),
                            },
                          ),
                      }
                    : undefined,
              },
            );
          } catch (error) {
            toast.error("Não foi possível atualizar a situação", {
              description: getTransactionMutationErrorMessage(error),
            });
          }
        }}
        onSettleRecurringOccurrence={async (
          recurringRuleId,
          purchaseDate,
          isSettled,
          settledDate,
        ) => {
          const selected = listedTransactions.find(
            (item) =>
              item.recurringRuleId === recurringRuleId && item.purchaseDate === purchaseDate,
          );
          if (isSettled && selected && selected.type !== "transfer") {
            setSettlementTarget({
              recurringRuleId,
              purchaseDate,
              type: selected.type,
              name: selected.name,
              plannedAmount: selected.plannedAmount ?? selected.displayAmount,
              accountId: selected.accountId,
              divided: selected.isDivided,
              dueDate: selected.dueDate,
              allowsLateCharge: canReceiveLateCharge(selected),
            });
            return;
          }
          try {
            await settleRecurringOccurrence.mutateAsync({
              recurringRuleId,
              purchaseDate,
              isSettled,
              settledDate,
            });
            const item = listedTransactions.find(
              (item) =>
                item.recurringRuleId === recurringRuleId && item.purchaseDate === purchaseDate,
            );
            toast.success(
              isSettled
                ? item?.type === "income"
                  ? "Recebimento registrado"
                  : item?.type === "transfer"
                    ? "Transferência confirmada"
                    : "Pagamento registrado"
                : item?.lateChargeAmount
                  ? "Lançamento marcado em aberto. Os juros e a multa foram removidos."
                  : "Lançamento marcado em aberto",
            );
          } catch {
            toast.error("Não foi possível atualizar a situação");
          }
        }}
        onRecurringAction={async (id, action, occurrenceDate) => {
          try {
            await recurringStatus.mutateAsync({ id, action, occurrenceDate });
            toast.success(
              action === "resume"
                ? "Recorrência retomada"
                : action === "pause"
                  ? "Recorrência pausada"
                  : action === "skip"
                    ? "Ocorrência ignorada"
                    : "Recorrência encerrada",
            );
          } catch (error) {
            toast.error("Não foi possível atualizar a recorrência", {
              description: getTransactionMutationErrorMessage(error),
            });
            throw error;
          }
        }}
        onPeriodChange={(nextPeriod) => {
          onSearchChange({
            period: nextPeriod,
            dateStart: undefined,
            dateEnd: undefined,
            page: undefined,
          });
        }}
        onSearchChange={onSearchChange}
        pendingTransactionId={
          deleteTransaction.isPending
            ? (deleteTransaction.variables?.id ?? null)
            : deleteInvoiceAdjustment.isPending
              ? (deleteInvoiceAdjustment.variables?.adjustmentId ?? null)
              : null
        }
        pendingSettlementKey={
          settleTransactions.isPending
            ? (settleTransactions.variables?.ids[0] ?? null)
            : settleRecurringOccurrence.isPending
              ? settleRecurringOccurrence.variables
                ? `${settleRecurringOccurrence.variables.recurringRuleId}:${settleRecurringOccurrence.variables.purchaseDate}`
                : null
              : null
        }
        people={peopleQuery.data ?? []}
        periodNavigationPlacement={scope?.periodNavigationPlacement}
        contentNavigation={scope?.contentNavigation}
        contentOverride={scope?.contentOverride}
        pageCount={Math.max(
          1,
          Math.ceil(
            (transactionsQuery.data?.total ?? 0) /
              (transactionsQuery.data?.pageSize ?? effectivePageSize),
          ),
        )}
        defaultPageSize={defaultPageSize}
        totalItems={(transactionsQuery.data?.total ?? 0) + upcomingTotal}
        period={selectedPeriod}
        search={search}
        allowCreate={scope?.allowCreate}
        allowImport={!scope}
        createDefaults={scope?.createDefaults}
        createTypes={scope?.createTypes}
        header={scope?.header}
        hiddenFilters={scope?.hiddenFilters}
        transactions={transactionsQuery.data?.items ?? []}
        upcomingTotal={upcomingTotal}
        upcomingTransactions={upcomingTransactions}
      />
      {settlementTarget ? (
        <TransactionSettlementDialog
          key={`${settlementTarget.ids?.join(",") ?? settlementTarget.recurringRuleId}:${settlementTarget.purchaseDate ?? ""}`}
          target={settlementTarget}
          accounts={accountsQuery.data ?? []}
          categories={categoriesQuery.data ?? []}
          onClose={() => setSettlementTarget(null)}
          onConfirm={async (values) => {
            if (settlementTarget.ids)
              await settleTransactions.mutateAsync({
                ids: settlementTarget.ids,
                isSettled: true,
                ...values,
              });
            else if (settlementTarget.recurringRuleId && settlementTarget.purchaseDate)
              await settleRecurringOccurrence.mutateAsync({
                recurringRuleId: settlementTarget.recurringRuleId,
                purchaseDate: settlementTarget.purchaseDate,
                isSettled: true,
                ...values,
              });
            toast.success(
              settlementTarget.type === "income"
                ? "Recebimento registrado"
                : "Pagamento registrado",
            );
          }}
        />
      ) : null}
    </>
  );
}

function resolveFilterIds(value: string | undefined, slugToId: Map<string, string>) {
  return parseFilterSlugs(value)
    .map((slug) => slugToId.get(slug))
    .filter((id): id is string => Boolean(id));
}
