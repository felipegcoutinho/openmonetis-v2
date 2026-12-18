import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export function TokenDetail({
  children,
  className,
  icon: Icon,
}: {
  children: ReactNode;
  className?: string;
  icon: LucideIcon;
}) {
  return (
    <li className={cn("flex items-center gap-1.5", className)}>
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      {children}
    </li>
  );
}

export function TokenAction({
  children,
  className,
  disabled,
  label,
  onClick,
  tooltip,
}: {
  children: ReactNode;
  className?: string;
  disabled: boolean;
  label: string;
  onClick: () => void;
  tooltip: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={label}
            className={cn("text-muted-foreground", className)}
            disabled={disabled}
            onClick={onClick}
            size="icon"
            type="button"
            variant="ghost"
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{tooltip}</TooltipContent>
    </Tooltip>
  );
}
