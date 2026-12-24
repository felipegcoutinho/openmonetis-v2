import type { DebtOutput } from "@openmonetis/validators/debts";
import { useQuery } from "@tanstack/react-query";
import { CircleDollarSign, Percent, Plus, ReceiptText, RefreshCw, Wallet } from "lucide-react";
import { useState } from "react";
import { ProtectedRoute } from "@/components/auth/protected-route";
import { MoneyValue } from "@/components/money-value";
import { AppShell } from "@/components/navigation/app-shell";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { categoriesQueryOptions } from "@/features/categories/categories.queries";
import { toast } from "@/lib/toast";
import { useDeleteDebtMutation } from "../debts.mutations";
import { type DebtFilter, debtFilters, filterDebts } from "../debts.presentation";
import { debtsQueryOptions } from "../debts.queries";
import { DebtAgreementDialog } from "./debt-agreement-dialog";
import { DebtAgreementInstallmentsDialog } from "./debt-agreement-installments-dialog";
import { DebtBalanceDialog } from "./debt-balance-dialog";
import { DebtCard } from "./debt-card";
import { DebtDetailsSheet } from "./debt-details-sheet";
import { DebtDialog } from "./debt-dialog";
import { DebtPaymentDialog } from "./debt-payment-dialog";

type DebtAction =
  | { kind: "pay"; debtId: string; installmentNumber: number | null }
  | { kind: "balance" | "agreement" | "editInstallments" | "details"; debtId: string };

