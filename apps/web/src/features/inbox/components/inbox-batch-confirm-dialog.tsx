import type { InboxSuggestedConfirmationsOutput } from "@openmonetis/validators/inbox";
import { useQuery } from "@tanstack/react-query";
import { CheckCheck, ChevronDown, Info, RefreshCw, Workflow } from "lucide-react";
import { useId, useState } from "react";
import { MobileFormContent as DialogContent } from "@/components/forms/mobile-form-content";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatCurrency } from "@/lib/money-presentation";
import {
  formatInboxAmount,
  formatInboxBatchSkipReasons,
  formatInboxMatchDate,
  getInboxBatchSkipReasonLabel,
} from "../inbox.presentation";
import { inboxSuggestedConfirmationsQueryOptions } from "../inbox.queries";
import { InboxSourceLogo } from "./inbox-source-logo";

export function InboxBatchConfirmDialog({
  open,
  onOpenChange,
  sourceAppName,
  notificationDate,
  ruleId,
  confirming,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sourceAppName: string | undefined;
  notificationDate: string | undefined;
  ruleId: string | undefined;
  confirming: boolean;
  onConfirm: (ids: string[]) => Promise<void>;
}) {
  const previewQuery = useQuery(
    inboxSuggestedConfirmationsQueryOptions({ sourceAppName, notificationDate, ruleId }, open),
  );
  const [deselectedIds, setDeselectedIds] = useState<string[]>([]);

  const items = previewQuery.data?.items ?? [];
  const selectedItems = items.filter((item) => !deselectedIds.includes(item.id));
  const allSelected = items.length > 0 && selectedItems.length === items.length;
  const totalSelectedAmount =
    selectedItems.reduce((sum, item) => sum + Math.round(item.amount * 100), 0) / 100;

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen && confirming) return;
    if (!nextOpen) setDeselectedIds([]);
    onOpenChange(nextOpen);
  }

  function toggleItem(id: string, checked: boolean) {
    setDeselectedIds((current) =>
      checked ? current.filter((itemId) => itemId !== id) : [...new Set([...current, id])],
    );
  }

  function toggleAll(checked: boolean) {
    setDeselectedIds(checked ? [] : items.map((item) => item.id));
  }

  return (
    <Dialog onOpenChange={handleOpenChange} open={open}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Confirmar sugeridas em lote</DialogTitle>
          <DialogDescription>
            Revise as capturas prontas com sugestões de regras antes de criar os lançamentos. O que
            ficar desmarcado ou fora desta lista continua na fila pendente.
          </DialogDescription>
        </DialogHeader>

        {previewQuery.isLoading ? (
          <div className="py-10 text-center text-muted-foreground text-sm">
            Verificando regras, destinos e conciliações…
          </div>
        ) : previewQuery.isError ? (
          <div className="grid place-items-center gap-3 py-8 text-center">
            <p className="font-medium text-sm">
              Não foi possível preparar a lista de confirmações sugeridas.
            </p>
            <Button onClick={() => void previewQuery.refetch()} size="sm" variant="outline">
              <RefreshCw aria-hidden="true" /> Tentar novamente
            </Button>
          </div>
        ) : previewQuery.data ? (
          <BatchPreviewBody
            allSelected={allSelected}
            confirming={confirming}
            data={previewQuery.data}
            deselectedIds={deselectedIds}
            onToggleAll={toggleAll}
            onToggleItem={toggleItem}
            selectedCount={selectedItems.length}
            totalSelectedAmount={totalSelectedAmount}
          />
        ) : null}

        <DialogFooter>
          <Button
            disabled={confirming}
            onClick={() => handleOpenChange(false)}
            type="button"
            variant="outline"
          >
            Cancelar
          </Button>
          <Button
            disabled={
              confirming ||
              previewQuery.isLoading ||
              previewQuery.isError ||
              selectedItems.length === 0
            }
            onClick={() => void onConfirm(selectedItems.map((item) => item.id))}
            type="button"
          >
            <CheckCheck aria-hidden="true" />
            {confirming
              ? "Confirmando…"
              : selectedItems.length === 1
                ? "Confirmar 1 captura"
                : `Confirmar ${selectedItems.length} capturas`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BatchPreviewBody({
  allSelected,
  confirming,
  data,
  deselectedIds,
  onToggleAll,
  onToggleItem,
  selectedCount,
  totalSelectedAmount,
}: {
  allSelected: boolean;
  confirming: boolean;
  data: InboxSuggestedConfirmationsOutput;
  deselectedIds: string[];
  onToggleAll: (checked: boolean) => void;
  onToggleItem: (id: string, checked: boolean) => void;
  selectedCount: number;
  totalSelectedAmount: number;
}) {
  const selectAllId = useId();
  const skipReasons = formatInboxBatchSkipReasons(data.skippedByReason);

  if (data.items.length === 0) {
    return (
      <div className="grid gap-3 rounded-lg border bg-muted/30 p-5 text-sm">
        <p className="font-medium">Nenhuma captura pronta para confirmação em lote.</p>
        {skipReasons.length > 0 ? (
          <p className="text-muted-foreground">
            Ficaram na fila normal: {skipReasons.join(" · ")}.
          </p>
        ) : (
          <p className="text-muted-foreground">
            Crie regras ativas e garanta que o app corresponda a uma única conta ou cartão.
          </p>
        )}
        <SkippedItemsDetails skippedCount={data.skippedCount} skippedItems={data.skippedItems} />
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-sm">
        <div className="flex items-center gap-2">
          <Checkbox
            aria-label="Selecionar todas as capturas sugeridas"
            checked={allSelected}
            disabled={confirming}
            id={selectAllId}
            onCheckedChange={(checked) => onToggleAll(checked === true)}
          />
          <label className="cursor-pointer" htmlFor={selectAllId}>
            {selectedCount} de {data.items.length}{" "}
            {data.items.length === 1 ? "selecionada" : "selecionadas"}
          </label>
        </div>
        <span className="font-semibold tabular-nums">{formatCurrency(totalSelectedAmount)}</span>
      </div>

      <div className="grid max-h-[50vh] gap-2 overflow-y-auto pr-1">
        {data.items.map((item) => {
          const checked = !deselectedIds.includes(item.id);
          const itemCheckboxId = `${selectAllId}-${item.id}`;
          return (
            <div
              className="flex items-start gap-3 rounded-lg border bg-card p-3 transition-colors hover:bg-accent/40"
              key={item.id}
            >
              <Checkbox
                aria-label={`Selecionar ${item.name}`}
                checked={checked}
                className="mt-1"
                disabled={confirming}
                id={itemCheckboxId}
                onCheckedChange={(value) => onToggleItem(item.id, value === true)}
              />
              <InboxSourceLogo className="mt-0.5 size-8" match={item.source} size={32} />
              <label className="min-w-0 flex-1 cursor-pointer" htmlFor={itemCheckboxId}>
                <div className="flex items-start justify-between gap-2">
                  <p className="truncate font-medium text-sm">{item.name}</p>
                  <span className="shrink-0 font-semibold text-sm tabular-nums">
                    {formatCurrency(item.amount)}
                  </span>
                </div>
                <p className="mt-0.5 text-muted-foreground text-xs">
                  {formatInboxMatchDate(item.purchaseDate)} ·{" "}
                  {item.source.kind === "card" ? "Cartão" : "Conta"} {item.source.name}
                  {item.source.kind === "account" ? " · Pix efetivado" : ""}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {item.category ? (
                    <Badge variant="secondary">{item.category.name}</Badge>
                  ) : (
                    <Badge variant="outline">Sem categoria</Badge>
                  )}
                  <Badge variant="outline">
                    {item.person.name}
                    {item.usedDefaultPerson ? " (padrão)" : ""}
                  </Badge>
                  {item.appliedRules.map((rule) => (
                    <Badge className="gap-1 font-normal" key={rule.id} variant="outline">
                      <Workflow aria-hidden="true" className="size-3" />
                      {rule.name}
                    </Badge>
                  ))}
                </div>
              </label>
            </div>
          );
        })}
      </div>

      {data.skippedCount > 0 || data.hasMore ? (
        <div className="grid gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-muted-foreground text-xs">
          <div className="flex items-start gap-2">
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <div className="grid gap-0.5">
              {data.skippedCount > 0 ? (
                <p>
                  {data.skippedCount}{" "}
                  {data.skippedCount === 1
                    ? "captura ficou na fila normal"
                    : "capturas ficaram na fila normal"}
                  {skipReasons.length ? `: ${skipReasons.join(" · ")}.` : "."}
                </p>
              ) : null}
              {data.hasMore ? (
                <p>
                  Exibindo as primeiras {data.items.length} prontas. Após confirmar, abra novamente
                  para o restante.
                </p>
              ) : null}
            </div>
          </div>
          <SkippedItemsDetails skippedCount={data.skippedCount} skippedItems={data.skippedItems} />
        </div>
      ) : null}
    </div>
  );
}

function SkippedItemsDetails({
  skippedCount,
  skippedItems,
}: {
  skippedCount: number;
  skippedItems: InboxSuggestedConfirmationsOutput["skippedItems"];
}) {
  if (skippedItems.length === 0) return null;

  return (
    <details className="group border-border/60 border-t pt-2 text-xs">
      <summary className="flex cursor-pointer list-none items-center gap-1 font-medium text-foreground/80 hover:text-foreground">
        <ChevronDown
          aria-hidden="true"
          className="size-3.5 transition-transform group-open:rotate-180"
        />
        Ver itens mantidos na fila ({skippedCount})
      </summary>
      <ul className="mt-2 grid max-h-36 gap-1.5 overflow-y-auto pr-1 text-muted-foreground">
        {skippedItems.map((item) => {
          const amount = formatInboxAmount(item.amount);
          return (
            <li className="flex items-baseline justify-between gap-2" key={item.id}>
              <span className="truncate text-foreground/90">
                {item.name ?? "Notificação sem nome"}
                {amount ? (
                  <span className="ml-1.5 text-muted-foreground tabular-nums">{amount}</span>
                ) : null}
              </span>
              <span className="shrink-0 text-right">
                {getInboxBatchSkipReasonLabel(item.reason)}
              </span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
