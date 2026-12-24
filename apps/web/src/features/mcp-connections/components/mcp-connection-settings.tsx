import type { McpConnectionOutput } from "@openmonetis/validators/mcp-connections";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock, Globe, History, Link2, Unplug } from "lucide-react";
import { useState } from "react";
import { CopyFeedback } from "@/components/copy-feedback";
import { SettingsQueryError } from "@/components/settings-query-error";
import { TokenAction, TokenDetail } from "@/components/token-item-parts";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatApiTokenDate } from "@/features/api-tokens/api-tokens.presentation";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";
import { toast } from "@/lib/toast";
import { useRevokeMcpConnectionMutation } from "../mcp-connections.mutations";
import { getMcpClientLabel, getMcpConnectionOrigins } from "../mcp-connections.presentation";
import { mcpConnectionsQueryOptions } from "../mcp-connections.queries";

/** Stays out of the way on installations without the MCP server and without connections. */
export function McpConnectionSettings() {
  const query = useQuery(mcpConnectionsQueryOptions());
  const revokeMutation = useRevokeMcpConnectionMutation();
  const addressCopy = useCopyToClipboard();
  const [connectionToRevoke, setConnectionToRevoke] = useState<McpConnectionOutput | null>(null);

  async function revoke(id: string) {
    try {
      await revokeMutation.mutateAsync(id);
      setConnectionToRevoke(null);
      toast.success("Conexão revogada");
    } catch {
      toast.error("Não foi possível revogar a conexão.");
    }
  }

  async function copyAddress(address: string) {
    const copied = await addressCopy.copy(address);
    if (!copied) toast.error("Não foi possível copiar. Selecione o endereço manualmente.");
  }

  if (query.isError) {
    return (
      <SettingsQueryError
        isRetrying={query.isFetching}
        message="Não foi possível carregar os aplicativos conectados."
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (!query.data?.serverUrl && !query.data?.connections.length) return null;
  const { connections, serverUrl } = query.data;

  return (
    <div className="grid gap-5 border-border border-t pt-5">
      <div className="grid gap-1">
        <p className="font-medium text-sm">Aplicativos conectados</p>
        <p className="text-muted-foreground text-sm">
          Assistentes de IA que você autorizou pelo MCP. Todos têm acesso só de leitura.
        </p>
      </div>

      {serverUrl ? (
        <div className="flex flex-col gap-3 rounded-lg border border-border p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="grid min-w-0 gap-1">
            <p className="text-muted-foreground text-xs">
              Para conectar, informe este endereço no assistente
            </p>
            <code className="break-all font-mono text-xs select-all">{serverUrl}</code>
          </div>
          <Button
            className="w-full shrink-0 sm:w-auto"
            onClick={() => void copyAddress(serverUrl)}
            type="button"
            variant="outline"
          >
            <CopyFeedback
              copied={addressCopy.copied}
              copiedLabel="Endereço copiado"
              label="Copiar endereço"
            />
          </Button>
        </div>
      ) : null}

      {connections.length ? (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {connections.map((connection) => {
            const label = getMcpClientLabel(connection);
            return (
              <li className="flex items-start gap-3 p-4" key={connection.id}>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <p className="truncate font-medium text-sm" title={label}>
                      {label}
                    </p>
                    <Badge className="font-mono shrink-0" variant="outline">
                      Só leitura
                    </Badge>
                  </div>
                  <ul className="font-mono mt-1.5 flex flex-col gap-1 text-muted-foreground text-xs sm:flex-row sm:flex-wrap sm:gap-x-4">
                    <TokenDetail icon={Globe}>
                      <span className="break-all">{getMcpConnectionOrigins(connection)}</span>
                    </TokenDetail>
                    <TokenDetail icon={Link2}>
                      Conectado em {formatApiTokenDate(connection.connectedAt)}
                    </TokenDetail>
                    <TokenDetail icon={History}>
                      Último acesso renovado em {formatApiTokenDate(connection.lastRenewedAt)}
                    </TokenDetail>
                    <TokenDetail icon={CalendarClock}>
                      Expira em {formatApiTokenDate(connection.expiresAt)} se não for usado
                    </TokenDetail>
                  </ul>
                </div>
                <TokenAction
                  className="hover:bg-destructive/10 hover:text-destructive"
                  disabled={revokeMutation.isPending}
                  label={`Revogar conexão ${label}`}
                  onClick={() => setConnectionToRevoke(connection)}
                  tooltip="Revogar conexão"
                >
                  <Unplug aria-hidden="true" />
                </TokenAction>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="flex items-center gap-3 rounded-lg border border-dashed border-border p-5 text-muted-foreground">
          <Link2 aria-hidden="true" className="size-5 shrink-0" />
          <p className="text-sm">Nenhum aplicativo conectado.</p>
        </div>
      )}

      <AlertDialog
        onOpenChange={(open) => {
          if (!open && !revokeMutation.isPending) setConnectionToRevoke(null);
        }}
        open={Boolean(connectionToRevoke)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revogar esta conexão?</AlertDialogTitle>
            <AlertDialogDescription>
              {connectionToRevoke
                ? `${getMcpClientLabel(connectionToRevoke)} perde o acesso imediatamente. O que já foi consultado continua com ele.`
                : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={revokeMutation.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={revokeMutation.isPending}
              onClick={() => {
                if (connectionToRevoke) void revoke(connectionToRevoke.id);
              }}
              variant="destructive"
            >
              {revokeMutation.isPending ? "Revogando…" : "Revogar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
