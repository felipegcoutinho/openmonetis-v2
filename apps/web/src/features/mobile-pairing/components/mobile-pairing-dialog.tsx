import {
  type CreatedMobilePairingCodeOutput,
  CreateMobilePairingCodeInputSchema,
} from "@openmonetis/validators/mobile-pairing";
import { useForm } from "@tanstack/react-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, LoaderCircle, SquareArrowOutUpRight } from "lucide-react";
import { useId, useState } from "react";
import { CopyFeedback } from "@/components/copy-feedback";
import { MobileFormContent as DialogContent } from "@/components/forms/mobile-form-content";
import { MobileFormDialog as Dialog } from "@/components/forms/mobile-form-dialog";
import { MobileFormState } from "@/components/forms/mobile-form-state";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";
import { showInvalidFormToast } from "@/lib/form-feedback";
import { toast } from "@/lib/toast";
import { useCreateMobilePairingCodeMutation } from "../mobile-pairing.mutations";
import {
  formatMobilePairingLifetimeLabel,
  formatMobilePairingQrCodeValue,
} from "../mobile-pairing.presentation";
import { mobilePairingKeys, mobilePairingStatusQueryOptions } from "../mobile-pairing.queries";
import { MobilePairingQrCode } from "./mobile-pairing-qr-code";

const pairingPollIntervalMs = 2_500;

