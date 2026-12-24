import {
  CreateDeviceTokenInputSchema,
  type CreatedDeviceTokenOutput,
} from "@openmonetis/validators/device-tokens";
import { useForm } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronDown, CircleCheck, LoaderCircle } from "lucide-react";
import { useId, useState } from "react";
import { CopyFeedback } from "@/components/copy-feedback";
import { MobileFormContent as DialogContent } from "@/components/forms/mobile-form-content";
import { MobileFormDialog as Dialog } from "@/components/forms/mobile-form-dialog";
import { MobileFormState } from "@/components/forms/mobile-form-state";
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
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";
import { showInvalidFormToast } from "@/lib/form-feedback";
import { toast } from "@/lib/toast";
import {
  useCreateDeviceTokenMutation,
  useRevokeDeviceTokenMutation,
  useRotateDeviceTokenMutation,
} from "../device-tokens.mutations";
import { deviceTokensQueryOptions } from "../device-tokens.queries";
import { DeviceTokenItem } from "./device-token-item";
import { DeviceTokenQrCode } from "./device-token-qr-code";

const connectionCheckIntervalMs = 3_000;
const standaloneCompanionUrl = "https://github.com/felipegcoutinho/openmonetis-companion";

function inboxSearch(search: { status?: "pending"; rules?: "open" }) {
  return {
    status: undefined,
    page: undefined,
    app: undefined,
    date: undefined,
    rule: undefined,
    rules: undefined,
    ...search,
  };
}

