import type { AccountOutput } from "@openmonetis/validators/accounts";
import type { CardOutput } from "@openmonetis/validators/cards";

import { Image } from "@unpic/react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function EntityOption({
  entity,
  aside,
}: {
  entity?: Pick<AccountOutput, "name" | "logo"> | Pick<CardOutput, "name" | "logo">;
  /** Shown at the end of the line, such as the account balance; the name truncates first. */
  aside?: ReactNode;
}) {
  if (!entity) return <span>Selecione</span>;
  return (
    <span className={cn("flex min-w-0 items-center gap-2", aside ? "w-full" : null)}>
      {entity.logo ? (
        <Image
          alt=""
          className="size-5 rounded-full object-contain"
          height={20}
          layout="fixed"
          src={entity.logo}
          width={20}
        />
      ) : (
        <span className="grid size-5 place-items-center rounded-full bg-muted text-2xs">
          {entity.name.slice(0, 2).toUpperCase()}
        </span>
      )}
      <span className="truncate">{entity.name}</span>
      {aside ? <span className="ms-auto shrink-0 ps-2">{aside}</span> : null}
    </span>
  );
}
