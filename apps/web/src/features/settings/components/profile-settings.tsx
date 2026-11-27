import { formatDateInBrazil } from "@openmonetis/shared/date-time";
import type { ReplacePersonInput } from "@openmonetis/validators/people";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Image } from "@unpic/react";
import { ChevronRight, KeyRound, Pencil, ReceiptText, UserRound } from "lucide-react";
import { useState } from "react";
import { SettingsPanel, SettingsSection } from "@/components/settings-panel";
import { SettingsQueryError } from "@/components/settings-query-error";
import { SettingsRow } from "@/components/settings-row";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PersonDialog } from "@/features/people/components/person-dialog";
import { useReplacePersonMutation } from "@/features/people/people.mutations";
import { personQueryOptions } from "@/features/people/people.queries";
import { authClient } from "@/lib/auth-client";
import { passkeysQueryOptions, settingsSecurityQueryOptions } from "../settings.queries";

export function ProfileSettings() {
  const personQuery = useQuery(personQueryOptions("admin"));
  const replacePerson = useReplacePersonMutation();
  const [editing, setEditing] = useState(false);

  if (personQuery.isPending) {
    return (
      <div aria-label="Carregando perfil" className="grid gap-4" role="status">
        <Skeleton className="h-40 rounded-xl" />
        <Skeleton className="h-32 rounded-xl" />
      </div>
    );
  }

  if (!personQuery.data) {
    return (
      <SettingsQueryError
        message="Não foi possível carregar seu perfil."
        isRetrying={personQuery.isFetching}
        onRetry={() => void personQuery.refetch()}
      />
    );
  }

  const person = personQuery.data;

  async function updateProfile(input: ReplacePersonInput) {
    await replacePerson.mutateAsync({ id: person.id, input });
    setEditing(false);
  }

  return (
    <>
      <SettingsPanel>
        <SettingsSection
          contentClassName="grid gap-5"
          description="Você é a pessoa principal da conta e também aparece em Pessoas, com seus lançamentos e o resumo do mês."
          icon={UserRound}
          title="Seus dados"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-4">
              {person.avatarUrl ? (
                <Image
                  alt={`Avatar de ${person.name}`}
                  className="size-16 shrink-0 rounded-full object-cover"
                  height={64}
                  layout="fixed"
                  src={person.avatarUrl}
                  width={64}
                />
              ) : (
                <span className="grid size-16 shrink-0 place-items-center rounded-full bg-muted font-medium text-lg text-muted-foreground">
                  {person.name.slice(0, 1).toUpperCase()}
                </span>
              )}
              <div className="min-w-0">
                <p className="truncate font-heading font-medium text-lg">{person.name}</p>
                <p className="truncate text-muted-foreground text-sm">{person.email}</p>
              </div>
            </div>
            <div className="grid gap-2 sm:flex sm:shrink-0">
              <Button onClick={() => setEditing(true)} type="button" variant="outline">
                <Pencil aria-hidden="true" />
                Editar perfil
              </Button>
              <Button asChild variant="outline">
                <Link params={{ personId: person.id }} to="/people/$personId">
                  <ReceiptText aria-hidden="true" />
                  Ver meus lançamentos
                </Link>
              </Button>
            </div>
          </div>
          <p className="text-muted-foreground text-sm leading-relaxed">
            O e-mail exibido é o mesmo usado para entrar. Ao alterá-lo, use o novo endereço no
            próximo acesso.
          </p>
        </SettingsSection>

        <ProfileAccessSection />
      </SettingsPanel>

      <PersonDialog
        onOpenChange={setEditing}
        onSubmit={(input) => updateProfile(input as ReplacePersonInput)}
        open={editing}
        person={person}
      />
    </>
  );
}

function ProfileAccessSection() {
  const session = authClient.useSession();
  const securityQuery = useQuery(settingsSecurityQueryOptions());
  const passkeysQuery = useQuery(passkeysQueryOptions());
  const createdAt = session.data?.user.createdAt;
  const methods = [
    securityQuery.data ? (securityQuery.data.passwordChangeAvailable ? "Senha" : "Google") : null,
    passkeysQuery.data?.length
      ? passkeysQuery.data.length === 1
        ? "1 chave de acesso"
        : `${passkeysQuery.data.length} chaves de acesso`
      : null,
  ].filter(Boolean);
  const loadingMethods = securityQuery.isPending || passkeysQuery.isPending;

  return (
    <SettingsSection
      description="Resumo de como você entra no OpenMonetis."
      icon={KeyRound}
      title="Acesso"
    >
      <div className="divide-y divide-border">
        <SettingsRow
          description="Métodos ativos para entrar nesta conta."
          id="profile-access-methods"
          label="Formas de entrar"
        >
          <div className="grid justify-items-start gap-1 sm:justify-items-end">
            <p className="font-medium text-sm sm:text-right" id="profile-access-methods">
              {loadingMethods ? "Carregando…" : methods.join(" · ") || "Indisponível"}
            </p>
            <Link
              className="-my-1 inline-flex min-h-11 items-center gap-1 rounded-md text-brand-strong text-sm outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-8"
              search={{ tab: "security" }}
              to="/settings"
            >
              Gerenciar em Segurança
              <ChevronRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        </SettingsRow>
        {createdAt ? (
          <SettingsRow
            description="Data em que seu acesso foi criado."
            id="profile-created-at"
            label="Conta criada em"
          >
            <p className="font-medium text-sm sm:text-right" id="profile-created-at">
              {formatDateInBrazil(new Date(createdAt), { dateStyle: "long" })}
            </p>
          </SettingsRow>
        ) : null}
      </div>
    </SettingsSection>
  );
}
