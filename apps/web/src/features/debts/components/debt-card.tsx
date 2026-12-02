import type { DebtOutput } from "@openmonetis/validators/debts";
import { Handshake, History, Pencil, ReceiptText, RefreshCcw, Trash2, Wallet } from "lucide-react";
import { useState } from "react";
import { CardActionsMenu } from "@/components/card-actions-menu";
import { cardFooterActionClassName } from "@/components/card-footer-action";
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
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import {
  debtStatusLabels,
  describeDebtAgreementProgress,
  describeDebtSituation,
  formatDebtDate,
  getDebtStatusBadgeClassName,
  isDebtLate,
} from "../debts.presentation";

type DebtCardProps = {
  busy: boolean;
  debt: DebtOutput;
  onEdit: (debt: DebtOutput) => void;
  onOpenDetails: (debt: DebtOutput) => void;
  onPay: (debt: DebtOutput) => void;
  onRemove: (id: string) => Promise<void>;
  onRenegotiate: (debt: DebtOutput) => void;
  onUpdateBalance: (debt: DebtOutput) => void;
};

export function DebtCard({
  busy,
  debt,
  onEdit,
  onOpenDetails,
  onPay,
  onRemove,
  onRenegotiate,
  onUpdateBalance,
}: DebtCardProps) {
  const [removeOpen, setRemoveOpen] = useState(false);
  const late = isDebtLate(debt);
  const paid = debt.status === "paid";
  const open = debt.status === "open";
  const agreement = debt.agreement;
  const agreementProgress = describeDebtAgreementProgress(debt);

  return (
    <Card className="h-full gap-5 border" data-mobile-entity-card>
      <CardHeader className="gap-4">
        <div className="flex min-w-0 items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span
              className={cn(
                "grid size-10 shrink-0 place-items-center rounded-full",
                paid
                  ? "bg-success/10 text-success"
                  : late
                    ? "bg-destructive/10 text-destructive"
                    : "bg-brand/10 text-brand-strong",
              )}
            >
              <ReceiptText aria-hidden="true" className="size-5" />
            </span>
            <div className="min-w-0">
              <CardTitle className="truncate">{debt.name}</CardTitle>
              <p className="mt-0.5 truncate text-muted-foreground text-xs">
                Venceu em {formatDebtDate(debt.originalDueDate)}
                {debt.recordedAsExpense ? " · já registrada" : ""}
              </p>
            </div>
          </div>
          <Badge
            className={cn("shrink-0 font-mono", getDebtStatusBadgeClassName(debt))}
            variant="secondary"
          >
            {debtStatusLabels[debt.status]}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="grid flex-1 content-start gap-5">
        <div>
          <p className="font-mono text-muted-foreground text-xs">
            {paid ? "Total pago" : "Saldo devedor"}
          </p>
          <p className="mt-1 font-medium text-2xl">
            <MoneyValue
              amount={paid ? debt.paidAmount : debt.balance}
              className={paid ? "text-success" : late ? "text-destructive" : undefined}
            />
          </p>
          <p className="mt-2 flex flex-wrap gap-x-1 text-muted-foreground text-xs">
            <span>
              Original <MoneyValue amount={debt.originalAmount} />
            </span>
            {debt.accruedAmount !== 0 ? (
              <span className={debt.accruedAmount > 0 ? "text-destructive" : "text-success"}>
                · {debt.accruedAmount > 0 ? "juros" : "desconto"}{" "}
                <MoneyValue amount={Math.abs(debt.accruedAmount)} />
              </span>
            ) : null}
            {debt.agreementAdjustment !== 0 ? (
              <span className={debt.agreementAdjustment > 0 ? "text-destructive" : "text-success"}>
                · acordo {debt.agreementAdjustment > 0 ? "+" : "−"}
                <MoneyValue amount={Math.abs(debt.agreementAdjustment)} />
              </span>
            ) : null}
            {debt.paidAmount > 0 && !paid ? (
              <span className="text-success">
                · pago <MoneyValue amount={debt.paidAmount} />
              </span>
            ) : null}
          </p>
        </div>
        {agreement ? (
          <div className="grid gap-2">
            <div className="flex flex-wrap justify-between gap-2 text-xs">
              <span className="font-medium tabular-nums">{agreementProgress.label}</span>
              {debt.nextInstallment ? (
                <span
                  className={
                    debt.nextInstallment.isDownPayment
                      ? "font-medium text-brand-strong"
                      : "text-muted-foreground"
                  }
                >
                  {debt.nextInstallment.isDownPayment ? "Entrada de " : "Parcela de "}
                  <MoneyValue amount={debt.nextInstallment.amount} />
                </span>
              ) : null}
            </div>
            <Progress
              aria-label={agreementProgress.label}
              indicatorClassName={late ? "bg-warning" : "bg-brand"}
              value={agreementProgress.percentage}
            />
          </div>
        ) : null}
        <p
          className={cn(
            "text-pretty text-sm",
            paid
              ? "text-success"
              : late
                ? "text-destructive"
                : debt.nextInstallment?.isDownPayment
                  ? "font-medium text-brand-strong"
                  : "text-muted-foreground",
          )}
        >
          {describeDebtSituation(debt)}
        </p>
      </CardContent>
      <CardFooter className="mt-auto flex flex-wrap items-center gap-3 border-t pt-3">
        {paid ? null : (
          <button
            className={cn(cardFooterActionClassName, "whitespace-nowrap")}
            disabled={busy}
            onClick={() => onPay(debt)}
            type="button"
          >
            <Wallet aria-hidden="true" className="size-3.5 shrink-0" />
            {debt.nextInstallment
              ? debt.nextInstallment.isDownPayment
                ? "Pagar entrada"
                : `Pagar parcela ${debt.nextInstallment.number}`
              : "Pagar"}
          </button>
        )}
        {open ? (
          <button
            className={cardFooterActionClassName}
            disabled={busy}
            onClick={() => onUpdateBalance(debt)}
            type="button"
          >
            <RefreshCcw aria-hidden="true" className="size-3.5" /> Atualizar saldo
          </button>
        ) : null}
        <button
          className={cardFooterActionClassName}
          disabled={busy}
          onClick={() => onOpenDetails(debt)}
          type="button"
        >
          <History aria-hidden="true" className="size-3.5" /> Histórico
        </button>
        <CardActionsMenu disabled={busy} label={`Mais ações para ${debt.name}`}>
          {open ? (
            <DropdownMenuItem onClick={() => onRenegotiate(debt)}>
              <Handshake aria-hidden="true" /> Renegociar
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem onClick={() => onEdit(debt)}>
            <Pencil aria-hidden="true" /> Editar
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setRemoveOpen(true)} variant="destructive">
            <Trash2 aria-hidden="true" /> Excluir dívida
          </DropdownMenuItem>
        </CardActionsMenu>
      </CardFooter>
      <AlertDialog onOpenChange={setRemoveOpen} open={removeOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir dívida?</AlertDialogTitle>
            <AlertDialogDescription>
              {debt.paidAmount > 0
                ? `A dívida “${debt.name}” e o histórico serão excluídos. Os pagamentos registrados também saem das contas e dos lançamentos.`
                : `A dívida “${debt.name}” e o histórico serão excluídos. Nenhuma conta é alterada.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={() => {
                void onRemove(debt.id)
                  .then(() => setRemoveOpen(false))
                  .catch(() => {});
              }}
              variant="destructive"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
