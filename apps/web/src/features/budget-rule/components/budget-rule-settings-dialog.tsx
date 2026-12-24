import { type BudgetRuleTargets, budgetRulePresets } from "@openmonetis/domain/budget-rule";
import { UpdateBudgetRuleSettingsInputSchema } from "@openmonetis/validators/budget-rule";
import { useForm } from "@tanstack/react-form";
import { Check } from "lucide-react";
import { useId } from "react";
import { MobileFormContent } from "@/components/forms/mobile-form-content";
import { MobileFormDialog } from "@/components/forms/mobile-form-dialog";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { progressTickMaskStyle } from "@/components/ui/progress";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useUpdateBudgetRuleSettingsMutation } from "../budget-rule.mutations";
import { budgetBucketMeta, getBudgetRuleMutationErrorMessage } from "../budget-rule.presentation";
import { BudgetBucketIcon } from "./budget-bucket-badge";

type FormValues = {
  needsPercentage: string;
  wantsPercentage: string;
  savingsPercentage: string;
};

const presetDescriptions: Record<string, string> = {
  "50-30-20": "Equilibrado (padrão)",
  "60-20-20": "Custo fixo maior",
  "50-20-30": "Foco em poupar",
  "70-20-10": "Renda mais apertada",
};

function parseIntegerPercentage(value: string) {
  if (!/^\d+$/.test(value.trim())) return Number.NaN;
  return Number.parseInt(value.trim(), 10);
}

