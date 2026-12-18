import type { ApiTokenOutput } from "@openmonetis/validators/api-tokens";
import { CalendarClock, History, KeyRound, RefreshCw, Unplug } from "lucide-react";
import { TokenAction, TokenDetail } from "@/components/token-item-parts";
import { Badge } from "@/components/ui/badge";
import {
  apiTokenPermissionLabels,
  formatApiTokenDate,
  formatApiTokenLastUsed,
} from "../api-tokens.presentation";

export function ApiTokenItem({
  actionsDisabled,
  onRevoke,
  onRotate,
  token,
}: {
  actionsDisabled: boolean;
  onRevoke: () => void;
  onRotate: () => void;
  token: ApiTokenOutput;
}) {
  return (
    <li className="flex items-start gap-3 p-4">
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <p className="truncate font-medium text-sm" title={token.name}>
            {token.name}
          </p>
          <Badge className="font-mono shrink-0" variant="outline">
            {apiTokenPermissionLabels[token.permission]}
          </Badge>
          {token.expiresSoon ? (
            <Badge
              className="font-mono shrink-0 border-warning/30 bg-warning/10 text-warning"
              variant="outline"
            >
              Expira em breve
            </Badge>
          ) : null}
        </div>
        <ul className="font-mono mt-1.5 flex flex-col gap-1 text-muted-foreground text-xs sm:flex-row sm:flex-wrap sm:gap-x-4">
          <TokenDetail icon={KeyRound}>{token.tokenPrefix}…</TokenDetail>
          <TokenDetail icon={History}>{formatApiTokenLastUsed(token.lastUsedAt)}</TokenDetail>
          <TokenDetail
            className={token.expiresSoon ? "text-warning" : undefined}
            icon={CalendarClock}
          >
            Expira em {formatApiTokenDate(token.expiresAt)}
          </TokenDetail>
        </ul>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <TokenAction
          disabled={actionsDisabled}
          label={`Renovar token ${token.name}`}
          onClick={onRotate}
          tooltip="Renovar token"
        >
          <RefreshCw aria-hidden="true" />
        </TokenAction>
        <TokenAction
          className="hover:bg-destructive/10 hover:text-destructive"
          disabled={actionsDisabled}
          label={`Revogar token ${token.name}`}
          onClick={onRevoke}
          tooltip="Revogar token"
        >
          <Unplug aria-hidden="true" />
        </TokenAction>
      </div>
    </li>
  );
}
