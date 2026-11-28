import type { DebtOutput } from "@openmonetis/validators/debts";
import { CircleCheck, Clock, Undo2, Wallet } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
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
import { Button } from "@/components/ui/button";
import { Sheet, SheetBody, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useUndoDebtChangeMutation } from "../debts.mutations";
import {
  debtStatusLabels,
  describeDebtEntry,
  describeDebtSituation,
  describeDebtUndo,
  formatDebtDate,
  getDebtErrorMessage,
} from "../debts.presentation";

type DebtInstallment = NonNullable<DebtOutput["nextInstallment"]>;

export function DebtDetailsSheet({
  debt,
  onOpenChange,
  onPayInstallment,
  open,
}: {
  debt: DebtOutput;
  onOpenChange: (open: boolean) => void;
  onPayInstallment: (installment: DebtInstallment) => void;
  open: boolean;
}) {
  const undoMutation = useUndoDebtChangeMutation();
  const [undoOpen, setUndoOpen] = useState(false);
  const undoDescription = describeDebtUndo(debt);
  const entries = [...debt.entries].reverse();
  const summary = [
    { label: "Valor original", amount: debt.originalAmount },
    { label: "Juros e correções", amount: debt.accruedAmount, signed: true },
    ...(debt.agreementAdjustment !== 0
      ? [{ label: "Ajuste do acordo", amount: debt.agreementAdjustment, signed: true }]
      : []),
    { label: "Já pago", amount: debt.paidAmount > 0 ? -debt.paidAmount : 0, signed: true },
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
          <SheetTitle>{debt.name}</SheetTitle>
          <SheetDescription>
            {debtStatusLabels[debt.status]} · venceu em {formatDebtDate(debt.originalDueDate)}
          </SheetDescription>
        </SheetHeader>
        <SheetBody className="grid content-start gap-6">
          <section aria-label="Resumo da dívida" className="grid gap-3">
            <dl className="divide-y rounded-lg border text-sm">
              {summary.map((row) => (
                <div className="flex items-center justify-between gap-3 px-3 py-2" key={row.label}>
                  <dt className="text-muted-foreground">{row.label}</dt>
                  <dd>
                    <MoneyValue amount={row.amount} showPositiveSign={row.signed} />
                  </dd>
                </div>
              ))}
              <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                <dt className="font-medium">Saldo devedor</dt>
                <dd>
                  <MoneyValue amount={debt.balance} className="font-medium" />
                </dd>
              </div>
            </dl>
            <p className="text-muted-foreground text-sm">{describeDebtSituation(debt)}</p>
            <p className="text-muted-foreground text-xs">
              {debt.recordedAsExpense
                ? "O gasto já estava registrado: os pagamentos só saem da conta e não contam de novo nos relatórios."
                : `Os pagamentos contam como despesa${debt.paymentCategoryName ? ` em ${debt.paymentCategoryName}` : ""}.`}
              {debt.note ? ` ${debt.note}` : ""}
            </p>
          </section>

          {debt.agreement ? (
            <section aria-labelledby={`${debt.id}-agreement`} className="grid gap-2">
              <h3 className="font-mono text-muted-foreground text-xs" id={`${debt.id}-agreement`}>
                Acordo · {debt.agreement.installmentCount}x, total de{" "}
                <MoneyValue amount={debt.agreement.totalAmount} />
              </h3>
              <ul className="divide-y rounded-lg border">
                {debt.agreement.installments.map((installment) => (
                  <li className="flex items-center gap-3 px-3 py-2.5" key={installment.number}>
                    <span
                      className={cn(
                        "grid size-8 shrink-0 place-items-center rounded-full bg-muted",
                        installment.isPaid
                          ? "text-success"
                          : installment.isOverdue
                            ? "text-destructive"
                            : "text-muted-foreground",
                      )}
                    >
                      {installment.isPaid ? (
                        <CircleCheck aria-hidden="true" className="size-4" />
                      ) : (
                        <Clock aria-hidden="true" className="size-4" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm">
                        Parcela {installment.number} de {debt.agreement?.installmentCount}
                      </p>
                      <p
                        className={cn(
                          "text-xs",
                          installment.isOverdue ? "text-destructive" : "text-muted-foreground",
                        )}
                      >
                        {installment.isPaid
                          ? "Paga"
                          : installment.isOverdue
                            ? `Atrasada · venceu em ${formatDebtDate(installment.dueDate)}`
                            : `Vence em ${formatDebtDate(installment.dueDate)}`}
                      </p>
                    </div>
                    <MoneyValue amount={installment.amount} className="shrink-0 text-sm" />
                    {installment.isPaid ? null : (
                      <Button
                        aria-label={`Pagar parcela ${installment.number}`}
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
              <ul className="divide-y rounded-lg border">
                {entries.map((entry) => (
                  <li className="flex items-center gap-3 px-3 py-2.5" key={entry.id}>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">{describeDebtEntry(entry)}</p>
                      <p className="truncate text-muted-foreground text-xs">
                        {[formatDebtDate(entry.date), entry.accountName]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <MoneyValue
                      amount={entry.amount}
                      className="shrink-0 font-medium text-sm"
                      showPositiveSign
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-lg border border-dashed px-3 py-6 text-center text-muted-foreground text-sm">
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
