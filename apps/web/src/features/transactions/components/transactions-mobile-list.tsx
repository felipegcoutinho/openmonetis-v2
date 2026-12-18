import {
  balanceAdjustmentCategoryName,
  invoicePaymentCategoryName,
  yieldCategoryName,
} from "@openmonetis/domain/categories";
import {
  dateOnlyToSafeInstant,
  formatDateInBrazil,
  getCurrentDateInBrazil,
} from "@openmonetis/shared/date-time";
import type { TransactionOutput, TransactionSort } from "@openmonetis/validators/transactions";
import { Link } from "@tanstack/react-router";
import { Image } from "@unpic/react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleCheck,
  CreditCard,
  FileUp,
  Landmark,
} from "lucide-react";
import { useState } from "react";
import { MoneyValue } from "@/components/money-value";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { BudgetBucketIndicator } from "@/features/budget-rule/components/budget-bucket-badge";
import { EstablishmentLogo } from "@/features/establishments/components/establishment-logo";
import { TransactionTags } from "@/features/tags/components/transaction-tags";
import { cn } from "@/lib/utils";
import {
  canSettleBySwipe,
  formatCompactDate,
  getSwipeSettleLabel,
  getTransactionSettlementShortLabel,
  isSortedByDay,
  shouldShowPositiveSign,
} from "../transactions.presentation";
import { useSwipeToSettle } from "../useSwipeToSettle";
import { useTransactionSelection } from "../useTransactionSelection";
import { TransactionBulkActionDock } from "./transaction-bulk-action-dock";
import { TransactionDueDate } from "./transaction-due-date";
import { TransferAvatar } from "./transaction-relation";
import {
  TransactionsMobileActionsMenu,
  type TransactionsMobileExport,
} from "./transactions-mobile-actions-menu";
import type { UpcomingTransactions } from "./transactions-table.types";
import { UpcomingTransactionsToggle } from "./upcoming-transactions-toggle";

type TransactionsMobileListProps = {
  accountStatement?: boolean;
  allowImport?: boolean;
  exportOptions?: TransactionsMobileExport;
  transactions: TransactionOutput[];
  currentPage: number;
  pageCount: number;
  sort?: TransactionSort;
  upcoming: UpcomingTransactions;
  totalItems: number;
  onView: (transaction: TransactionOutput) => void;
  onPageChange: (page: number) => void;
  /** Opens the settlement flow for a swiped row, the same as the status button on desktop. */
  onSettle?: (ids: string[], isSettled: boolean) => void;
  onSettleRecurringOccurrence?: (
    recurringRuleId: string,
    purchaseDate: string,
    isSettled: boolean,
  ) => void;
};

