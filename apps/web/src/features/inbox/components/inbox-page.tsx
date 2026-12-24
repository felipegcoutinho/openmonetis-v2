import type { InboxClearableStatus, InboxItemStatus } from "@openmonetis/domain/inbox";
import type { InboxItemSummaryOutput, InboxMatchesOutput } from "@openmonetis/validators/inbox";
import type { InboxRuleSuggestionOutput } from "@openmonetis/validators/inbox-rules";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CheckCheck,
  Inbox,
  RefreshCw,
  Trash2,
  Workflow,
} from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { accountsQueryOptions } from "@/features/accounts/accounts.queries";
import { cardsQueryOptions } from "@/features/cards/cards.queries";
import { categoriesQueryOptions } from "@/features/categories/categories.queries";
import { InboxRulesDialog } from "@/features/inbox-rules/components/inbox-rules-dialog";
import { describeInboxRuleSuggestion } from "@/features/inbox-rules/inbox-rules.presentation";
import {
  inboxRuleSuggestionQueryOptions,
  inboxRulesQueryOptions,
} from "@/features/inbox-rules/inbox-rules.queries";
import { peopleQueryOptions } from "@/features/people/people.queries";
import { TransactionDialog } from "@/features/transactions/components/transaction-dialog";
import { toast } from "@/lib/toast";
import {
  useClearInboxItemsMutation,
  useConfirmInboxItemMutation,
  useConfirmSuggestedInboxItemsMutation,
  useDeleteInboxItemMutation,
  useDiscardInboxItemMutation,
  useDiscardInboxItemsMutation,
  useReconcileInboxItemMutation,
  useRestoreInboxItemMutation,
  useUnlinkInboxItemMutation,
} from "../inbox.mutations";
import {
  formatInboxBatchConfirmSummary,
  getInboxMatchStatusLabel,
  getInboxReconcileErrorMessage,
  getInboxSourceMatch,
  groupInboxItemsByDate,
  inboxStatusLabels,
} from "../inbox.presentation";
import {
  inboxItemMatchesQueryOptions,
  inboxItemsQueryOptions,
  inboxMatchStatusesQueryOptions,
} from "../inbox.queries";
import { InboxBatchConfirmDialog } from "./inbox-batch-confirm-dialog";
import { InboxClearDialog } from "./inbox-clear-dialog";
import { InboxDeleteDialog } from "./inbox-delete-dialog";
import { InboxDetailsDialog } from "./inbox-details-dialog";
import { InboxEmpty } from "./inbox-empty";
import { InboxFilters } from "./inbox-filters";
import { InboxItemCard } from "./inbox-item-card";
import { InboxLoading } from "./inbox-loading";
import { statuses } from "./inbox-page-options";
import { InboxPendingSummary } from "./inbox-pending-summary";
import { getProcessDefaults } from "./inbox-process-defaults";
import { InboxReconcileDialog } from "./inbox-reconcile-dialog";