export function DeviceTokenSettings() {
  const [createOpen, setCreateOpen] = useState(false);
  const [createdToken, setCreatedToken] = useState<CreatedDeviceTokenOutput | null>(null);
  const query = useQuery({
    ...deviceTokensQueryOptions(),
    // While the QR Code is on screen, watch for the first request made with the new token.
    refetchInterval: (current) =>
      createdToken && !current.state.data?.find((token) => token.id === createdToken.id)?.lastUsedAt
        ? connectionCheckIntervalMs
        : false,
  });
  const createMutation = useCreateDeviceTokenMutation();
  const revokeMutation = useRevokeDeviceTokenMutation();
  const rotateMutation = useRotateDeviceTokenMutation();
  const [revokeId, setRevokeId] = useState<string | null>(null);
  const [rotateId, setRotateId] = useState<string | null>(null);
  const createdTokenConnected = Boolean(
    createdToken && query.data?.find((token) => token.id === createdToken.id)?.lastUsedAt,
  );
  const nameId = useId();
  const form = useForm({
    defaultValues: { name: "" },
    onSubmitInvalid: showInvalidFormToast,
    validators: {
      onSubmit: ({ value }) =>
        CreateDeviceTokenInputSchema.safeParse(value).success
          ? undefined
          : { fields: { name: "Informe um nome com até 80 caracteres." } },
    },
    onSubmit: async ({ value }) => {
      try {
        const created = await createMutation.mutateAsync(CreateDeviceTokenInputSchema.parse(value));
        setCreatedToken(created);
        form.reset();
        toast.success("Token criado");
      } catch {
        toast.error("Não foi possível criar o token.");
      }
    },
  });

  function changeCreateOpen(open: boolean) {
    if (createMutation.isPending) return;
    if (!open && createdToken) setCreatedToken(null);
    setCreateOpen(open);
    if (!open) form.reset();
  }

  const tokenCopy = useCopyToClipboard();

  async function copyToken(token: string) {
    if (!(await tokenCopy.copy(token))) {
      toast.error("Não foi possível copiar. Selecione o token manualmente.");
    }
  }

  async function rotate(id: string) {
    try {
      const rotated = await rotateMutation.mutateAsync(id);
      setRotateId(null);
      setCreatedToken(rotated);
      setCreateOpen(true);
      toast.success("Token renovado");
    } catch {
      toast.error("Não foi possível renovar o token.");
    }
  }

  async function revoke(id: string) {
    try {
      await revokeMutation.mutateAsync(id);
      toast.success("Acesso revogado");
      setRevokeId(null);
    } catch {
      toast.error("Não foi possível revogar o token.");
    }
  }

  return (
    <>
      {query.isError ? (
        <SettingsQueryError
          message="Não foi possível carregar os aparelhos que capturam notificações."
          isRetrying={query.isFetching}
          onRetry={() => void query.refetch()}
        />
      ) : null}
      {query.data?.length && !query.isError ? (
        <div className="grid gap-3">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="font-medium text-sm">Captura de notificações</h3>
            <div className="-ml-2.5 flex flex-wrap sm:-mr-2.5 sm:ml-0">
              <Button asChild size="sm" variant="link">
                <Link to="/inbox" search={inboxSearch({ status: "pending" })}>
                  Revisar capturas
                </Link>
              </Button>
              <Button asChild size="sm" variant="link">
                <Link to="/inbox" search={inboxSearch({ rules: "open" })}>
                  Regras
                </Link>
              </Button>
            </div>
          </div>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {query.data.map((token) => (
              <DeviceTokenItem
                actionsDisabled={rotateMutation.isPending || revokeMutation.isPending}
                key={token.id}
                onRevoke={() => setRevokeId(token.id)}
                onRotate={() => setRotateId(token.id)}
                token={token}
              />
            ))}
          </ul>
        </div>
      ) : null}

      <Collapsible className="border-border border-t pt-3">
        <CollapsibleTrigger
          render={
            <Button
              className="group -ml-2.5 text-muted-foreground"
              size="sm"
              type="button"
              variant="ghost"
            />
          }
        >
          Uso o Companion avulso
          <ChevronDown
            aria-hidden="true"
            className="transition-transform group-data-panel-open:rotate-180 motion-reduce:transition-none"
          />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-prose text-pretty text-muted-foreground text-sm leading-relaxed">
              O{" "}
              <a
                className="text-foreground underline underline-offset-4"
                href={standaloneCompanionUrl}
                rel="noreferrer"
                target="_blank"
              >
                Companion avulso
              </a>{" "}
              só captura notificações e precisa ser conectado aqui. Quem usa o aplicativo Android
              não precisa dele.
            </p>
            <Button
              className="w-full shrink-0 sm:w-auto"
              onClick={() => setCreateOpen(true)}
              type="button"
              variant="outline"
            >
              Conectar Companion
            </Button>
          </div>
        </CollapsibleContent>
      </Collapsible>

      <Dialog onOpenChange={changeCreateOpen} open={createOpen}>
        <DialogContent guarded className="max-h-[calc(100svh-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {createdToken ? "Escaneie no Companion avulso" : "Conectar Companion"}
            </DialogTitle>
            <DialogDescription>
              {createdToken
                ? "Escaneie ou copie agora. O token não será exibido novamente ao fechar esta janela."
                : "Use um nome que ajude a reconhecer o aparelho depois."}
            </DialogDescription>
          </DialogHeader>
          {createdToken ? (
            <div className="grid gap-3">
              <div className="grid justify-items-center gap-1 text-center">
                <p className="font-medium text-sm">{createdToken.name}</p>
                <p
                  aria-live="polite"
                  className={
                    createdTokenConnected
                      ? "flex items-center gap-1.5 font-mono font-medium text-sm text-success"
                      : "flex items-center gap-1.5 font-mono text-muted-foreground text-sm"
                  }
                >
                  {createdTokenConnected ? (
                    <>
                      <CircleCheck aria-hidden="true" className="size-4" />
                      Aparelho conectado
                    </>
                  ) : (
                    <>
                      <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                      Aguardando conexão no Companion
                    </>
                  )}
                </p>
              </div>
              <DeviceTokenQrCode token={createdToken.token} />
              <div className="rounded-lg border bg-muted/40 p-3">
                <code className="block break-all font-mono text-xs select-all">
                  {createdToken.token}
                </code>
              </div>
              <Button onClick={() => void copyToken(createdToken.token)} type="button">
                <CopyFeedback
                  copied={tokenCopy.copied}
                  copiedLabel="Token copiado"
                  label="Copiar token"
                />
              </Button>
              <p className="text-muted-foreground text-sm leading-relaxed">
                No Companion, informe o endereço HTTPS do OpenMonetis antes de escanear.
              </p>
              <DialogFooter>
                <Button
                  type="button"
                  variant={createdTokenConnected ? "default" : "outline"}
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
              <form.Field name="name">
                {(field) => (
                  <div className="grid gap-2">
                    <Label htmlFor={nameId}>Nome do aparelho</Label>
                    <Input
                      aria-invalid={field.state.meta.errors.length > 0}
                      aria-describedby={
                        field.state.meta.errors.length ? `${nameId}-error` : undefined
                      }
                      disabled={createMutation.isPending}
                      autoComplete="off"
                      id={nameId}
                      maxLength={80}
                      onBlur={field.handleBlur}
                      onChange={(event) => field.handleChange(event.target.value)}
                      placeholder="Ex.: Celular pessoal"
                      value={field.state.value}
                    />
                    {field.state.meta.errors.length ? (
                      <p className="text-destructive text-sm" id={`${nameId}-error`} role="alert">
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
                      {isSubmitting ? "Preparando…" : "Continuar"}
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
          if (!open && !rotateMutation.isPending) setRotateId(null);
        }}
        open={Boolean(rotateId)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Renovar este token?</AlertDialogTitle>
            <AlertDialogDescription>
              O token atual de {query.data?.find((token) => token.id === rotateId)?.name} deixa de
              funcionar agora. No Companion avulso, escaneie o novo QR Code. No aplicativo Android,
              renove a credencial em Menu › Companion. Capturas já recebidas serão mantidas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={rotateMutation.isPending}>Cancelar</AlertDialogCancel>
            <Button
              disabled={rotateMutation.isPending}
              onClick={() => {
                if (rotateId) void rotate(rotateId);
              }}
              type="button"
            >
              {rotateMutation.isPending ? "Renovando…" : "Renovar"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        onOpenChange={(open) => {
          if (!open && !revokeMutation.isPending) setRevokeId(null);
        }}
        open={Boolean(revokeId)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revogar este acesso?</AlertDialogTitle>
            <AlertDialogDescription>
              O aparelho {query.data?.find((token) => token.id === revokeId)?.name} deixará de
              enviar notificações imediatamente. Capturas já recebidas serão mantidas.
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
              {revokeMutation.isPending ? "Revogando…" : "Revogar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
