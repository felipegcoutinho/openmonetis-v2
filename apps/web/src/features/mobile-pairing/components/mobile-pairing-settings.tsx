import {
  type CreatedMobilePairingCodeOutput,
  CreateMobilePairingCodeInputSchema,
} from "@openmonetis/validators/mobile-pairing";
import { useForm } from "@tanstack/react-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CircleAlert,
  CircleCheck,
  LoaderCircle,
  QrCode,
  Smartphone,
  SquareArrowOutUpRight,
  Trash2,
} from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { CopyFeedback } from "@/components/copy-feedback";
import { MobileFormContent as DialogContent } from "@/components/forms/mobile-form-content";
import { MobileFormDialog as Dialog } from "@/components/forms/mobile-form-dialog";
import { MobileFormState } from "@/components/forms/mobile-form-state";
import { SettingsSection } from "@/components/settings-panel";
import { SettingsQueryError } from "@/components/settings-query-error";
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
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";
import { showInvalidFormToast } from "@/lib/form-feedback";
import {
  useCreateMobilePairingCodeMutation,
  useRevokeMobileSessionMutation,
} from "../mobile-pairing.mutations";
import {
  formatMobilePairingLifetimeLabel,
  formatMobilePairingQrCodeValue,
  formatMobileSessionDate,
} from "../mobile-pairing.presentation";
import {
  mobilePairingKeys,
  mobilePairingStatusQueryOptions,
  mobileSessionsQueryOptions,
} from "../mobile-pairing.queries";
import { MobilePairingQrCode } from "./mobile-pairing-qr-code";

const pairingPollIntervalMs = 2_500;

export function MobilePairingSettings() {
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [createdCode, setCreatedCode] = useState<CreatedMobilePairingCodeOutput | null>(null);
  const [revokeId, setRevokeId] = useState<string | null>(null);
  const sessionsQuery = useQuery(mobileSessionsQueryOptions());
  const statusQuery = useQuery({
    ...mobilePairingStatusQueryOptions(createdCode?.id ?? ""),
    enabled: Boolean(createdCode),
    refetchInterval: (current) =>
      current.state.data?.status && current.state.data.status !== "pending"
        ? false
        : pairingPollIntervalMs,
  });
  const createMutation = useCreateMobilePairingCodeMutation();
  const revokeMutation = useRevokeMobileSessionMutation();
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

  function changeCreateOpen(open: boolean) {
    if (createMutation.isPending) return;
    if (!open && createdCode) {
      setCreatedCode(null);
      void queryClient.invalidateQueries({ queryKey: mobilePairingKeys.sessions });
    }
    setCreateOpen(open);
    if (!open) form.reset();
  }

  const codeCopy = useCopyToClipboard();

  async function copyCode(code: string) {
    if (!(await codeCopy.copy(code))) {
      toast.error("Não foi possível copiar. Selecione o código manualmente.");
    }
  }

  async function revoke(id: string) {
    try {
      await revokeMutation.mutateAsync(id);
      toast.success("Sessão encerrada");
      setRevokeId(null);
    } catch {
      toast.error("Não foi possível encerrar a sessão.");
    }
  }

  return (
    <SettingsSection
      contentClassName="grid gap-5"
      description="Conecte o aplicativo nativo OpenMonetis para Android por QR Code, inclusive em contas que entram com Google ou Passkey."
      icon={QrCode}
      title="Aplicativo Android"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="font-medium text-sm">Sessões pareadas</p>
        <Button className="w-full sm:w-auto" onClick={() => setCreateOpen(true)} type="button">
          <QrCode aria-hidden="true" /> Parear celular
        </Button>
      </div>

      {sessionsQuery.isLoading ? (
        <div className="grid gap-2" role="status" aria-label="Carregando sessões pareadas">
          <Skeleton className="h-20" />
        </div>
      ) : null}
      {sessionsQuery.isError ? (
        <SettingsQueryError
          message="Não foi possível carregar as sessões do aplicativo Android."
          isRetrying={sessionsQuery.isFetching}
          onRetry={() => void sessionsQuery.refetch()}
        />
      ) : null}
      {sessionsQuery.data && !sessionsQuery.isError ? (
        sessionsQuery.data.length ? (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {sessionsQuery.data.map((sessionItem) => (
              <li
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                key={sessionItem.id}
              >
                <div className="grid gap-1">
                  <p className="font-medium text-sm">{sessionItem.deviceName}</p>
                  <p className="text-muted-foreground text-xs">
                    Conectado em {formatMobileSessionDate(sessionItem.createdAt)} · expira em{" "}
                    {formatMobileSessionDate(sessionItem.expiresAt)}
                  </p>
                </div>
                <Button
                  disabled={revokeMutation.isPending}
                  onClick={() => setRevokeId(sessionItem.id)}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  <Trash2 aria-hidden="true" /> Desconectar
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex items-center gap-3 rounded-lg border border-dashed border-border p-5 text-muted-foreground">
            <Smartphone aria-hidden="true" className="size-5 shrink-0" />
            <p className="text-sm">
              Nenhum celular conectado via pareamento. Gere um QR Code para entrar no aplicativo
              Android sem digitar senha.
            </p>
          </div>
        )
      ) : null}

      <Dialog onOpenChange={changeCreateOpen} open={createOpen}>
        <DialogContent guarded className="max-h-[calc(100svh-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {createdCode ? "Escaneie no aplicativo Android" : "Parear celular"}
            </DialogTitle>
            <DialogDescription>
              {createdCode
                ? formatMobilePairingLifetimeLabel()
                : "Informe um nome para reconhecer o aparelho na lista de sessões."}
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
              <DialogFooter>
                <Button
                  type="button"
                  variant={pairingStatus === "consumed" ? "default" : "outline"}
                  onClick={() => changeCreateOpen(false)}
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
                    <Label htmlFor={deviceNameId}>Nome do aparelho</Label>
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
                  onClick={() => changeCreateOpen(false)}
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

      <AlertDialog
        onOpenChange={(open) => {
          if (!open && !revokeMutation.isPending) setRevokeId(null);
        }}
        open={Boolean(revokeId)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Desconectar este aparelho?</AlertDialogTitle>
            <AlertDialogDescription>
              A sessão de{" "}
              {sessionsQuery.data?.find((item) => item.id === revokeId)?.deviceName ??
                "este aparelho"}{" "}
              será encerrada imediatamente e exigirá novo login ou pareamento.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={revokeMutation.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={revokeMutation.isPending}
              onClick={() => {
                if (revokeId) void revoke(revokeId);
              }}
              variant="destructive"
            >
              {revokeMutation.isPending ? "Desconectando…" : "Desconectar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsSection>
  );
}
