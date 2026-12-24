import { createDefaultDashboardWidgetPreferences } from "@openmonetis/domain/dashboard";
import { RotateCcw } from "lucide-react";
import { useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { isDefaultDashboardWidgetPreferences } from "../dashboard.presentation";
import { useDashboardWidgetEditor } from "../useDashboardWidgetEditor";

export function DashboardRestoreDefaultButton({
  className,
  labeled = false,
}: {
  className?: string;
  labeled?: boolean;
}) {
  const { canEdit, preferences, update } = useDashboardWidgetEditor();
  const [open, setOpen] = useState(false);
  const isDefault = isDefaultDashboardWidgetPreferences(preferences);

  function restore() {
    update(() => createDefaultDashboardWidgetPreferences());
    setOpen(false);
    toast.success("Visão geral restaurada ao padrão");
  }

  return (
    <>
      <Tooltip>
        <TooltipTrigger
          aria-label={labeled ? undefined : "Restaurar organização padrão"}
          disabled={!canEdit || isDefault}
          onClick={() => setOpen(true)}
          render={
            <Button
              className={cn(
                labeled
                  ? "w-auto gap-1.5 px-2.5 text-muted-foreground hover:text-foreground"
                  : "max-md:size-11 text-muted-foreground hover:text-foreground",
                className,
              )}
              size="icon-sm"
              type="button"
              variant="ghost"
            />
          }
        >
          <RotateCcw aria-hidden="true" />
          {labeled ? <span>Restaurar organização padrão</span> : null}
        </TooltipTrigger>
        <TooltipContent>Restaurar organização padrão</TooltipContent>
      </Tooltip>
      <AlertDialog onOpenChange={setOpen} open={open}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restaurar a organização padrão?</AlertDialogTitle>
            <AlertDialogDescription>
              Todos os widgets voltam a aparecer, na ordem original de cada grupo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={restore}>Restaurar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