export function TransactionsMobileList(props: TransactionsMobileListProps) {
  const [selectionMode, setSelectionMode] = useState(false);
  const { upcoming } = props;
  const visibleUpcoming = upcoming.open ? upcoming.transactions : [];
  const selection = useTransactionSelection([...visibleUpcoming, ...props.transactions]);
  const today = getCurrentDateInBrazil();
  const yesterday = getCurrentDateInBrazil(new Date(Date.now() - 24 * 60 * 60 * 1000));
  const sortedByDay = isSortedByDay(props.sort);
  const sections = [
    ...(upcoming.total ? [{ id: "upcoming" as const, transactions: visibleUpcoming }] : []),
    ...(props.transactions.length
      ? [{ id: "current" as const, transactions: props.transactions }]
      : []),
  ].map(({ id, transactions }) => ({
    id,
    groups: sortedByDay
      ? groupByListDate(transactions, props.accountStatement)
      : [{ date: null, transactions }],
  }));

  if (!sections.length) {
    return (
      <Card className="grid min-h-52 place-items-center border-dashed p-8 text-center">
        <div>
          <span className="mx-auto grid size-11 place-items-center rounded-full bg-primary/10 text-brand-strong">
            <Circle aria-hidden="true" className="size-5" />
          </span>
          <h2 className="mt-4 font-semibold">Nenhum lançamento encontrado</h2>
          <p className="mt-1 text-muted-foreground text-sm">Ajuste os filtros ou crie um novo.</p>
          {props.allowImport ? (
            <Button asChild className="mt-4" size="sm" variant="outline">
              <Link to="/transactions/import">
                <FileUp aria-hidden="true" /> Importar extrato
              </Link>
            </Button>
          ) : null}
        </div>
      </Card>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="flex min-h-8 items-center justify-between gap-2">
        {selectionMode ? (
          <>
            <div className="mr-auto flex items-center gap-2 text-sm">
              <Checkbox
                aria-label="Selecionar lançamentos operacionais desta página"
                checked={selection.allSelectableSelected}
                disabled={!selection.selectableCount}
                onCheckedChange={selection.setAllSelectableSelected}
              />
              Selecionar página
            </div>
            <Button
              onClick={() => {
                selection.clear();
                setSelectionMode(false);
              }}
              size="sm"
              variant="ghost"
            >
              Cancelar
            </Button>
          </>
        ) : (
          <>
            <p className="text-muted-foreground text-sm">
              {props.totalItems === 1 ? "1 lançamento" : `${props.totalItems} lançamentos`}
            </p>
            <TransactionsMobileActionsMenu
              allowImport={Boolean(props.allowImport)}
              exportOptions={props.exportOptions}
              onSelect={() => setSelectionMode(true)}
            />
          </>
        )}
      </div>
      {/* One inset card per day; the date label sits on the page background above it and
          scrolls with it, so no header ever overlaps a card. Other orders use a single card
          and each row carries its own date. */}
      <div className="grid min-w-0 gap-6">
        {sections.map(({ id, groups }) => {
          const DayHeading = upcoming.total ? "h3" : "h2";
          return (
            <div className="grid min-w-0 gap-4" key={id}>
              {id === "upcoming" ? (
                <h2>
                  <UpcomingTransactionsToggle
                    className="h-11 w-full border bg-card text-sm"
                    onOpenChange={upcoming.onOpenChange}
                    open={upcoming.open}
                    total={upcoming.total}
                  />
                </h2>
              ) : upcoming.total ? (
                <h2 className="px-1 font-semibold text-sm">Até hoje</h2>
              ) : null}
              {groups.map(({ date, transactions }) => (
                <section
                  aria-label={date ? undefined : "Lançamentos"}
                  aria-labelledby={date ? `transactions-${id}-${date}` : undefined}
                  className="min-w-0"
                  key={date ?? "all"}
                >
                  {date ? (
                    <DayHeading
                      className="px-1 pb-2 font-medium text-muted-foreground text-xs"
                      id={`transactions-${id}-${date}`}
                    >
                      {formatGroupDate(date, today, yesterday)}
                    </DayHeading>
                  ) : null}
                  <Card className="min-w-0 gap-0 overflow-clip py-0">
                    <ul>
                      {transactions.map((transaction) => (
                        <MobileTransactionRow
                          key={transaction.id}
                          {...props}
                          onSelectionChange={(selected) =>
                            selection.setSelected(transaction.id, selected)
                          }
                          selected={selection.isSelected(transaction.id)}
                          selectable={selection.isSelectable(transaction)}
                          selectionMode={selectionMode}
                          showDate={!sortedByDay}
                          transaction={transaction}
                        />
                      ))}
                    </ul>
                  </Card>
                </section>
              ))}
            </div>
          );
        })}
      </div>
      <TransactionBulkActionDock
        onClear={selection.clear}
        summary={selection.summary}
        transactions={selection.selectedTransactions}
      />

      <footer className="flex items-center justify-between gap-3 border-t pt-3 text-sm">
        <span className="text-muted-foreground">{props.totalItems} lançamentos</span>
        <div className="flex items-center gap-2">
          <Button
            aria-label="Página anterior"
            disabled={props.currentPage === 1}
            onClick={() => props.onPageChange(props.currentPage - 1)}
            size="icon"
            variant="outline"
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <span className="min-w-16 text-center text-muted-foreground text-xs">
            {props.currentPage} de {props.pageCount}
          </span>
          <Button
            aria-label="Próxima página"
            disabled={props.currentPage === props.pageCount}
            onClick={() => props.onPageChange(props.currentPage + 1)}
            size="icon"
            variant="outline"
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      </footer>
    </div>
  );
}

function MobileTransactionRow({
  accountStatement,
  transaction,
  onSettle,
  onSettleRecurringOccurrence,
  onView,
  selectionMode,
  selected,
  selectable,
  showDate,
  onSelectionChange,
}: TransactionsMobileListProps & {
  transaction: TransactionOutput;
  selectionMode: boolean;
  selected: boolean;
  selectable: boolean;
  showDate: boolean;
  onSelectionChange: (selected: boolean) => void;
}) {
  const visibleAmount = transaction.allocation?.amount ?? transaction.amount;
  const isBalanceAdjustment =
    transaction.categoryName === balanceAdjustmentCategoryName ||
    transaction.paymentMethod === null;
  const isInvoicePayment = transaction.categoryName === invoicePaymentCategoryName;
  const isInvoiceAdjustment = transaction.origin === "invoiceAdjustment";
  const isAccountYield =
    transaction.type === "income" &&
    transaction.categoryName === yieldCategoryName &&
    transaction.accountId !== null;
  const featuredLogo = isInvoicePayment
    ? transaction.invoicePaymentCardLogo
    : isInvoiceAdjustment
      ? transaction.cardLogo
      : isBalanceAdjustment || isAccountYield
        ? (transaction.accountLogo ?? transaction.cardLogo)
        : null;
  const isTransferPair =
    transaction.type === "transfer" &&
    Boolean(transaction.sourceAccountName && transaction.destinationAccountName);
  const relationLogo =
    transaction.invoicePaymentCardLogo ??
    transaction.cardLogo ??
    transaction.accountLogo ??
    transaction.sourceAccountLogo ??
    transaction.destinationAccountLogo;
  const canSwipe =
    !selectionMode &&
    Boolean(onSettle && onSettleRecurringOccurrence) &&
    canSettleBySwipe(transaction);
  const swipe = useSwipeToSettle({
    enabled: canSwipe,
    onSettle: () => {
      if (transaction.recordId) onSettle?.([transaction.recordId], true);
      else if (transaction.recurringRuleId)
        onSettleRecurringOccurrence?.(transaction.recurringRuleId, transaction.purchaseDate, true);
    },
  });

  return (
    <li
      {...swipe.rowProps}
      className={cn(
        "relative flex min-h-16 items-center gap-3 px-3 py-2.5 not-first:before:absolute not-first:before:top-0 not-first:before:right-3 not-first:before:left-16 not-first:before:h-px not-first:before:bg-border/70 transition-colors duration-(--duration-fast) has-[>div>button:active:not(:disabled)]:bg-(--pressed) has-[>div>button:active]:duration-0",
        isInvoicePayment && "bg-success/5",
        selected && "bg-brand/5",
        canSwipe && "touch-pan-y overflow-hidden",
      )}
    >
      {canSwipe ? (
        // Uncovered as the row slides right; the check grows once the swipe is armed.
        <span
          aria-hidden="true"
          className="group/reveal absolute inset-y-0 left-0 flex w-0 items-center overflow-hidden bg-success text-background"
          ref={swipe.revealRef}
        >
          <span className="flex shrink-0 items-center gap-1.5 pl-4 font-medium text-sm">
            <CircleCheck className="size-5 transition-[scale] duration-150 ease-out group-data-[armed=true]/reveal:scale-115" />
            {getSwipeSettleLabel(transaction)}
          </span>
        </span>
      ) : null}
      {selectionMode ? (
        <Checkbox
          aria-label={
            selectable
              ? `Selecionar ${transaction.name}`
              : `${transaction.name} não participa da conferência`
          }
          checked={selected}
          className={cn(!selectable && "opacity-20!")}
          disabled={!selectable}
          onCheckedChange={onSelectionChange}
        />
      ) : null}
      <div className="min-w-0 flex-1">
        <button
          aria-label={
            selectionMode
              ? selectable
                ? `${selected ? "Remover" : "Adicionar"} ${transaction.name} da seleção`
                : `${transaction.name} não participa da conferência`
              : `Ver detalhes de ${transaction.name}`
          }
          className="flex w-full min-w-0 items-center gap-3 text-left outline-none [-webkit-tap-highlight-color:transparent] [-webkit-touch-callout:none] focus-visible:rounded-md focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default"
          disabled={selectionMode && !selectable}
          onClick={() => {
            if (selectionMode) {
              if (selectable) onSelectionChange(!selected);
              return;
            }
            onView(transaction);
          }}
          type="button"
        >
          <span className="shrink-0">
            {isTransferPair ? (
              <TransferAvatar transaction={transaction} />
            ) : featuredLogo ? (
              <Image
                alt=""
                className="size-10 rounded-full object-contain"
                height={40}
                layout="fixed"
                src={featuredLogo}
                width={40}
              />
            ) : (
              <EstablishmentLogo
                categoryIcon={transaction.categoryIcon}
                editable={false}
                name={transaction.name}
                size={40}
              />
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 items-center gap-1">
              <span className="truncate font-medium text-sm">{transaction.name}</span>
              {transaction.currentInstallment && transaction.installmentCount ? (
                <span className="shrink-0 text-muted-foreground text-2xs">
                  {transaction.currentInstallment}/{transaction.installmentCount}
                </span>
              ) : null}
            </span>
            <span className="mt-1 flex min-w-0 items-center gap-1.5 text-muted-foreground text-xs">
              {showDate ? (
                <>
                  <span className="shrink-0">
                    {formatRowDate(getListDate(transaction, accountStatement))}
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              ) : null}
              {isTransferPair ? (
                <span
                  className="flex min-w-0 items-center gap-1"
                  title={`De ${transaction.sourceAccountName} para ${transaction.destinationAccountName}`}
                >
                  <span className="sr-only">De </span>
                  <span className="min-w-0 truncate">{transaction.sourceAccountName}</span>
                  <ArrowRight aria-hidden="true" className="size-3 shrink-0" />
                  <span className="sr-only"> para </span>
                  <span className="min-w-0 truncate">{transaction.destinationAccountName}</span>
                </span>
              ) : relationLogo ? (
                <Image
                  alt=""
                  className="size-4 shrink-0 rounded-full object-contain"
                  height={16}
                  layout="fixed"
                  src={relationLogo}
                  width={16}
                />
              ) : transaction.cardId || transaction.invoicePaymentCardName ? (
                <CreditCard aria-hidden="true" className="size-4 shrink-0" />
              ) : transaction.accountId || transaction.type === "transfer" ? (
                <Landmark aria-hidden="true" className="size-4 shrink-0" />
              ) : null}
              {isTransferPair ? null : (
                <span className="truncate">{transaction.categoryName ?? "Sem categoria"}</span>
              )}
              {transaction.budgetBucket ? (
                <>
                  <span aria-hidden="true">·</span>
                  <BudgetBucketIndicator bucket={transaction.budgetBucket} />
                </>
              ) : null}
            </span>
            {transaction.paymentMethod === "boleto" && transaction.boletoPaymentDate ? (
              <span className="mt-1 block text-muted-foreground text-xs">
                {accountStatement
                  ? null
                  : `Pago ${formatCompactDate(transaction.boletoPaymentDate)}`}
              </span>
            ) : null}
            <TransactionTags tagIds={transaction.tagIds} />
          </span>
          <span className="shrink-0 text-right">
            <MoneyValue
              amount={visibleAmount}
              className={cn(
                "block font-medium text-sm",
                transaction.type === "income" && "text-success",
                transaction.type === "transfer" && "text-info",
              )}
              showPositiveSign={shouldShowPositiveSign(transaction, visibleAmount)}
            />
            {transaction.paymentMethod !== "credit_card" && transaction.isSettled !== null ? (
              <span
                className={cn(
                  "mt-0.5 inline-flex items-center justify-end gap-1 text-xs",
                  transaction.isSettled ? "text-success" : "text-muted-foreground",
                )}
              >
                {transaction.isSettled ? (
                  <CircleCheck aria-hidden="true" className="size-3" />
                ) : (
                  <Circle aria-hidden="true" className="size-3" />
                )}
                {getTransactionSettlementShortLabel(transaction)}
              </span>
            ) : null}
            {transaction.settledAmount != null &&
            transaction.plannedAmount != null &&
            transaction.settledAmount !== transaction.plannedAmount ? (
              <span
                className="block text-muted-foreground text-xs"
                title={`Previsto total: ${transaction.plannedAmount.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`}
              >
                Valor ajustado
              </span>
            ) : null}
            {transaction.lateChargeAmount > 0 ? (
              <span className="block text-muted-foreground text-xs">
                + <MoneyValue amount={transaction.lateChargeAmount} /> de juros e multa
              </span>
            ) : null}
          </span>
        </button>
        {transaction.dueDate ? (
          <div className="mt-1 ml-13 text-muted-foreground text-xs">
            <TransactionDueDate transaction={transaction} />
          </div>
        ) : null}
      </div>
    </li>
  );
}

function getListDate(transaction: TransactionOutput, accountStatement = false) {
  return accountStatement
    ? (transaction.postingDate ?? transaction.purchaseDate)
    : transaction.purchaseDate;
}

function groupByListDate(transactions: TransactionOutput[], accountStatement?: boolean) {
  const groups = new Map<string, TransactionOutput[]>();
  for (const transaction of transactions) {
    const date = getListDate(transaction, accountStatement);
    groups.set(date, [...(groups.get(date) ?? []), transaction]);
  }
  return [...groups.entries()].map(([date, transactions]) => ({ date, transactions }));
}

function formatRowDate(value: string) {
  return formatDateInBrazil(dateOnlyToSafeInstant(value), {
    day: "2-digit",
    month: "short",
  }).replaceAll(".", "");
}

function formatGroupDate(value: string, today: string, yesterday: string) {
  if (value === today) return "Hoje";
  if (value === yesterday) return "Ontem";
  const label = formatDateInBrazil(dateOnlyToSafeInstant(value), {
    day: "2-digit",
    month: "long",
    weekday: "long",
  });
  return `${label.charAt(0).toLocaleUpperCase("pt-BR")}${label.slice(1)}`;
}
