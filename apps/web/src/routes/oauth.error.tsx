import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/components/auth/auth-page";

export const Route = createFileRoute("/oauth/error")({
  head: () => ({ meta: [{ title: "Conexão não concluída · OpenMonetis" }] }),
  component: OAuthErrorPage,
});

// The details in the address come from whoever wrote the link, so none of them is shown.
function OAuthErrorPage() {
  return (
    <AuthPage
      description="O pedido é inválido ou expirou. Nenhum acesso foi liberado. Volte ao aplicativo e conecte de novo; se o erro continuar, remova a conexão nele e crie outra."
      title="Conexão não concluída"
    />
  );
}
