import type { ApiTokenOutput, CreatedApiTokenOutput } from "@openmonetis/validators/api-tokens";
import { useQuery } from "@tanstack/react-query";
import { KeyRound, Plus } from "lucide-react";
import { useState } from "react";
import { MobileFormContent as DialogContent } from "@/components/forms/mobile-form-content";
import { MobileFormDialog as Dialog } from "@/components/forms/mobile-form-dialog";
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
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { McpConnectionSettings } from "@/features/mcp-connections/components/mcp-connection-settings";
import { toast } from "@/lib/toast";
import {
  useCreateApiTokenMutation,
  useRevokeApiTokenMutation,
  useRotateApiTokenMutation,
} from "../api-tokens.mutations";
import { apiTokenLifetimeLabels } from "../api-tokens.presentation";
import { apiTokensQueryOptions } from "../api-tokens.queries";
import { ApiTokenForm } from "./api-token-form";
import { ApiTokenItem } from "./api-token-item";
import { CreatedApiToken } from "./created-api-token";

export function ApiTokenSettings() {
  const query = useQuery(apiTokensQueryOptions());
  const createMutation = useCreateApiTokenMutation();
  const revokeMutation = useRevokeApiTokenMutation();
  const rotateMutation = useRotateApiTokenMutation();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [createdToken, setCreatedToken] = useState<CreatedApiTokenOutput | null>(null);
  const [tokenToRotate, setTokenToRotate] = useState<ApiTokenOutput | null>(null);
  const [tokenToRevoke, setTokenToRevoke] = useState<ApiTokenOutput | null>(null);

  function changeDialogOpen(open: boolean) {
    // Closing now would create a token whose secret the person never sees.
    if (createMutation.isPending) return;
    setDialogOpen(open);
    if (!open) setCreatedToken(null);
  }

  // Opens the dialog even if it was closed meanwhile: the secret cannot be shown again later.
  function showCreatedToken(token: CreatedApiTokenOutput) {
    setCreatedToken(token);
    setDialogOpen(true);
  }

  async function rotate(id: string) {
    try {
      const rotated = await rotateMutation.mutateAsync(id);
      setTokenToRotate(null);
      showCreatedToken(rotated);
      toast.success("Token renovado");
    } catch {
      toast.error("Não foi possível renovar o token.");
    }
  }

  async function revoke(id: string) {
    try {
      await revokeMutation.mutateAsync(id);
      setTokenToRevoke(null);
      toast.success("Token revogado");
    } catch {
      toast.error("Não foi possível revogar o token.");
    }
  }

  return (
    <SettingsSection
      contentClassName="grid gap-5"
      description="Crie tokens para scripts, automações e agentes de IA usarem suas finanças pela API ou pelo MCP, sem entrar com a sua senha."
      icon={KeyRound}
      title="Acesso por API"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="font-medium text-sm">Tokens ativos</p>
        <Button className="w-full sm:w-auto" onClick={() => setDialogOpen(true)} type="button">
          <Plus aria-hidden="true" /> Criar token
        </Button>
      </div>

      {query.isLoading ? (
        <div aria-label="Carregando tokens" role="status">
          <Skeleton className="h-20" />
        </div>
      ) : null}
      {query.isError ? (
        <SettingsQueryError
          isRetrying={query.isFetching}
          message="Não foi possível carregar os tokens."
          onRetry={() => void query.refetch()}
        />
      ) : null}
      {query.data && !query.isError ? (
        query.data.length ? (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {query.data.map((token) => (
              <ApiTokenItem
                actionsDisabled={rotateMutation.isPending || revokeMutation.isPending}
                key={token.id}
                onRevoke={() => setTokenToRevoke(token)}
                onRotate={() => setTokenToRotate(token)}
                token={token}
              />
            ))}
          </ul>
        ) : (
          <div className="flex items-center gap-3 rounded-lg border border-dashed border-border p-5 text-muted-foreground">
            <KeyRound aria-hidden="true" className="size-5 shrink-0" />
            <p className="text-sm">Nenhum token ativo.</p>
          </div>
        )
      ) : null}

      <McpConnectionSettings />

      <Dialog
        // The secret is shown only once, so a stray click outside must not discard it.
        disablePointerDismissal={Boolean(createdToken)}
        onOpenChange={changeDialogOpen}
        open={dialogOpen}
      >
        <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto" guarded>
          <DialogHeader>
            <DialogTitle>{createdToken ? "Copie o token" : "Criar token"}</DialogTitle>
            <DialogDescription>
              {createdToken
                ? "O token não será exibido novamente ao fechar esta janela."
                : "Quem tiver o token acessa suas finanças até ele expirar ou ser revogado."}
            </DialogDescription>
          </DialogHeader>
          {createdToken ? (
            <CreatedApiToken onClose={() => changeDialogOpen(false)} token={createdToken} />
          ) : (
            <ApiTokenForm
              createMutation={createMutation}
              onCancel={() => changeDialogOpen(false)}
              onCreated={showCreatedToken}
            />
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog
        onOpenChange={(open) => {
          if (!open && !rotateMutation.isPending) setTokenToRotate(null);
        }}
        open={Boolean(tokenToRotate)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Renovar este token?</AlertDialogTitle>
            <AlertDialogDescription>
              {tokenToRotate
                ? `O token atual de ${tokenToRotate.name} deixa de funcionar agora. O novo mantém a permissão e vale por ${apiTokenLifetimeLabels[tokenToRotate.lifetimeInDays]}.`
                : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={rotateMutation.isPending}>Cancelar</AlertDialogCancel>
            <Button
              disabled={rotateMutation.isPending}
              onClick={() => {
                if (tokenToRotate) void rotate(tokenToRotate.id);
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
          if (!open && !revokeMutation.isPending) setTokenToRevoke(null);
        }}
        open={Boolean(tokenToRevoke)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revogar este token?</AlertDialogTitle>
            <AlertDialogDescription>
              {tokenToRevoke
                ? `${tokenToRevoke.name} perde o acesso imediatamente. Os lançamentos já feitos são mantidos.`
                : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={revokeMutation.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={revokeMutation.isPending}
              onClick={() => {
                if (tokenToRevoke) void revoke(tokenToRevoke.id);
              }}
              variant="destructive"
            >
              {revokeMutation.isPending ? "Revogando…" : "Revogar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsSection>
  );
}
