import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { LoginForm } from "@/components/auth/login-form";
import { PublicOnlyRoute } from "@/components/auth/public-only-route";
import { OpenMonetisLogo } from "@/components/openmonetis-logo";
import { Button } from "@/components/ui/button";
import { authConfigQueryOptions } from "@/features/auth-config/auth-config.queries";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "Entrar · OpenMonetis" }] }),
  component: LoginPage,
});

function LoginPage() {
  const configuration = useQuery(authConfigQueryOptions());
  return (
    <PublicOnlyRoute>
      <main className="relative isolate flex min-h-svh flex-col items-center justify-center gap-8 overflow-hidden bg-background px-4 py-16">
        <div
          aria-hidden="true"
          className="atmospheric-wash absolute top-1/2 left-1/2 -z-10 size-[min(42rem,90vw)] -translate-x-1/2 -translate-y-1/2 opacity-55"
        />
        <Link to="/">
          <OpenMonetisLogo />
        </Link>
        <section className="w-full max-w-md rounded-card border border-border bg-background/85 p-6 backdrop-blur-md sm:p-8">
          <h1 className="page-title mt-3">Entrar</h1>
          <p className="mt-3 text-muted-foreground text-sm">
            Acesse seu controle financeiro do OpenMonetis.
          </p>
          <div className="mt-8">
            <LoginForm />
          </div>
          {configuration.data?.signupEnabled ? (
            <p className="mt-6 text-center text-muted-foreground text-sm">
              Ainda não tem conta?{" "}
              <Link className="font-medium text-brand-strong hover:underline" to="/signup">
                Criar conta
              </Link>
            </p>
          ) : null}
          {configuration.isError ? (
            <div className="mt-6 grid gap-2 text-center">
              <p className="text-muted-foreground text-sm">
                Não foi possível verificar as opções de acesso.
              </p>
              <Button type="button" variant="ghost" onClick={() => void configuration.refetch()}>
                Tentar novamente
              </Button>
            </div>
          ) : null}
        </section>
      </main>
    </PublicOnlyRoute>
  );
}