export function InboxPage({
  notificationDate,
  page,
  sourceAppName,
  ruleId,
  rulesRequested = false,
  status,
  onSearchChange,
}: {
  notificationDate: string | undefined;
  page: number;
  sourceAppName: string | undefined;
  ruleId: string | undefined;
  rulesRequested?: boolean;
  status: InboxItemStatus;
  onSearchChange: (search: {
    status?: InboxItemStatus;
    page?: number;
    app?: string;
    date?: string;
    rule?: string;
    rules?: "open";
  }) => void;
}) {
  const query = useQuery(
    inboxItemsQueryOptions(status, sourceAppName, notificationDate, ruleId, page),
  );
  const pendingIds = status === "pending" ? (query.data?.items ?? []).map((item) => item.id) : [];
  // Inbox zero is celebrated only when it happens here, as the last pending capture is handled,
  // never on arriving at an inbox that was already empty.
  const pendingCount = query.data?.counts.pending;
  const [previousPending, setPreviousPending] = useState({ status, count: pendingCount });
  const [hasJustClearedInbox, setHasJustClearedInbox] = useState(false);
  if (status !== previousPending.status || pendingCount !== previousPending.count) {
    setPreviousPending({ status, count: pendingCount });
    setHasJustClearedInbox(
      status === previousPending.status && (previousPending.count ?? 0) > 0 && pendingCount === 0,
    );
  }
  const matchStatusesQuery = useQuery(inboxMatchStatusesQueryOptions(pendingIds));
  const matchStatusById = new Map(
    (matchStatusesQuery.data?.items ?? []).map((match) => [match.id, match]),
  );
  const rulesQuery = useQuery(inboxRulesQueryOptions());
  const hasActiveRules = (rulesQuery.data?.items ?? []).some((rule) => rule.isActive);
  const queryClient = useQueryClient();
  const accountsQuery = useQuery(accountsQueryOptions());
  const cardsQuery = useQuery(cardsQueryOptions());
  const categoriesQuery = useQuery(categoriesQueryOptions());
  const peopleQuery = useQuery(peopleQueryOptions());
  const peopleByRuleId = new Map(
    (rulesQuery.data?.items ?? []).flatMap((rule) => {
      const person = peopleQuery.data?.find((person) => person.id === rule.person?.id);
      return person ? [[rule.id, person] as const] : [];
    }),
  );
  const discardMutation = useDiscardInboxItemMutation();
  const discardManyMutation = useDiscardInboxItemsMutation();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selectableItems = status === "pending" ? (query.data?.items ?? []) : [];
  const selectedItemIds = selectedIds.filter((id) =>
    selectableItems.some((item) => item.id === id),
  );
  const allSelected =
    selectableItems.length > 0 && selectedItemIds.length === selectableItems.length;
  const restoreMutation = useRestoreInboxItemMutation();
  const reconcileMutation = useReconcileInboxItemMutation();
  const unlinkMutation = useUnlinkInboxItemMutation();
  const confirmMutation = useConfirmInboxItemMutation();
  const confirmSuggestedMutation = useConfirmSuggestedInboxItemsMutation();
  const deleteMutation = useDeleteInboxItemMutation();
  const clearMutation = useClearInboxItemsMutation();
  const [batchConfirmOpen, setBatchConfirmOpen] = useState(false);
  const [detailsItemId, setDetailsItemId] = useState<string | null>(null);
  const [processItem, setProcessItem] = useState<InboxItemSummaryOutput | null>(null);
  const [processSuggestion, setProcessSuggestion] = useState<InboxRuleSuggestionOutput | null>(
    null,
  );
  const [matchItem, setMatchItem] = useState<{
    item: InboxItemSummaryOutput;
    matches: InboxMatchesOutput;
  } | null>(null);
  const [resolvingItemId, setResolvingItemId] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(rulesRequested);
  const [deleteItem, setDeleteItem] = useState<InboxItemSummaryOutput | null>(null);
  const [clearStatus, setClearStatus] = useState<InboxClearableStatus | null>(null);
  const dataSourcesReady =
    accountsQuery.data && cardsQuery.data && categoriesQuery.data && peopleQuery.data;

  async function discard(id: string) {
    try {
      await discardMutation.mutateAsync(id);
      toast.success("Captura descartada", {
        action: { label: "Desfazer", onClick: () => void restore(id) },
      });
    } catch {
      toast.error("Não foi possível descartar o item.");
    }
  }

  function toggleSelected(id: string, checked: boolean) {
    setSelectedIds((ids) =>
      checked ? [...new Set([...ids, id])] : ids.filter((selectedId) => selectedId !== id),
    );
  }

  async function discardSelected() {
    try {
      const result = await discardManyMutation.mutateAsync(selectedItemIds);
      setSelectedIds([]);
      toast.success(
        result.discardedCount === 1
          ? "1 captura descartada"
          : `${result.discardedCount} capturas descartadas`,
      );
    } catch {
      toast.error("Não foi possível descartar as capturas selecionadas.");
    }
  }

  async function confirmSuggested(ids: string[]) {
    try {
      const idempotencyKey =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : undefined;
      const result = await confirmSuggestedMutation.mutateAsync({ ids, idempotencyKey });
      setBatchConfirmOpen(false);
      setSelectedIds([]);
      const summary = formatInboxBatchConfirmSummary(result);
      if (result.failedCount === 0) {
        toast.success(summary);
      } else if (result.confirmedCount > 0) {
        toast.warning(summary);
      } else {
        toast.info(summary);
      }
    } catch {
      toast.error("Não foi possível confirmar as capturas sugeridas.");
    }
  }

  async function restore(id: string) {
    try {
      await restoreMutation.mutateAsync(id);
      toast.success("Item restaurado para pendentes");
    } catch {
      toast.error("Não foi possível restaurar o item.");
    }
  }

  async function remove(item: InboxItemSummaryOutput) {
    try {
      await deleteMutation.mutateAsync(item.id);
      toast.success("Captura excluída");
      setDeleteItem(null);
    } catch {
      toast.error("Não foi possível excluir o item.");
    }
  }

  async function clearAll() {
    if (!clearStatus) return;

    try {
      const result = await clearMutation.mutateAsync(clearStatus);
      toast.success(
        `${result.deletedCount} ${result.deletedCount === 1 ? "captura excluída" : "capturas excluídas"}`,
      );
      setClearStatus(null);
      onSearchChange({ page: undefined, app: undefined, date: undefined, rule: undefined });
    } catch {
      toast.error("Não foi possível limpar o histórico.");
    }
  }

  async function startProcessing(item: InboxItemSummaryOutput) {
    setResolvingItemId(item.id);
    const [suggestion, matches] = await Promise.all([
      queryClient.fetchQuery(inboxRuleSuggestionQueryOptions(item.id)).catch(() => {
        toast.info("As regras não puderam ser verificadas. Revise os campos normalmente.");
        return null;
      }),
      // Without the search the capture can still be reviewed; it only loses the duplicate check.
      queryClient.fetchQuery(inboxItemMatchesQueryOptions(item.id)).catch(() => null),
    ]);
    setResolvingItemId(null);
    setProcessSuggestion(suggestion);
    if (matches?.candidates.length) {
      setMatchItem({ item, matches });
      return;
    }
    setProcessItem(item);
  }

  function createInsteadOfReconciling() {
    if (!matchItem) return;
    setProcessItem(matchItem.item);
    setMatchItem(null);
  }

  async function reconcile(transactionId: string) {
    if (!matchItem) return false;
    try {
      await reconcileMutation.mutateAsync({ id: matchItem.item.id, transactionId });
      toast.success("Captura conciliada com o lançamento existente");
      setMatchItem(null);
      setProcessSuggestion(null);
      return true;
    } catch (error) {
      toast.error(getInboxReconcileErrorMessage(error));
      return false;
    }
  }

  async function unlink(id: string) {
    try {
      await unlinkMutation.mutateAsync(id);
      toast.success("Vínculo desfeito. A captura voltou para as pendentes.");
    } catch {
      toast.error("Não foi possível desfazer o vínculo.");
    }
  }

  const processDefaults = processItem
    ? getProcessDefaults(
        processItem,
        accountsQuery.data ?? [],
        cardsQuery.data ?? [],
        processSuggestion,
      )
    : undefined;

  return (
    <section className="app-page project-container min-w-0">
      <PageHeader
        breadcrumbs={[
          { label: "Visão geral", href: "/dashboard" },
          { label: "Lançamentos" },
          { label: "Caixa de entrada" },
        ]}
        description="Revise as capturas do Companion antes de transformá-las em lançamentos."
        icon={<Inbox aria-hidden="true" className="size-5" />}
        title="Caixa de entrada"
        actions={
          <Button onClick={() => setRulesOpen(true)} variant="outline">
            <Workflow aria-hidden="true" /> Regras
          </Button>
        }
      />

      <InboxPendingSummary
        isError={query.isError}
        isLoading={query.isLoading}
        summary={query.data?.pendingSummary}
      />

      <Tabs
        className="min-w-0 max-w-full gap-0"
        onValueChange={(value) =>
          onSearchChange({
            status: value as InboxItemStatus,
            page: undefined,
            app: undefined,
            date: undefined,
            rule: undefined,
          })
        }
        value={status}
      >
        <div className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-end lg:justify-between lg:border-border lg:border-b">
          <div className="scroll-fade-x min-w-0 max-w-full snap-x overflow-x-auto scrollbar-none lg:shrink-0 [&_[data-slot=tabs-trigger]]:snap-start">
            <TabsList className="min-w-max lg:border-b-0" variant="line">
              {statuses.map((itemStatus) => (
                <TabsTrigger key={itemStatus} value={itemStatus}>
                  {inboxStatusLabels[itemStatus]}
                  <Badge variant={itemStatus === "pending" ? "secondary" : "outline"}>
                    {query.data?.counts[itemStatus] ?? 0}
                  </Badge>
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          {query.data ? (
            <div className="flex min-w-0 flex-wrap items-center gap-2 lg:justify-end lg:pb-1.5">
              <InboxFilters
                accounts={accountsQuery.data ?? []}
                cards={cardsQuery.data ?? []}
                notificationDate={notificationDate}
                notificationDates={query.data.notificationDates}
                onRuleChange={(rule) => onSearchChange({ rule, page: undefined })}
                onDateChange={(date) => onSearchChange({ date, page: undefined })}
                onSourceChange={(app) => onSearchChange({ app, date: undefined, page: undefined })}
                sourceAppName={sourceAppName}
                sourceApps={query.data.sourceApps}
                ruleId={ruleId}
                rules={rulesQuery.data?.items.filter((rule) => rule.isActive) ?? []}
              />
              {status !== "pending" ? (
                <Button
                  disabled={query.data.counts[status] === 0}
                  onClick={() => setClearStatus(status)}
                  type="button"
                  variant="outline"
                >
                  <Trash2 aria-hidden="true" /> Excluir histórico
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      </Tabs>

      {query.isLoading ? <InboxLoading /> : null}
      {query.isError ? (
        <Card>
          <CardContent className="grid place-items-center py-12 text-center">
            <p className="font-medium text-sm">Não foi possível carregar as capturas.</p>
            <Button className="mt-3" onClick={() => void query.refetch()} variant="outline">
              <RefreshCw aria-hidden="true" /> Tentar novamente
            </Button>
          </CardContent>
        </Card>
      ) : null}
      {query.data && !query.isError ? (
        query.data.items.length ? (
          <div className="grid gap-7">
            {status === "pending" ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border bg-card px-4 py-2.5">
                <div className="flex items-center gap-2 text-sm">
                  <Checkbox
                    aria-label="Selecionar todas as capturas desta página"
                    checked={allSelected}
                    onCheckedChange={(checked) =>
                      setSelectedIds(checked === true ? selectableItems.map((item) => item.id) : [])
                    }
                  />
                  {selectedItemIds.length
                    ? `${selectedItemIds.length} ${selectedItemIds.length === 1 ? "selecionada" : "selecionadas"}`
                    : "Selecionar página"}
                </div>
                {selectedItemIds.length ? (
                  <Button
                    className="animate-in fade-in-0 slide-in-from-left-2 duration-200 motion-reduce:animate-none"
                    disabled={discardManyMutation.isPending}
                    onClick={() => void discardSelected()}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    <Trash2 aria-hidden="true" />
                    {discardManyMutation.isPending ? "Descartando…" : "Descartar selecionadas"}
                  </Button>
                ) : null}
                {hasActiveRules ? (
                  <Button
                    className="sm:ml-auto"
                    disabled={confirmSuggestedMutation.isPending}
                    onClick={() => setBatchConfirmOpen(true)}
                    size="sm"
                    type="button"
                    variant="secondary"
                  >
                    <CheckCheck aria-hidden="true" /> Confirmar sugeridas
                  </Button>
                ) : null}
              </div>
            ) : null}
            {groupInboxItemsByDate(query.data.items).map((group) => (
              <section aria-labelledby={`inbox-date-${group.dateKey}`} key={group.dateKey}>
                <div className="mb-2 flex items-center gap-2 text-muted-foreground">
                  <CalendarDays aria-hidden="true" className="size-4" />
                  <h2 className="font-medium text-sm" id={`inbox-date-${group.dateKey}`}>
                    {group.label}
                  </h2>
                  <span className="text-xs tabular-nums">
                    · {group.items.length} {group.items.length === 1 ? "captura" : "capturas"}
                  </span>
                </div>
                <div className="grid gap-3">
                  {group.items.map((item) => {
                    const sourceMatch = getInboxSourceMatch(
                      item.sourceAppName,
                      accountsQuery.data ?? [],
                      cardsQuery.data ?? [],
                    );
                    return (
                      <InboxItemCard
                        item={item}
                        matchLabel={getInboxMatchStatusLabel(matchStatusById.get(item.id))}
                        peopleByRuleId={peopleByRuleId}
                        key={item.id}
                        onDelete={() => setDeleteItem(item)}
                        onDetails={() => setDetailsItemId(item.id)}
                        onDiscard={() => void discard(item.id)}
                        onProcess={() => void startProcessing(item)}
                        onRestore={() => void restore(item.id)}
                        onUnlink={() => void unlink(item.id)}
                        selection={
                          status === "pending"
                            ? {
                                checked: selectedItemIds.includes(item.id),
                                onCheckedChange: (checked) => toggleSelected(item.id, checked),
                              }
                            : undefined
                        }
                        processing={
                          (discardManyMutation.isPending && selectedItemIds.includes(item.id)) ||
                          (discardMutation.isPending && discardMutation.variables === item.id) ||
                          (restoreMutation.isPending && restoreMutation.variables === item.id) ||
                          (unlinkMutation.isPending && unlinkMutation.variables === item.id) ||
                          resolvingItemId === item.id
                        }
                        sourceMatch={sourceMatch}
                      />
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <InboxEmpty
            celebrate={hasJustClearedInbox}
            filtered={Boolean(sourceAppName || notificationDate || ruleId)}
            status={status}
          />
        )
      ) : null}

      {query.data && query.data.totalPages > 1 ? (
        <nav aria-label="Paginação" className="flex items-center justify-between gap-3">
          <p className="text-muted-foreground text-sm">
            Página {query.data.page} de {query.data.totalPages}
          </p>
          <div className="flex gap-2">
            <Button
              disabled={page <= 1}
              onClick={() => onSearchChange({ page: page - 1 })}
              size="sm"
              variant="outline"
            >
              <ArrowLeft aria-hidden="true" /> Anterior
            </Button>
            <Button
              disabled={page >= query.data.totalPages}
              onClick={() => onSearchChange({ page: page + 1 })}
              size="sm"
              variant="outline"
            >
              Próxima <ArrowRight aria-hidden="true" />
            </Button>
          </div>
        </nav>
      ) : null}

      <InboxDetailsDialog
        itemId={detailsItemId}
        onOpenChange={(open) => !open && setDetailsItemId(null)}
      />

      <InboxReconcileDialog
        item={matchItem?.item ?? null}
        matches={matchItem?.matches ?? null}
        onCreateNew={createInsteadOfReconciling}
        onOpenChange={(open) => {
          if (!open) {
            setMatchItem(null);
            setProcessSuggestion(null);
          }
        }}
        onReconcile={reconcile}
      />

      {dataSourcesReady ? (
        <TransactionDialog
          accounts={accountsQuery.data}
          // A capture records one purchase; the API refuses to turn it into a recurring rule.
          allowedConditions={["single", "installment"]}
          cards={cardsQuery.data}
          categories={categoriesQuery.data}
          createDefaults={processDefaults}
          createDescription={`${describeInboxRuleSuggestion(processSuggestion) ?? "Confira os dados capturados e complete o que faltar."} Ao confirmar, será criado um lançamento e a captura sairá das pendentes.`}
          createTitle="Revisar captura"
          defaultType="expense"
          key={processItem?.id ?? "closed"}
          onCreate={async (data) => {
            if (!processItem) throw new Error("inbox_item_not_selected");
            return confirmMutation.mutateAsync({
              id: processItem.id,
              data,
            });
          }}
          onCreated={() => {
            toast.success("Captura confirmada");
          }}
          onOpenChange={(open) => {
            if (!open) {
              setProcessItem(null);
              setProcessSuggestion(null);
            }
          }}
          open={Boolean(processItem)}
          people={peopleQuery.data}
          showTypeSelector
          submitLabel="Confirmar e criar lançamento"
          transaction={null}
        />
      ) : null}

      <InboxRulesDialog
        categories={categoriesQuery.data ?? []}
        onOpenChange={(open) => {
          setRulesOpen(open);
          if (!open && rulesRequested) onSearchChange({ rules: undefined });
        }}
        open={rulesOpen}
        people={peopleQuery.data ?? []}
      />

      <InboxDeleteDialog
        deleteItem={deleteItem}
        setDeleteItem={setDeleteItem}
        deleteMutation={deleteMutation}
        remove={remove}
      />

      <InboxClearDialog
        clearStatus={clearStatus}
        setClearStatus={setClearStatus}
        clearMutation={clearMutation}
        clearAll={clearAll}
        query={query}
      />

      <InboxBatchConfirmDialog
        confirming={confirmSuggestedMutation.isPending}
        notificationDate={notificationDate}
        onConfirm={confirmSuggested}
        onOpenChange={setBatchConfirmOpen}
        open={batchConfirmOpen}
        ruleId={ruleId}
        sourceAppName={sourceAppName}
      />
    </section>
  );
}
