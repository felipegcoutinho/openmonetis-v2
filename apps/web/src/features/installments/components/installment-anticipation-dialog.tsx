import {
  type InstallmentAnticipationDiscountMode,
  installmentAnticipationDiscountModes,
  resolveInstallmentAnticipationOffer,
} from "@openmonetis/domain/installments";
import {
  CreateInstallmentAnticipationInputSchema,
  type InstallmentGroupOutput,
  type InstallmentOutput,
} from "@openmonetis/validators/installments";
import { useForm } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { CalendarArrowDown, CalendarDays, Sparkles } from "lucide-react";
import { useId, useState } from "react";
import { MobileFormContent as DialogContent } from "@/components/forms/mobile-form-content";
import { MobileFormDialog as Dialog } from "@/components/forms/mobile-form-dialog";
import { MobileFormState } from "@/components/forms/mobile-form-state";
import { MoneyValue } from "@/components/money-value";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CurrencyInput } from "@/components/ui/currency-input";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogMedia,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ApiClientError } from "@/lib/api-client";
import { formatPeriod } from "@/lib/period-presentation";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import {
  useAnticipateInstallmentsMutation,
  useUndoInstallmentAnticipationMutation,
} from "../installments.mutations";
import { formatInstallmentDate, parseDiscountInput } from "../installments.presentation";
import { installmentQuoteQueryOptions } from "../installments.queries";

const offerModes: Record<
  InstallmentAnticipationDiscountMode,
  { tabLabel: string; fieldLabel: string; hint: string; exceedsMessage: string }
> = {
  finalAmount: {
    tabLabel: "Valor final do banco",
    fieldLabel: "Valor final do banco (opcional)",
    hint: "Informe o valor final que o banco mostra; a diferença aparecerá como ajuste nesta fatura.",
    exceedsMessage: "O valor final não pode superar o total selecionado.",
  },
  discount: {
    tabLabel: "Desconto obtido",
    fieldLabel: "Desconto obtido (opcional)",
    hint: "Se o banco concedeu desconto, ele aparecerá como ajuste nesta fatura.",
    exceedsMessage: "O desconto não pode superar o total selecionado.",
  },
};

function previewAnticipationOffer(
  totalAmount: number | null,
  mode: InstallmentAnticipationDiscountMode,
  rawAmount: string,
) {
  if (totalAmount === null) {
    return { totalAmount: 0, discount: 0, finalAmount: 0, exceedsTotal: false };
  }
  const parsedAmount = parseDiscountInput(rawAmount);
  if (parsedAmount <= 0) {
    return { totalAmount, discount: 0, finalAmount: totalAmount, exceedsTotal: false };
  }
  return resolveInstallmentAnticipationOffer({
    totalAmount,
    ...(mode === "finalAmount" ? { finalAmount: parsedAmount } : { discount: parsedAmount }),
  });
}

