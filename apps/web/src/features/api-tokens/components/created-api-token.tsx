import type { CreatedApiTokenOutput } from "@openmonetis/validators/api-tokens";
import { CopyFeedback } from "@/components/copy-feedback";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";
import { toast } from "@/lib/toast";
import {
  apiTokenPermissionLabels,
  formatApiBaseUrl,
  formatApiTokenDate,
} from "../api-tokens.presentation";

export function CreatedApiToken({
  onClose,
  token,
}: {
  onClose: () => void;
  token: CreatedApiTokenOutput;
}) {
  const tokenCopy = useCopyToClipboard();

  async function copyToken() {
    const copied = await tokenCopy.copy(token.token);
    if (!copied) toast.error("Não foi possível copiar. Selecione o token manualmente.");
  }

  return (
    <div className="grid gap-4">
      <div className="grid gap-1">
        <p className="font-medium text-sm">{token.name}</p>
        <p className="font-mono text-muted-foreground text-xs">
          {apiTokenPermissionLabels[token.permission]} · expira em{" "}
          {formatApiTokenDate(token.expiresAt)}
        </p>
      </div>
      <div className="rounded-lg border bg-muted/40 p-3">
        <code className="block break-all font-mono text-xs select-all">{token.token}</code>
      </div>
      <Button onClick={() => void copyToken()} type="button">
        <CopyFeedback copied={tokenCopy.copied} copiedLabel="Token copiado" label="Copiar token" />
      </Button>
      <dl className="grid gap-3 text-sm">
        <div className="grid gap-1">
          <dt className="text-muted-foreground">Endereço da API</dt>
          <dd>
            <code className="break-all font-mono text-xs select-all">
              {formatApiBaseUrl(window.location.origin)}
            </code>
          </dd>
        </div>
        <div className="grid gap-1">
          <dt className="text-muted-foreground">Cabeçalho de cada requisição</dt>
          <dd>
            <code className="break-all font-mono text-xs">
              Authorization: Bearer {token.tokenPrefix}…
            </code>
          </dd>
        </div>
      </dl>
      <DialogFooter>
        <Button onClick={onClose} type="button" variant="outline">
          Concluir
        </Button>
      </DialogFooter>
    </div>
  );
}
