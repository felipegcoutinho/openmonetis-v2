import { useQuery } from "@tanstack/react-query";
import { Check, TriangleAlert, X } from "lucide-react";
import { useEffect, useState } from "react";
import { AuthPage } from "@/components/auth/auth-page";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { useAnswerMcpConsentMutation } from "../mcp-connections.mutations";
import {
  getMcpClientErrorMessage,
  getMcpClientLabel,
  getMcpClientOrigin,
  getMcpConsentErrorMessage,
} from "../mcp-connections.presentation";
import { mcpClientQueryOptions } from "../mcp-connections.queries";

type AuthorizationRequest = { clientId: string; redirectUri: string };

export function McpConsentPage() {
  const [request, setRequest] = useState<AuthorizationRequest | null>(null);

  // Read from the browser instead of the router, which would convert values such as numbers.
  useEffect(() => {
    const parameters = new URLSearchParams(window.location.search);
    setRequest({
      clientId: parameters.get("client_id") ?? "",
      redirectUri: parameters.get("redirect_uri") ?? "",
    });
  }, []);

  if (!request) return <AuthPage description="Carregando o pedido…" title="Conectar aplicativo" />;
  return <McpConsent {...request} />;
}

function McpConsent({ clientId, redirectUri }: AuthorizationRequest) {
  const session = authClient.useSession();
  const client = useQuery(mcpClientQueryOptions(clientId, redirectUri));
  const answer = useAnswerMcpConsentMutation();
  // Stays busy after the answer, while the browser goes back to the program.
  const isBusy = answer.isPending || answer.isSuccess;

  if (client.isPending) {
    return <AuthPage description="Carregando o pedido…" title="Conectar aplicativo" />;
  }
  if (client.isError) {
    return (
      <AuthPage
        description={getMcpClientErrorMessage(client.error)}
        title="Conexão não concluída"
      />
    );
  }

  return (
    <AuthPage
      description="Este aplicativo quer consultar suas finanças no OpenMonetis."
      title={`Conectar ${getMcpClientLabel(client.data)}?`}
    >
      <div className="grid gap-6">
        <dl className="grid gap-3 rounded-lg border border-border p-4 text-sm">
          <div className="grid gap-1">
            <dt className="text-muted-foreground">Você será levado para</dt>
            <dd className="font-medium font-mono break-all">{getMcpClientOrigin(client.data)}</dd>
          </div>
          {session.data ? (
            <div className="grid gap-1">
              <dt className="text-muted-foreground">Sua conta</dt>
              <dd className="break-all">{session.data.user.email}</dd>
            </div>
          ) : null}
        </dl>

        <ul className="grid gap-3 text-sm">
          <li className="flex gap-2.5">
            <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
            <span>
              Pode ver contas, lançamentos, cartões, orçamentos, metas e nomes de pessoas. O que ele
              consultar sai do OpenMonetis.
            </span>
          </li>
          <li className="flex gap-2.5">
            <X aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span>Não pode criar, alterar nem excluir nada.</span>
          </li>
        </ul>

        <Alert>
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>Você iniciou esta conexão?</AlertTitle>
          <AlertDescription>
            {client.data.isLocalClient
              ? "O pedido veio de um programa neste computador, e o nome é informado por ele. Permita só se você acabou de pedir a conexão."
              : "O nome é informado pelo próprio aplicativo. Permita só se você reconhece o endereço acima."}
          </AlertDescription>
        </Alert>

        {answer.isError ? (
          <p className="text-destructive text-sm" role="alert">
            {getMcpConsentErrorMessage(answer.error)}
          </p>
        ) : null}

        <div className="grid gap-2 sm:grid-cols-2">
          <Button
            className="sm:order-last"
            disabled={isBusy}
            onClick={() => answer.mutate(true)}
            type="button"
          >
            {isBusy && answer.variables ? "Conectando…" : "Permitir acesso"}
          </Button>
          <Button
            disabled={isBusy}
            onClick={() => answer.mutate(false)}
            type="button"
            variant="outline"
          >
            {isBusy && !answer.variables ? "Negando…" : "Negar"}
          </Button>
        </div>
        <p className="text-muted-foreground text-xs text-pretty">
          O acesso vale até você revogar em Ajustes › Integrações, ou após 30 dias sem uso.
        </p>
      </div>
    </AuthPage>
  );
}
