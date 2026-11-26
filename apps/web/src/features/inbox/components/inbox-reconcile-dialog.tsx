import type { InboxItemSummaryOutput, InboxMatchesOutput } from "@openmonetis/validators/inbox";
import { useForm } from "@tanstack/react-form";
import { Link2, Plus } from "lucide-react";
import { useId } from "react";
import { MobileFormContent as DialogContent } from "@/components/forms/mobile-form-content";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { formatCurrency } from "@/lib/money-presentation";
import {
  formatInboxAmount,
  formatInboxMatchDate,
  formatInboxMatchDayDistance,
  formatInboxTimestamp,
  getInboxItemTitle,
  getInboxMatchesDescription,
  getInboxMatchReference,
  getInboxMatchSourceLabel,
} from "../inbox.presentation";

/**
 * Offered before creating a transaction from a capture when the user may already have registered
 * it. Nothing is chosen for them when candidates are close: the user picks or creates a new one.
 */
export function InboxReconcileDialog({
  item,
  matches,
  onCreateNew,
  onOpenChange,
  onReconcile,
}: {
  item: InboxItemSummaryOutput | null;
  matches: InboxMatchesOutput | null;
  onCreateNew: () => void;
  onOpenChange: (open: boolean) => void;
  onReconcile: (transactionId: string) => Promise<boolean>;
}) {
  const open = Boolean(item && matches?.candidates.length);
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        {item && matches ? (
          <InboxReconcileForm
            item={item}
            key={item.id}
            matches={matches}
            onCreateNew={onCreateNew}
            onReconcile={onReconcile}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function InboxReconcileForm({
  item,
  matches,
  onCreateNew,
  onReconcile,
}: {
  item: InboxItemSummaryOutput;
  matches: InboxMatchesOutput;
  onCreateNew: () => void;
  onReconcile: (transactionId: string) => Promise<boolean>;
}) {
  const id = useId();
  const form = useForm({
    defaultValues: {
      transactionId:
        matches.status === "single" ? (matches.candidates[0]?.transactionId ?? "") : "",
    },
    onSubmit: async ({ value }) => {
      if (value.transactionId) await onReconcile(value.transactionId);
    },
  });
  const amount = formatInboxAmount(item.parsedAmount);

  // The header stays outside the form, as in the other dialogs, so phones keep it fixed.
  return (
    <>
      <DialogHeader>
        <DialogTitle>Já existe um lançamento parecido</DialogTitle>
        <DialogDescription>{getInboxMatchesDescription(matches)}</DialogDescription>
      </DialogHeader>
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <div className="rounded-lg border bg-muted/40 px-3 py-2 text-sm">
          <p className="font-mono text-muted-foreground text-xs">Captura</p>
          <div className="mt-1 flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate font-medium">{getInboxItemTitle(item)}</span>
            {amount ? <span className="shrink-0 font-medium tabular-nums">{amount}</span> : null}
          </div>
          <p className="text-muted-foreground text-xs">
            {formatInboxTimestamp(item.notificationTimestamp)}
          </p>
        </div>

        <form.Field name="transactionId">
          {(field) => (
            <fieldset className="grid gap-2">
              <legend className="mb-2 font-medium text-sm">Lançamento correspondente</legend>
              <RadioGroup
                className="grid gap-2"
                onValueChange={(value) => field.handleChange(value as string)}
                value={field.state.value || null}
              >
                {matches.candidates.map((candidate) => {
                  const reference = getInboxMatchReference(candidate);
                  const source = getInboxMatchSourceLabel(candidate);
                  const optionId = `${id}-${candidate.transactionId}`;
                  return (
                    <Label
                      className="flex cursor-pointer items-start gap-3 rounded-lg border border-input bg-field p-3 transition-colors hover:border-input-hover has-data-checked:border-brand-strong has-data-checked:bg-accent"
                      htmlFor={optionId}
                      key={candidate.transactionId}
                    >
                      <RadioGroupItem
                        className="mt-0.5"
                        id={optionId}
                        value={candidate.transactionId}
                      />
                      <span className="grid min-w-0 flex-1 gap-1">
                        <span className="flex items-baseline justify-between gap-3">
                          <span className="min-w-0 truncate font-medium text-sm">
                            {candidate.name}
                          </span>
                          <span className="shrink-0 font-medium text-sm tabular-nums">
                            {formatCurrency(reference.amount)}
                          </span>
                        </span>
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-normal text-muted-foreground text-xs">
                          <span>{formatInboxMatchDate(reference.date)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatInboxMatchDayDistance(candidate.dayDistance)}</span>
                          {source ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="min-w-0 truncate">{source}</span>
                            </>
                          ) : null}
                          <Badge variant={candidate.isSettled ? "secondary" : "outline"}>
                            {candidate.isSettled ? "Efetivado" : "Pendente"}
                          </Badge>
                        </span>
                      </span>
                    </Label>
                  );
                })}
              </RadioGroup>
            </fieldset>
          )}
        </form.Field>

        <p className="text-muted-foreground text-xs">
          Conciliar vincula a captura ao lançamento escolhido sem alterá-lo. Você pode desfazer o
          vínculo depois, em Confirmados.
        </p>

        <DialogFooter>
          <Button onClick={onCreateNew} type="button" variant="outline">
            <Plus aria-hidden="true" /> Criar novo lançamento
          </Button>
          <form.Subscribe
            selector={(state) => ({
              selected: Boolean(state.values.transactionId),
              isSubmitting: state.isSubmitting,
            })}
          >
            {({ selected, isSubmitting }) => (
              <Button disabled={!selected || isSubmitting} type="submit">
                <Link2 aria-hidden="true" /> {isSubmitting ? "Conciliando…" : "Conciliar"}
              </Button>
            )}
          </form.Subscribe>
        </DialogFooter>
      </form>
    </>
  );
}
