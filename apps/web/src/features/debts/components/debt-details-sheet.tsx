import { debtAgreementDownPaymentNumber } from "@openmonetis/domain/debts";
import type { CategoryOutput } from "@openmonetis/validators/categories";
import type { DebtOutput } from "@openmonetis/validators/debts";
import { CircleCheck, Clock, Pencil, Undo2, Wallet } from "lucide-react";
import { useState } from "react";
import { MobileSheetContent } from "@/components/forms/mobile-sheet-content";
import { MoneyValue } from "@/components/money-value";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetBody, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { CategoryIcon } from "@/features/categories/category-icons";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useUndoDebtChangeMutation } from "../debts.mutations";
import {
  debtStatusLabels,
  describeDebtEntry,
  describeDebtSituation,
  describeDebtUndo,
  formatDebtDate,
  formatDebtInstallmentLabel,
  getDebtDeltaTextClassName,
  getDebtErrorMessage,
  getDebtStatusBadgeClassName,
  isDebtLate,
} from "../debts.presentation";

type DebtInstallment = NonNullable<DebtOutput["nextInstallment"]>;

export function DebtDetailsSheet({
  categories = [],
  debt,
  onEditInstallments,
  onOpenChange,
  onPayInstallment,
  open,
}: {
  categories?: CategoryOutput[];
  debt: DebtOutput;
  onEditInstallments?: () => void;
  onOpenChange: (open: boolean) => void;
  onPayInstallment: (installment: DebtInstallment) => void;
  open: boolean;
}) {
  const undoMutation = useUndoDebtChangeMutation();
  const [undoOpen, setUndoOpen] = useState(false);
  const undoDescription = describeDebtUndo(debt);
  const entries = [...debt.entries].reverse();
  const late = isDebtLate(debt);
  const paid = debt.status === "paid";
  const paymentCategoryIcon = debt.paymentCategoryId
    ? (categories.find((category) => category.id === debt.paymentCategoryId)?.icon ?? null)
    : null;
  const summary = [
    {
      label: "Valor original",
      amount: debt.originalAmount,
      signed: false,
      labelClassName: "text-muted-foreground",
      valueClassName: "font-medium text-foreground",
    },
    {
      label: "Juros e correções",
      amount: debt.accruedAmount,
      signed: true,
      labelClassName:
        debt.accruedAmount > 0
          ? "text-destructive"
          : debt.accruedAmount < 0
            ? "text-success"
            : "text-muted-foreground",
      valueClassName: getDebtDeltaTextClassName(debt.accruedAmount),
    },
    ...(debt.agreementAdjustment !== 0
      ? [
          {
            label: "Ajuste do acordo",
            amount: debt.agreementAdjustment,
            signed: true,
            labelClassName: debt.agreementAdjustment > 0 ? "text-destructive" : "text-success",
            valueClassName: getDebtDeltaTextClassName(debt.agreementAdjustment),
          },
        ]
      : []),
    {
      label: "Já pago",
      amount: debt.paidAmount > 0 ? -debt.paidAmount : 0,
      signed: true,
      labelClassName: debt.paidAmount > 0 ? "text-success" : "text-muted-foreground",
      valueClassName: debt.paidAmount > 0 ? "font-medium text-success" : "text-muted-foreground",
    },
  ];

  async function undo() {
    try {
      await undoMutation.mutateAsync(debt.id);
      toast.success("Registro desfeito");
      setUndoOpen(false);
    } catch (error) {
      toast.error(getDebtErrorMessage(error));
    }
  }

  return (
    <Sheet onOpenChange={onOpenChange} open={open}>
      {/* Phones open the details as a page, so Back closes them. */}
      <MobileSheetContent mobileLayout="page">
        <SheetHeader>
          <SheetTitle className="text-balance">{debt.name}</SheetTitle>
          <SheetDescription className="flex flex-wrap items-center gap-2">
            <Badge
              className={cn("font-mono", getDebtStatusBadgeClassName(debt))}
              variant="secondary"
            >
              {debtStatusLabels[debt.status]}
            </Badge>
            <span>Venceu em {formatDebtDate(debt.originalDueDate)}</span>
          </SheetDescription>
        </SheetHeader>
        <SheetBody className="grid content-start gap-6">
          <section aria-label="Resumo da dívida" className="grid gap-3">
            <dl className="divide-y overflow-hidden rounded-xl border text-sm">
              {summary.map((row) => (
                <div
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                  key={row.label}
                >
                  <dt className={row.labelClassName}>{row.label}</dt>
                  <dd>
                    <MoneyValue
                      amount={row.amount}
                      className={row.valueClassName}
                      showPositiveSign={row.signed}
                    />
                  </dd>
                </div>
              ))}
              <div
                className={cn(
                  "flex items-center justify-between gap-3 px-3.5 py-3",
                  paid ? "bg-success/5" : late ? "bg-destructive/5" : "bg-muted/30",
                )}
              >
                <dt className="font-medium">Saldo devedor</dt>
                <dd>
                  <MoneyValue
                    amount={debt.balance}
                    className={cn(
                      "font-semibold",
                      paid ? "text-success" : late ? "text-destructive" : "text-foreground",
                    )}
                  />
                </dd>
              </div>
            </dl>
            <p
              className={cn(
                "text-pretty text-sm",
                paid
                  ? "font-medium text-success"
                  : late
                    ? "font-medium text-destructive"
                    : debt.nextInstallment?.isDownPayment
                      ? "font-medium text-brand-strong"
                      : "text-muted-foreground",
              )}
            >
              {describeDebtSituation(debt)}
            </p>
            <p className="text-pretty text-muted-foreground text-xs">
              {debt.recordedAsExpense ? (
                "O gasto já estava registrado: os pagamentos só saem da conta e não contam de novo nos relatórios."
              ) : debt.paymentCategoryName ? (
                <>
                  Os pagamentos contam como despesa em{" "}
                  <span className="inline-flex items-center gap-1 align-middle font-medium text-foreground">
                    <CategoryIcon
                      className="size-3.5 shrink-0 text-muted-foreground"
                      name={paymentCategoryIcon}
                    />
                    {debt.paymentCategoryName}
                  </span>
                  .
                </>
              ) : (
                "Os pagamentos contam como despesa."
              )}
              {debt.note ? ` ${debt.note}` : ""}
            </p>
          </section>

          {debt.agreement ? (
            <section aria-labelledby={`${debt.id}-agreement`} className="grid gap-2">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-mono text-muted-foreground text-xs" id={`${debt.id}-agreement`}>
                  Acordo ·{" "}
                  {debt.agreement.installments.some((item) => item.isDownPayment)
                    ? `Entrada + ${debt.agreement.installmentCount}x`
                    : `${debt.agreement.installmentCount}x`}
                  , total de <MoneyValue amount={debt.agreement.totalAmount} />
                </h3>
                {onEditInstallments &&
                debt.agreement.installments.some((installment) => !installment.isPaid) ? (
                  <Button onClick={onEditInstallments} size="sm" type="button" variant="ghost">
                    <Pencil aria-hidden="true" /> Editar parcelas
                  </Button>
                ) : null}
              </div>
              <ul className="divide-y overflow-hidden rounded-xl border">
                {debt.agreement.installments.map((installment) => (
                  <li
                    className={cn(
                      "flex items-center gap-3 px-3.5 py-2.5 transition-colors duration-150",
                      installment.isPaid
                        ? "bg-success/5"
                        : installment.isOverdue
                          ? "bg-destructive/5"
                          : installment.isDownPayment
                            ? "bg-brand/5"
                            : undefined,
                    )}
                    key={installment.number}
                  >
                    <span
                      className={cn(
                        "grid size-8 shrink-0 place-items-center rounded-full",
                        installment.isPaid
                          ? "bg-success/15 text-success"
                          : installment.isOverdue
                            ? "bg-destructive/15 text-destructive"
                            : installment.isDownPayment
                              ? "bg-brand/15 text-brand-strong"
                              : "bg-muted text-muted-foreground",
                      )}
                    >
                      {installment.isPaid ? (
                        <CircleCheck aria-hidden="true" className="size-4" />
                      ) : (
                        <Clock aria-hidden="true" className="size-4" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p
                        className={cn(
                          "font-medium text-sm tabular-nums",
                          installment.isPaid
                            ? "text-success"
                            : installment.isOverdue
                              ? "text-destructive"
                              : installment.isDownPayment
                                ? "text-brand-strong"
                                : "text-foreground",
                        )}
                      >
                        {formatDebtInstallmentLabel(installment, debt.agreement?.installmentCount)}
                      </p>
                      <p
                        className={cn(
                          "text-xs",
                          installment.isPaid
                            ? "font-medium text-success"
                            : installment.isOverdue
                              ? "font-medium text-destructive"
                              : "text-muted-foreground",
                        )}
                      >
                        {installment.isPaid
                          ? "Paga"
                          : installment.isOverdue
                            ? `Atrasada · venceu em ${formatDebtDate(installment.dueDate)}`
                            : `Vence em ${formatDebtDate(installment.dueDate)}`}
                      </p>
                    </div>
                    <MoneyValue
                      amount={installment.amount}
                      className={cn(
                        "shrink-0 font-medium text-sm",
                        installment.isPaid
                          ? "text-success"
                          : installment.isOverdue
                            ? "text-destructive"
                            : installment.isDownPayment
                              ? "text-brand-strong"
                              : "text-foreground",
                      )}
                    />
                    {installment.isPaid ? null : (
                      <Button
                        aria-label={
                          installment.isDownPayment
                            ? "Pagar entrada"
                            : `Pagar parcela ${installment.number}`
                        }
                        onClick={() => onPayInstallment(installment)}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        <Wallet aria-hidden="true" /> Pagar
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section aria-labelledby={`${debt.id}-history`} className="grid gap-2">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-mono text-muted-foreground text-xs" id={`${debt.id}-history`}>
                Histórico
              </h3>
              {undoDescription ? (
                <Button onClick={() => setUndoOpen(true)} size="sm" type="button" variant="ghost">
                  <Undo2 aria-hidden="true" /> Desfazer último registro
                </Button>
              ) : null}
            </div>
            {entries.length ? (
              <ul className="divide-y overflow-hidden rounded-xl border">
                {entries.map((entry) => {
                  const isDownPaymentEntry =
                    entry.kind === "payment" &&
                    entry.installmentNumber === debtAgreementDownPaymentNumber;
                  return (
                    <li className="flex items-center gap-3 px-3.5 py-2.5" key={entry.id}>
                      <div className="min-w-0 flex-1">
                        <p
                          className={cn(
                            "truncate text-sm",
                            isDownPaymentEntry
                              ? "font-medium text-brand-strong"
                              : entry.kind === "payment"
                                ? "font-medium text-success"
                                : "text-foreground",
                          )}
                        >
                          {describeDebtEntry(entry)}
                        </p>
                        <p className="truncate text-muted-foreground text-xs">
                          {[formatDebtDate(entry.date), entry.accountName]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                      <MoneyValue
                        amount={entry.amount}
                        className={cn(
                          "shrink-0 font-medium text-sm",
                          getDebtDeltaTextClassName(entry.amount),
                        )}
                        showPositiveSign
                      />
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="rounded-xl border border-dashed px-3.5 py-6 text-pretty text-center text-muted-foreground text-sm">
                Nenhum registro ainda. Atualize o saldo, pague ou renegocie para montar o histórico.
              </p>
            )}
          </section>
        </SheetBody>
      </MobileSheetContent>

      <AlertDialog onOpenChange={setUndoOpen} open={undoOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Desfazer último registro?</AlertDialogTitle>
            <AlertDialogDescription>{undoDescription}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={undoMutation.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={undoMutation.isPending}
              onClick={() => void undo()}
              variant="destructive"
            >
              Desfazer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Sheet>
  );
}