export function DebtsPage() {
  const debtsQuery = useQuery(debtsQueryOptions());
  const categoriesQuery = useQuery(categoriesQueryOptions());
  const deleteMutation = useDeleteDebtMutation();
  const [filter, setFilter] = useState<DebtFilter>("active");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingDebt, setEditingDebt] = useState<DebtOutput | null>(null);
  const [action, setAction] = useState<DebtAction | null>(null);
  const [details, setDetails] = useState<string | null>(null);
  const debts = debtsQuery.data?.items ?? [];
  const totals = debtsQuery.data?.totals;
  const categories = categoriesQuery.data ?? [];
  const filtered = filterDebts(debts, filter);
  const actionDebt = action ? debts.find((debt) => debt.id === action.debtId) : undefined;
  const detailsDebt = details ? debts.find((debt) => debt.id === details) : undefined;
  const installment =
    action?.kind === "pay" && action.installmentNumber !== null
      ? (actionDebt?.agreement?.installments.find(
          (item) => item.number === action.installmentNumber,
        ) ?? null)
      : null;

  function openNew() {
    setEditingDebt(null);
    setDialogOpen(true);
  }

  function closeAction(open: boolean) {
    if (!open) setAction(null);
  }

  async function remove(id: string) {
    try {
      await deleteMutation.mutateAsync(id);
      toast.success("Dívida excluída");
    } catch {
      toast.error("Não foi possível excluir a dívida.");
      throw new Error("Debt deletion failed");
    }
  }

  return (
    <ProtectedRoute>
      <AppShell>
        <section className="app-page project-container">
          <PageHeader
            mobileFloatingAction
            actions={
              <Button onClick={openNew} type="button">
                <Plus aria-hidden="true" className="size-4" /> Nova dívida
              </Button>
            }
            breadcrumbs={[
              { label: "Visão geral", href: "/dashboard" },
              { label: "Finanças" },
              { label: "Dívidas" },
            ]}
            description="Acompanhe contas vencidas, juros, pagamentos e acordos parcelados."
            icon={<ReceiptText aria-hidden="true" className="size-5" />}
            title="Dívidas"
          />

          {debtsQuery.isLoading ? (
            <div
              aria-label="Carregando dívidas"
              className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
              role="status"
            >
              <Skeleton className="h-64" />
              <Skeleton className="h-64" />
              <Skeleton className="h-64" />
            </div>
          ) : null}
          {debtsQuery.isError ? (
            <Card className="grid min-h-52 place-items-center border p-6 text-center">
              <div>
                <p className="font-medium">Não foi possível carregar as dívidas</p>
                <p className="mt-1 text-muted-foreground text-sm">
                  Verifique sua conexão e tente novamente.
                </p>
                <Button
                  className="mt-4"
                  onClick={() => void debtsQuery.refetch()}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  <RefreshCw aria-hidden="true" /> Tentar novamente
                </Button>
              </div>
            </Card>
          ) : null}
          {debtsQuery.isSuccess && totals ? (
            <>
              {debts.length > 0 ? (
                <section
                  aria-label="Resumo das dívidas"
                  className="grid grid-cols-2 gap-3 xl:grid-cols-4"
                >
                  <StatCard
                    caption={
                      totals.activeCount === 1
                        ? "1 dívida em aberto"
                        : `${totals.activeCount} dívidas em aberto`
                    }
                    icon={<ReceiptText />}
                    label="Total devido"
                    value={<MoneyValue amount={totals.balance} />}
                  />
                  <StatCard
                    icon={<CircleDollarSign />}
                    label="Valor original"
                    value={<MoneyValue amount={totals.originalAmount} />}
                  />
                  <StatCard
                    icon={<Percent />}
                    label="Juros"
                    value={
                      <MoneyValue
                        amount={totals.accruedAmount}
                        className={
                          totals.accruedAmount > 0
                            ? "text-destructive"
                            : totals.accruedAmount < 0
                              ? "text-success"
                              : undefined
                        }
                        showPositiveSign
                      />
                    }
                  />
                  <StatCard
                    icon={<Wallet />}
                    label="Já pago"
                    value={
                      <MoneyValue
                        amount={totals.paidAmount}
                        className={totals.paidAmount > 0 ? "text-success" : undefined}
                      />
                    }
                  />
                </section>
              ) : null}
              <Tabs
                onValueChange={(value) => {
                  const next = debtFilters.find((item) => item.value === value);
                  if (next) setFilter(next.value);
                }}
                value={filter}
              >
                <TabsList aria-label="Filtrar dívidas" variant="line">
                  {debtFilters.map((item) => (
                    <TabsTrigger key={item.value} value={item.value}>
                      {item.label}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
              {filtered.length > 0 ? (
                <section
                  aria-label="Lista de dívidas"
                  className="stagger-children grid gap-4 md:grid-cols-2 xl:grid-cols-3"
                >
                  {filtered.map((debt) => (
                    <DebtCard
                      busy={deleteMutation.isPending && deleteMutation.variables === debt.id}
                      debt={debt}
                      key={debt.id}
                      onEdit={(item) => {
                        setEditingDebt(item);
                        setDialogOpen(true);
                      }}
                      onOpenDetails={(item) => setDetails(item.id)}
                      onPay={(item) =>
                        setAction({
                          kind: "pay",
                          debtId: item.id,
                          installmentNumber: item.nextInstallment?.number ?? null,
                        })
                      }
                      onRemove={remove}
                      onRenegotiate={(item) => setAction({ kind: "agreement", debtId: item.id })}
                      onUpdateBalance={(item) => setAction({ kind: "balance", debtId: item.id })}
                    />
                  ))}
                </section>
              ) : (
                <Card className="grid min-h-60 place-items-center border p-6 text-center">
                  <div className="max-w-md">
                    <span className="mx-auto grid size-11 place-items-center rounded-full bg-muted text-muted-foreground">
                      <ReceiptText aria-hidden="true" className="size-5" />
                    </span>
                    <p className="mt-4 font-medium">
                      {debts.length === 0
                        ? "Nenhuma dívida registrada"
                        : filter === "active"
                          ? "Nenhuma dívida em aberto"
                          : "Nenhuma dívida neste filtro"}
                    </p>
                    <p className="mt-1 text-pretty text-muted-foreground text-sm">
                      {debts.length === 0
                        ? "Registre uma conta vencida para acompanhar juros, pagamentos e acordos."
                        : "Escolha outro filtro para ver suas dívidas."}
                    </p>
                    {debts.length === 0 ? (
                      <Button className="mt-4" onClick={openNew} size="sm" type="button">
                        <Plus aria-hidden="true" /> Registrar dívida
                      </Button>
                    ) : null}
                  </div>
                </Card>
              )}
            </>
          ) : null}
        </section>
        <DebtDialog
          categories={categories}
          debt={editingDebt}
          key={`${editingDebt?.id ?? "new"}-${dialogOpen ? "open" : "closed"}`}
          onOpenChange={(open) => {
            setDialogOpen(open);
            if (!open) setEditingDebt(null);
          }}
          open={dialogOpen}
        />
        {detailsDebt ? (
          <DebtDetailsSheet
            categories={categories}
            debt={detailsDebt}
            onEditInstallments={() =>
              setAction({ kind: "editInstallments", debtId: detailsDebt.id })
            }
            onOpenChange={(open) => {
              if (!open) setDetails(null);
            }}
            onPayInstallment={(item) =>
              setAction({ kind: "pay", debtId: detailsDebt.id, installmentNumber: item.number })
            }
            open
          />
        ) : null}
        {actionDebt && action?.kind === "pay" ? (
          <DebtPaymentDialog
            categories={categories}
            debt={actionDebt}
            installment={installment}
            key={`${actionDebt.id}-${action.installmentNumber ?? "free"}`}
            onOpenChange={closeAction}
            open
          />
        ) : null}
        {actionDebt && action?.kind === "balance" ? (
          <DebtBalanceDialog
            debt={actionDebt}
            key={actionDebt.id}
            onOpenChange={closeAction}
            open
          />
        ) : null}
        {actionDebt && action?.kind === "agreement" ? (
          <DebtAgreementDialog
            debt={actionDebt}
            key={actionDebt.id}
            onOpenChange={closeAction}
            open
          />
        ) : null}
        {actionDebt && action?.kind === "editInstallments" ? (
          <DebtAgreementInstallmentsDialog
            debt={actionDebt}
            key={`${actionDebt.id}-installments`}
            onOpenChange={closeAction}
            open
          />
        ) : null}
      </AppShell>
    </ProtectedRoute>
  );
}