export function InstallmentAnticipationDialog({
  eligibleInstallments,
  group,
  onOpenChange,
  open,
  targetPeriod,
}: {
  eligibleInstallments: InstallmentOutput[];
  group: InstallmentGroupOutput | null;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  targetPeriod: string;
}) {
  const id = useId();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const mutation = useAnticipateInstallmentsMutation();
  const undoMutation = useUndoInstallmentAnticipationMutation();
  const selectedInstallments = eligibleInstallments.filter((installment) =>
    selectedIds.has(installment.id),
  );
  const installmentIds = selectedInstallments.map((installment) => installment.id);
  const quoteQuery = useQuery({
    ...installmentQuoteQueryOptions({ installmentIds }),
    enabled: open && installmentIds.length > 0,
  });
  const quote = quoteQuery.data ?? null;
  const form = useForm({
    defaultValues: {
      mode: "finalAmount" as InstallmentAnticipationDiscountMode,
      amount: "",
    },
    onSubmit: async ({ value }) => {
      if (!group || !quote) return;
      const parsedAmount = parseDiscountInput(value.amount);
      const offer = previewAnticipationOffer(quote.totalAmount, value.mode, value.amount);
      const payload =
        parsedAmount > 0 && value.mode === "finalAmount"
          ? { installmentIds, targetPeriod, finalAmount: parsedAmount }
          : { installmentIds, targetPeriod, discount: parsedAmount };
      const parsed = CreateInstallmentAnticipationInputSchema.safeParse(payload);
      if (!parsed.success || offer.exceedsTotal) {
        toast.error(value.mode === "finalAmount" ? "Revise o valor final" : "Revise o desconto", {
          description: offerModes[value.mode].exceedsMessage,
        });
        return;
      }
      try {
        const anticipation = await mutation.mutateAsync({
          seriesId: group.seriesId,
          input: parsed.data,
        });
        toast.success("Parcelas antecipadas", {
          description: `A fatura de ${formatPeriod(targetPeriod)} foi atualizada.`,
          action: {
            label: "Desfazer",
            onClick: async () => {
              try {
                await undoMutation.mutateAsync({
                  seriesId: group.seriesId,
                  anticipationId: anticipation.id,
                  input: { installmentIds },
                });
                toast.success("Antecipação desfeita");
              } catch {
                toast.error("Não foi possível desfazer a antecipação", {
                  description: "A fatura pode já ter recebido um pagamento.",
                });
              }
            },
          },
        });
        onOpenChange(false);
      } catch (error) {
        const paidInvoice =
          error instanceof ApiClientError && error.code === "installment_target_invoice_paid";
        toast.error(
          paidInvoice ? "Esta fatura já está paga" : "Não foi possível antecipar as parcelas",
          {
            description: paidInvoice
              ? "Escolha um mês com fatura em aberto para receber as parcelas antecipadas."
              : "A seleção ou a fatura pode ter sido alterada. Atualize e tente novamente.",
          },
        );
      }
    },
  });

  return (
    <Dialog onOpenChange={(next) => !mutation.isPending && onOpenChange(next)} open={open}>
      <DialogContent guarded className="flex max-h-[90svh] flex-col overflow-hidden sm:max-w-xl">
        <DialogHeader>
          <DialogMedia>
            <CalendarArrowDown />
          </DialogMedia>
          <DialogTitle>Antecipar para esta fatura?</DialogTitle>
          <DialogDescription>
            {group
              ? `Escolha quais parcelas futuras de “${group.name}” serão movidas para ${formatPeriod(targetPeriod)}.`
              : "Confira a seleção antes de continuar."}
          </DialogDescription>
        </DialogHeader>

        <form
          data-mobile-page-form
          className="grid min-h-0 gap-5 overflow-y-auto pr-1"
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.Subscribe
            selector={(state) => ({
              isDirty: !state.isDefaultValue,
              isSubmitting: state.isSubmitting,
            })}
          >
            {(state) => <MobileFormState {...state} />}
          </form.Subscribe>
          <section className="grid gap-2" aria-labelledby={`${id}-installments-title`}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-medium text-sm" id={`${id}-installments-title`}>
                  Parcelas futuras
                </h3>
                <p className="text-muted-foreground text-xs">
                  {installmentIds.length} de {eligibleInstallments.length} selecionadas
                </p>
              </div>
              <Button
                onClick={() =>
                  setSelectedIds(
                    installmentIds.length === eligibleInstallments.length
                      ? new Set()
                      : new Set(eligibleInstallments.map((installment) => installment.id)),
                  )
                }
                size="sm"
                type="button"
                variant="ghost"
              >
                {installmentIds.length === eligibleInstallments.length
                  ? "Limpar seleção"
                  : "Selecionar todas"}
              </Button>
            </div>

            <div className="grid max-h-[30svh] gap-2 overflow-y-auto pr-1">
              {eligibleInstallments.map((installment) => {
                const selected = selectedIds.has(installment.id);
                const checkboxId = `${id}-${installment.id}`;
                return (
                  <div
                    className={cn(
                      "flex items-center gap-3 rounded-lg border border-input bg-field p-3 transition-colors hover:border-input-hover",
                      selected && "border-brand-strong bg-accent hover:border-brand-strong",
                    )}
                    key={installment.id}
                  >
                    <Checkbox
                      checked={selected}
                      id={checkboxId}
                      onCheckedChange={(checked) => {
                        setSelectedIds((current) => {
                          const next = new Set(current);
                          if (checked) next.add(installment.id);
                          else next.delete(installment.id);
                          return next;
                        });
                      }}
                    />
                    <Label className="min-w-0 flex-1 cursor-pointer" htmlFor={checkboxId}>
                      <span className="block font-medium text-sm">
                        Parcela{" "}
                        <span className="font-mono">
                          {installment.installmentNumber}/{group?.totalInstallments}
                        </span>
                      </span>
                      <span className="mt-0.5 flex items-center gap-1 text-muted-foreground text-xs">
                        <CalendarDays aria-hidden="true" className="size-3" />
                        {installment.dueDate
                          ? `Vence em ${formatInstallmentDate(installment.dueDate)}`
                          : formatPeriod(installment.period)}
                      </span>
                    </Label>
                    <MoneyValue amount={installment.amount} className="shrink-0 font-medium" />
                  </div>
                );
              })}
            </div>
          </section>

          <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted/40 p-4">
            <div>
              <p className="font-mono text-muted-foreground text-xs">Total selecionado</p>
              {quoteQuery.isFetching ? (
                <Skeleton className="mt-1 h-7 w-24" />
              ) : (
                <MoneyValue
                  amount={quote?.totalAmount ?? 0}
                  className="mt-1 font-semibold text-lg"
                />
              )}
            </div>
            <form.Subscribe
              selector={(state) => ({ mode: state.values.mode, amount: state.values.amount })}
            >
              {({ mode, amount }) => {
                const offer = previewAnticipationOffer(quote?.totalAmount ?? null, mode, amount);
                return (
                  <div className="text-right">
                    <p className="font-mono text-muted-foreground text-xs">Total na fatura</p>
                    {quoteQuery.isFetching ? (
                      <Skeleton className="mt-1 ml-auto h-7 w-24" />
                    ) : (
                      <>
                        <MoneyValue
                          amount={offer.finalAmount}
                          className="mt-1 font-semibold text-lg text-brand-strong"
                        />
                        {offer.discount > 0 ? (
                          <p className="mt-0.5 text-success text-xs tabular-nums">
                            Desconto de{" "}
                            <MoneyValue amount={offer.discount} className="font-medium" />
                          </p>
                        ) : null}
                      </>
                    )}
                  </div>
                );
              }}
            </form.Subscribe>
          </div>

          {quoteQuery.isError ? (
            <p className="text-destructive text-sm" role="alert">
              Não foi possível calcular as parcelas selecionadas. Tente novamente.
            </p>
          ) : null}

          <form.Subscribe
            selector={(state) => ({ mode: state.values.mode, amount: state.values.amount })}
          >
            {({ mode, amount }) => {
              const offer = previewAnticipationOffer(quote?.totalAmount ?? null, mode, amount);
              const modeCopy = offerModes[mode];
              const inputId = `${id}-offer`;
              const hintId = `${id}-offer-hint`;

              return (
                <div className="grid gap-4">
                  <Tabs
                    aria-label="Forma de informar o valor da antecipação"
                    className="gap-0"
                    onValueChange={(next) => {
                      const nextMode = next as InstallmentAnticipationDiscountMode;
                      if (nextMode && nextMode !== mode) {
                        form.setFieldValue("mode", nextMode);
                        form.setFieldValue("amount", "");
                      }
                    }}
                    value={mode}
                  >
                    <TabsList className="w-full">
                      {installmentAnticipationDiscountModes.map((option) => (
                        <TabsTrigger key={option} value={option}>
                          {offerModes[option].tabLabel}
                        </TabsTrigger>
                      ))}
                    </TabsList>
                  </Tabs>
                  <div className="grid gap-2">
                    <Label htmlFor={inputId}>{modeCopy.fieldLabel}</Label>
                    <form.Field name="amount">
                      {(field) => (
                        <CurrencyInput
                          aria-describedby={hintId}
                          aria-invalid={offer.exceedsTotal}
                          id={inputId}
                          onValueChange={field.handleChange}
                          placeholder="R$ 0,00"
                          value={field.state.value}
                        />
                      )}
                    </form.Field>
                    {offer.exceedsTotal ? (
                      <p className="text-destructive text-xs" id={hintId} role="alert">
                        {modeCopy.exceedsMessage}
                      </p>
                    ) : (
                      <p
                        className="flex items-start gap-1.5 text-muted-foreground text-xs"
                        id={hintId}
                      >
                        <Sparkles aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                        {modeCopy.hint}
                      </p>
                    )}
                  </div>
                </div>
              );
            }}
          </form.Subscribe>

          <p className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm">
            Essa ação altera a competência das parcelas selecionadas. As parcelas continuam
            identificadas individualmente no histórico.
          </p>

          <DialogFooter>
            <Button
              data-mobile-cancel
              disabled={mutation.isPending}
              onClick={() => onOpenChange(false)}
              type="button"
              variant="outline"
            >
              Cancelar
            </Button>
            <form.Subscribe
              selector={(state) => ({ mode: state.values.mode, amount: state.values.amount })}
            >
              {({ mode, amount }) => {
                const offer = previewAnticipationOffer(quote?.totalAmount ?? null, mode, amount);
                return (
                  <Button
                    disabled={
                      !group ||
                      !quote ||
                      quoteQuery.isFetching ||
                      installmentIds.length === 0 ||
                      offer.exceedsTotal ||
                      mutation.isPending
                    }
                    type="submit"
                  >
                    {mutation.isPending
                      ? "Antecipando…"
                      : installmentIds.length === 0
                        ? "Selecione as parcelas"
                        : `Antecipar ${installmentIds.length} ${installmentIds.length === 1 ? "parcela" : "parcelas"}`}
                  </Button>
                );
              }}
            </form.Subscribe>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
