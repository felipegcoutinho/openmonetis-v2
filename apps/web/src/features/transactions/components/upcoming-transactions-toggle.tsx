import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatUpcomingCount } from "../transactions.presentation";

/** Opens the transactions still to come, which stay outside the list pagination. */
export function UpcomingTransactionsToggle({
  className,
  onOpenChange,
  open,
  total,
}: {
  className?: string;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  total: number;
}) {
  return (
    <Button
      aria-expanded={open}
      className={cn("justify-start gap-2 px-2 text-foreground", className)}
      onClick={() => onOpenChange(!open)}
      type="button"
      variant="ghost"
    >
      <ChevronRight
        aria-hidden="true"
        className={cn(
          "size-4 text-muted-foreground transition-transform motion-reduce:transition-none",
          open && "rotate-90",
        )}
      />
      Próximos
      <span className="font-normal text-muted-foreground">{formatUpcomingCount(total)}</span>
    </Button>
  );
}
