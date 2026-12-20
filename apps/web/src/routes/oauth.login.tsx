import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/components/auth/auth-page";
import { LoginForm } from "@/components/auth/login-form";

export const Route = createFileRoute("/oauth/login")({
  head: () => ({ meta: [{ title: "Entrar · OpenMonetis" }] }),
  component: OAuthLoginPage,
});

function OAuthLoginPage() {
  return (
    <AuthPage
      description="Um aplicativo quer se conectar ao OpenMonetis. Entre para ver o pedido; nada é liberado ainda."
      title="Entrar"
    >
      <LoginForm resumesAuthorization />
    </AuthPage>
  );
}
