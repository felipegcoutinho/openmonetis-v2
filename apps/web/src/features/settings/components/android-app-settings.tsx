import { useQuery } from "@tanstack/react-query";
import { Download, QrCode, Smartphone } from "lucide-react";
import { type ReactNode, useState } from "react";
import { SettingsSection } from "@/components/settings-panel";
import { SettingsQueryError } from "@/components/settings-query-error";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DeviceTokenSettings } from "@/features/device-tokens/components/device-token-settings";
import { deviceTokensQueryOptions } from "@/features/device-tokens/device-tokens.queries";
import { MobilePairingDialog } from "@/features/mobile-pairing/components/mobile-pairing-dialog";
import { MobileSessionList } from "@/features/mobile-pairing/components/mobile-session-list";
import { mobileSessionsQueryOptions } from "@/features/mobile-pairing/mobile-pairing.queries";

const androidAppUrl = "https://github.com/felipegcoutinho/openmonetis-app-android/releases";

function SetupStep({
  action,
  children,
  number,
  title,
}: {
  action?: ReactNode;
  children: ReactNode;
  number: number;
  title: string;
}) {
  return (
    <li className="flex gap-3 py-4 first:pt-0 last:pb-0">
      <span
        aria-hidden="true"
        className="grid size-6 shrink-0 place-items-center rounded-full bg-muted font-medium text-muted-foreground text-xs tabular-nums"
      >
        {number}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid gap-1">
          <h3 className="font-medium text-sm leading-6">{title}</h3>
          <p className="max-w-prose text-pretty text-muted-foreground text-sm leading-relaxed">
            {children}
          </p>
        </div>
        {action}
      </div>
    </li>
  );
}

export function AndroidAppSettings() {
  const [pairingOpen, setPairingOpen] = useState(false);
  const sessionsQuery = useQuery(mobileSessionsQueryOptions());
  const tokensQuery = useQuery(deviceTokensQueryOptions());
  const sessions = sessionsQuery.data ?? [];
  const isCapturing = Boolean(tokensQuery.data?.length);
  const isLoading = sessionsQuery.isLoading || tokensQuery.isLoading;
  const isFirstSetup = !sessionsQuery.isError && !sessions.length && !isCapturing;

  return (
    <SettingsSection
      contentClassName="grid gap-6"
      description="Suas finanças no celular, com captura das notificações do banco pelo Companion, que já vem no aplicativo."
      icon={Smartphone}
      title="Aplicativo Android"
    >
      {isLoading ? (
        <div className="grid gap-2" role="status" aria-label="Carregando celulares">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      ) : isFirstSetup ? (
        <ol className="divide-y divide-border">
          <SetupStep
            action={
              <Button asChild className="w-full shrink-0 sm:w-auto" variant="outline">
                <a href={androidAppUrl} rel="noreferrer" target="_blank">
                  <Download aria-hidden="true" /> Baixar aplicativo
                </a>
              </Button>
            }
            number={1}
            title="Instale o aplicativo"
          >
            Funciona no Android 8 ou mais recente.
          </SetupStep>
          <SetupStep
            action={
              <Button
                className="w-full shrink-0 sm:w-auto"
                onClick={() => setPairingOpen(true)}
                type="button"
              >
                <QrCode aria-hidden="true" /> Conectar celular
              </Button>
            }
            number={2}
            title="Entre com um QR Code"
          >
            Gere o código aqui e escaneie no aplicativo. Não precisa digitar senha.
          </SetupStep>
          <SetupStep number={3} title="Capture notificações do banco (opcional)">
            No aplicativo, abra{" "}
            <strong className="font-medium text-foreground">Menu › Companion</strong> e ative a
            captura automática. As compras chegam à Caixa de entrada para você revisar.
          </SetupStep>
        </ol>
      ) : (
        <div className="grid gap-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="font-medium text-sm">Celulares conectados</h3>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button asChild variant="ghost">
                <a href={androidAppUrl} rel="noreferrer" target="_blank">
                  <Download aria-hidden="true" /> Baixar aplicativo
                </a>
              </Button>
              <Button onClick={() => setPairingOpen(true)} type="button" variant="outline">
                <QrCode aria-hidden="true" /> Conectar celular
              </Button>
            </div>
          </div>
          {sessionsQuery.isError ? (
            <SettingsQueryError
              message="Não foi possível carregar os celulares conectados."
              isRetrying={sessionsQuery.isFetching}
              onRetry={() => void sessionsQuery.refetch()}
            />
          ) : sessions.length ? (
            <MobileSessionList sessions={sessions} />
          ) : (
            <p className="text-muted-foreground text-sm">Nenhum celular conectado por QR Code.</p>
          )}
          {tokensQuery.data && !isCapturing ? (
            <p className="text-pretty text-muted-foreground text-sm leading-relaxed">
              Para capturar notificações do banco, abra{" "}
              <strong className="font-medium text-foreground">Menu › Companion</strong> no
              aplicativo e ative a captura automática.
            </p>
          ) : null}
        </div>
      )}

      {isLoading ? null : <DeviceTokenSettings />}
      <MobilePairingDialog onOpenChange={setPairingOpen} open={pairingOpen} />
    </SettingsSection>
  );
}
