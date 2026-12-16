import type { InboxItemStatus } from "@openmonetis/domain/inbox";

import { CircleCheck } from "lucide-react";
import type { CSSProperties } from "react";

import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** Directions the sparkles fly out from the check when the inbox has just been cleared. */
const SPARKLES = [
  { x: "-1.75rem", y: "-1.25rem", delay: "0ms" },
  { x: "1.9rem", y: "-1rem", delay: "40ms" },
  { x: "-1.5rem", y: "1.4rem", delay: "80ms" },
  { x: "1.6rem", y: "1.3rem", delay: "20ms" },
  { x: "0rem", y: "-2.1rem", delay: "60ms" },
] as const;

export function InboxEmpty({
  celebrate = false,
  filtered,
  status,
}: {
  /** The last pending capture was just handled: say so and let the check sparkle once. */
  celebrate?: boolean;
  filtered: boolean;
  status: InboxItemStatus;
}) {
  if (filtered) {
    return (
      <Card>
        <CardContent className="grid place-items-center py-16 text-center">
          <p className="font-medium">Nenhuma captura com estes filtros</p>
          <p className="mt-1 text-muted-foreground text-sm">
            Remova os filtros de aplicativo ou data para ampliar a busca.
          </p>
        </CardContent>
      </Card>
    );
  }
  const copy = {
    pending: [
      "Nada para revisar",
      "Conecte o Companion em Ajustes para receber capturas. Se já está conectado, suas próximas capturas aparecerão aqui.",
    ],
    processed: [
      "Nenhuma captura confirmada",
      "Itens confirmados ficam disponíveis neste histórico.",
    ],
    discarded: ["Nenhum item descartado", "Capturas ignoradas podem ser restauradas por aqui."],
  }[status];
  const isInboxZero = celebrate && status === "pending";
  const [title, description] = isInboxZero
    ? (["Tudo em dia", "Você revisou todas as capturas. As próximas aparecem aqui."] as const)
    : copy;
  return (
    <Card>
      <CardContent className="grid place-items-center py-16 text-center">
        <span
          className={cn(
            "relative grid size-10 place-items-center rounded-full bg-success/10 text-success",
            isInboxZero && "animate-status-confirm",
          )}
        >
          <CircleCheck aria-hidden="true" className="size-6 stroke-[1.5]" />
          {isInboxZero
            ? SPARKLES.map((sparkle) => (
                <span
                  aria-hidden="true"
                  className="absolute size-1.5 animate-[sparkle-burst_700ms_var(--ease-out-strong)_both] rounded-full bg-success opacity-0 motion-reduce:hidden"
                  key={`${sparkle.x}${sparkle.y}`}
                  style={
                    {
                      "--sparkle-x": sparkle.x,
                      "--sparkle-y": sparkle.y,
                      animationDelay: sparkle.delay,
                    } as CSSProperties
                  }
                />
              ))
            : null}
        </span>
        <p className="mt-3 font-medium">{title}</p>
        <p className="mt-1 text-muted-foreground text-sm">{description}</p>
      </CardContent>
    </Card>
  );
}