export function MobilePairingDialog({
  onOpenChange,
  open,
}: {
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) {
  const queryClient = useQueryClient();
  const [createdCode, setCreatedCode] = useState<CreatedMobilePairingCodeOutput | null>(null);
  const statusQuery = useQuery({
    ...mobilePairingStatusQueryOptions(createdCode?.id ?? ""),
    enabled: Boolean(createdCode),
    refetchInterval: (current) =>
      current.state.data?.status && current.state.data.status !== "pending"
        ? false
        : pairingPollIntervalMs,
  });
  const createMutation = useCreateMobilePairingCodeMutation();
  const pairingStatus = statusQuery.data?.status ?? "pending";
  const serverOrigin = typeof window === "undefined" ? "" : window.location.origin;
  const deviceNameId = useId();
  const form = useForm({
    defaultValues: { deviceName: "" },
    onSubmitInvalid: showInvalidFormToast,
    validators: {
      onSubmit: ({ value }) =>
        CreateMobilePairingCodeInputSchema.safeParse(value).success
          ? undefined
          : { fields: { deviceName: "Informe um nome com até 80 caracteres." } },
    },
    onSubmit: async ({ value }) => {
      try {
        const created = await createMutation.mutateAsync(
          CreateMobilePairingCodeInputSchema.parse(value),
        );
        setCreatedCode(created);
        form.reset();
        toast.success("Código de pareamento gerado");
      } catch {
        toast.error("Não foi possível gerar o código de pareamento.");
      }
    },
  });

  function changeOpen(nextOpen: boolean) {
    if (createMutation.isPending) return;
    if (!nextOpen && createdCode) {
      setCreatedCode(null);
      void queryClient.invalidateQueries({ queryKey: mobilePairingKeys.sessions });
    }
    onOpenChange(nextOpen);
    if (!nextOpen) form.reset();
  }

  const codeCopy = useCopyToClipboard();

  async function copyCode(code: string) {
    if (!(await codeCopy.copy(code))) {
      toast.error("Não foi possível copiar. Selecione o código manualmente.");
    }
  }

  return (
    <Dialog onOpenChange={changeOpen} open={open}>
      <DialogContent guarded className="max-h-[calc(100svh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {createdCode ? "Escaneie no aplicativo Android" : "Conectar celular"}
          </DialogTitle>
          <DialogDescription>
            {createdCode
              ? formatMobilePairingLifetimeLabel()
              : "Dê um nome para reconhecer este celular depois."}
          </DialogDescription>
        </DialogHeader>
        {createdCode ? (
          <div className="grid gap-3">
            <div className="grid justify-items-center gap-1 text-center">
              <p className="font-medium text-sm">{createdCode.deviceName}</p>
              <p
                aria-live="polite"
                className={
                  pairingStatus === "consumed"
                    ? "flex items-center gap-1.5 font-mono font-medium text-sm text-success"
                    : pairingStatus === "expired"
                      ? "flex items-center gap-1.5 font-mono font-medium text-sm text-destructive"
                      : "flex items-center gap-1.5 font-mono text-muted-foreground text-sm"
                }
              >
                {pairingStatus === "consumed" ? (
                  <>
                    <CircleCheck aria-hidden="true" className="size-4" />
                    Celular conectado
                  </>
                ) : pairingStatus === "expired" ? (
                  <>
                    <CircleAlert aria-hidden="true" className="size-4" />
                    Código expirado
                  </>
                ) : (
                  <>
                    <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                    Aguardando leitura do QR Code
                  </>
                )}
              </p>
            </div>
            {pairingStatus === "pending" && serverOrigin ? (
              <>
                <MobilePairingQrCode code={createdCode.code} serverOrigin={serverOrigin} />
                {/* A phone cannot scan its own screen: on small screens the same pairing link
                      opens the Android app directly. */}
                <Button asChild className="md:hidden">
                  <a href={formatMobilePairingQrCodeValue(serverOrigin, createdCode.code)}>
                    <SquareArrowOutUpRight aria-hidden="true" /> Abrir no app neste celular
                  </a>
                </Button>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <code className="block break-all font-mono text-xs select-all">
                    {createdCode.code}
                  </code>
                </div>
                <Button
                  onClick={() => void copyCode(createdCode.code)}
                  type="button"
                  variant="outline"
                >
                  <CopyFeedback
                    copied={codeCopy.copied}
                    copiedLabel="Código copiado"
                    label="Copiar código"
                  />
                </Button>
              </>
            ) : null}
            {pairingStatus === "consumed" ? (
              <p className="text-pretty text-center text-muted-foreground text-sm leading-relaxed">
                Para capturar notificações do banco, abra <strong>Menu › Companion</strong> no
                aplicativo e ative a captura automática.
              </p>
            ) : null}
            <DialogFooter>
              <Button
                type="button"
                variant={pairingStatus === "consumed" ? "default" : "outline"}
                onClick={() => changeOpen(false)}
              >
                Concluir
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form
            data-mobile-page-form
            className="grid gap-4"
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
            <form.Field name="deviceName">
              {(field) => (
                <div className="grid gap-2">
                  <Label htmlFor={deviceNameId}>Nome do celular</Label>
                  <Input
                    aria-invalid={field.state.meta.errors.length > 0}
                    aria-describedby={
                      field.state.meta.errors.length ? `${deviceNameId}-error` : undefined
                    }
                    disabled={createMutation.isPending}
                    autoComplete="off"
                    id={deviceNameId}
                    maxLength={80}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                    placeholder="Ex.: Pixel 8 pessoal"
                    value={field.state.value}
                  />
                  {field.state.meta.errors.length ? (
                    <p
                      className="text-destructive text-sm"
                      id={`${deviceNameId}-error`}
                      role="alert"
                    >
                      Informe um nome com até 80 caracteres.
                    </p>
                  ) : null}
                </div>
              )}
            </form.Field>
            <DialogFooter>
              <Button
                data-mobile-cancel
                disabled={createMutation.isPending}
                onClick={() => changeOpen(false)}
                type="button"
                variant="outline"
              >
                Cancelar
              </Button>
              <form.Subscribe selector={(state) => [state.canSubmit, state.isSubmitting]}>
                {([canSubmit, isSubmitting]) => (
                  <Button disabled={!canSubmit || isSubmitting} type="submit">
                    {isSubmitting ? "Gerando…" : "Gerar QR Code"}
                  </Button>
                )}
              </form.Subscribe>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