function BudgetRuleSettingsForm({
  targets,
  onSaved,
  onCancel,
}: {
  targets: BudgetRuleTargets;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const needsId = useId();
  const wantsId = useId();
  const savingsId = useId();
  const updateSettings = useUpdateBudgetRuleSettingsMutation();

  const form = useForm({
    defaultValues: {
      needsPercentage: String(targets.needsPercentage),
      wantsPercentage: String(targets.wantsPercentage),
      savingsPercentage: String(targets.savingsPercentage),
    } satisfies FormValues,
    validators: {
      onSubmit: ({ value }) => {
        const parsed = UpdateBudgetRuleSettingsInputSchema.safeParse({
          needsPercentage: parseIntegerPercentage(value.needsPercentage),
          wantsPercentage: parseIntegerPercentage(value.wantsPercentage),
          savingsPercentage: parseIntegerPercentage(value.savingsPercentage),
        });
        if (!parsed.success) {
          return "Informe números inteiros de 0 a 100 que somem exatamente 100%.";
        }
        return undefined;
      },
    },
    onSubmit: async ({ value }) => {
      try {
        const payload = UpdateBudgetRuleSettingsInputSchema.parse({
          needsPercentage: parseIntegerPercentage(value.needsPercentage),
          wantsPercentage: parseIntegerPercentage(value.wantsPercentage),
          savingsPercentage: parseIntegerPercentage(value.savingsPercentage),
        });
        await updateSettings.mutateAsync(payload);
        toast.success("Metas atualizadas", {
          description: `Nova proporção salva: ${payload.needsPercentage}/${payload.wantsPercentage}/${payload.savingsPercentage}.`,
        });
        onSaved();
      } catch (error) {
        toast.error("Não foi possível salvar as metas", {
          description: getBudgetRuleMutationErrorMessage(error),
        });
      }
    },
  });

  const fields = [
    {
      name: "needsPercentage" as const,
      id: needsId,
      bucket: "needs" as const,
      hint: "Limite ideal para despesas indispensáveis.",
    },
    {
      name: "wantsPercentage" as const,
      id: wantsId,
      bucket: "wants" as const,
      hint: "Limite ideal para estilo de vida e lazer.",
    },
    {
      name: "savingsPercentage" as const,
      id: savingsId,
      bucket: "savings" as const,
      hint: "Meta mínima de aportes, reserva e dívidas.",
    },
  ];

  return (
    <form
      className="grid gap-5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        event.stopPropagation();
        void form.handleSubmit();
      }}
    >
      <form.Subscribe selector={(state) => state.values}>
        {(values) => {
          const currentNeeds = parseIntegerPercentage(values.needsPercentage);
          const currentWants = parseIntegerPercentage(values.wantsPercentage);
          const currentSavings = parseIntegerPercentage(values.savingsPercentage);

          return (
            <div className="grid gap-2">
              <span className="font-medium text-muted-foreground text-xs">Modelos prontos</span>
              <div className="grid grid-cols-2 gap-2.5">
                {budgetRulePresets.map((preset) => {
                  const isActive =
                    currentNeeds === preset.targets.needsPercentage &&
                    currentWants === preset.targets.wantsPercentage &&
                    currentSavings === preset.targets.savingsPercentage;

                  return (
                    <button
                      aria-pressed={isActive}
                      className={cn(
                        "group grid gap-2 rounded-xl border p-3 text-left transition-[background-color,border-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 active:scale-[0.96]",
                        isActive
                          ? "border-foreground/35 bg-muted/60"
                          : "border-border bg-background hover:border-foreground/20 hover:bg-muted/35",
                      )}
                      key={preset.id}
                      onClick={() => {
                        form.setFieldValue(
                          "needsPercentage",
                          String(preset.targets.needsPercentage),
                        );
                        form.setFieldValue(
                          "wantsPercentage",
                          String(preset.targets.wantsPercentage),
                        );
                        form.setFieldValue(
                          "savingsPercentage",
                          String(preset.targets.savingsPercentage),
                        );
                      }}
                      type="button"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm tabular-nums">{preset.label}</span>
                        <span
                          className={cn(
                            "grid size-4 place-items-center rounded-full border transition-colors duration-150",
                            isActive
                              ? "border-foreground bg-foreground text-background"
                              : "border-border bg-transparent text-transparent",
                          )}
                        >
                          <Check aria-hidden="true" className="size-3" strokeWidth={2} />
                        </span>
                      </div>

                      <div
                        aria-hidden="true"
                        className="flex h-2.5 w-full overflow-hidden bg-muted-foreground/12 dark:bg-muted-foreground/18"
                        style={progressTickMaskStyle}
                      >
                        <span
                          style={{
                            width: `${preset.targets.needsPercentage}%`,
                            backgroundColor: budgetBucketMeta.needs.colorToken,
                          }}
                        />
                        <span
                          style={{
                            width: `${preset.targets.wantsPercentage}%`,
                            backgroundColor: budgetBucketMeta.wants.colorToken,
                          }}
                        />
                        <span
                          style={{
                            width: `${preset.targets.savingsPercentage}%`,
                            backgroundColor: budgetBucketMeta.savings.colorToken,
                          }}
                        />
                      </div>

                      <span className="text-muted-foreground text-xs leading-tight">
                        {presetDescriptions[preset.id] ?? "Proporção sugerida"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        }}
      </form.Subscribe>

      <div className="grid gap-3">
        {fields.map((item) => {
          const meta = budgetBucketMeta[item.bucket];
          return (
            <form.Field key={item.name} name={item.name}>
              {(field) => (
                <div
                  className="flex items-center justify-between gap-3 rounded-xl border p-3"
                  style={{
                    borderColor: `color-mix(in oklch, ${meta.colorToken} 28%, transparent)`,
                    backgroundColor: `color-mix(in oklch, ${meta.colorToken} 5%, transparent)`,
                  }}
                >
                  <label className="min-w-0 flex-1" htmlFor={item.id}>
                    <span
                      className="flex items-center gap-1.5 font-semibold text-sm"
                      style={{ color: meta.colorToken }}
                    >
                      <BudgetBucketIcon bucket={item.bucket} className="size-4" />
                      <span>{meta.label}</span>
                    </span>
                    <span className="block text-pretty text-muted-foreground text-xs">
                      {item.hint}
                    </span>
                  </label>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Input
                      className="w-20 text-right font-semibold tabular-nums"
                      id={item.id}
                      inputMode="numeric"
                      max={100}
                      min={0}
                      onBlur={field.handleBlur}
                      onChange={(event) => field.handleChange(event.target.value)}
                      type="number"
                      value={field.state.value}
                    />
                    <span className="font-medium text-muted-foreground text-sm">%</span>
                  </div>
                </div>
              )}
            </form.Field>
          );
        })}
      </div>

      <form.Subscribe
        selector={(state) => ({
          values: state.values,
          isSubmitting: state.isSubmitting,
          errors: state.errors,
        })}
      >
        {({ values, isSubmitting, errors }) => {
          const needs = parseIntegerPercentage(values.needsPercentage);
          const wants = parseIntegerPercentage(values.wantsPercentage);
          const savings = parseIntegerPercentage(values.savingsPercentage);
          const validNumbers =
            Number.isInteger(needs) && Number.isInteger(wants) && Number.isInteger(savings);
          const total = validNumbers ? needs + wants + savings : null;
          const isExact = total === 100 && needs >= 0 && wants >= 0 && savings >= 0;

          return (
            <>
              <div
                className={cn(
                  "flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm",
                  isExact
                    ? "border-success/35 bg-success/8 text-success"
                    : "border-destructive/35 bg-destructive/8 text-destructive",
                )}
              >
                <span className="font-medium">Soma total</span>
                <span className="font-semibold tabular-nums">
                  {total === null
                    ? "Valores inválidos"
                    : isExact
                      ? "100% — tudo certo"
                      : total < 100
                        ? `${total}% (faltam ${100 - total}%)`
                        : `${total}% (passou ${total - 100}%)`}
                </span>
              </div>

              {errors.length > 0 ? (
                <p className="text-destructive text-xs" role="alert">
                  {String(errors[0])}
                </p>
              ) : null}

              <DialogFooter>
                <Button disabled={isSubmitting} onClick={onCancel} type="button" variant="outline">
                  Cancelar
                </Button>
                <Button disabled={isSubmitting || !isExact} type="submit">
                  {isSubmitting ? "Salvando…" : "Salvar proporção"}
                </Button>
              </DialogFooter>
            </>
          );
        }}
      </form.Subscribe>
    </form>
  );
}

export function BudgetRuleSettingsDialog({
  open,
  onOpenChange,
  targets,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targets: BudgetRuleTargets;
}) {
  return (
    <MobileFormDialog onOpenChange={onOpenChange} open={open}>
      <MobileFormContent guarded>
        <DialogHeader>
          <DialogTitle>Personalizar proporção da regra</DialogTitle>
          <DialogDescription>
            O padrão clássico é 50/30/20, mas você pode adaptar os percentuais à sua realidade.
          </DialogDescription>
        </DialogHeader>
        <BudgetRuleSettingsForm
          key={`${targets.needsPercentage}-${targets.wantsPercentage}-${targets.savingsPercentage}`}
          onCancel={() => onOpenChange(false)}
          onSaved={() => onOpenChange(false)}
          targets={targets}
        />
      </MobileFormContent>
    </MobileFormDialog>
  );
}
