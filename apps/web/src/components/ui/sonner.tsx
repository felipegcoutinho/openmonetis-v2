import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { Toaster as Sonner, type ToasterProps } from "sonner";
import { useTheme } from "@/components/theme-provider";

function Toaster({ ...props }: ToasterProps) {
  const { appearance } = useTheme();

  return (
    <Sonner
      theme={appearance.theme}
      className="toaster group"
      containerAriaLabel="Notificações"
      icons={{
        success: <CircleCheckIcon className="size-5 text-success" />,
        info: <InfoIcon className="size-5 text-info" />,
        warning: <TriangleAlertIcon className="size-5 text-warning" />,
        error: <OctagonXIcon className="size-5 text-destructive" />,
        loading: <Loader2Icon className="size-5 animate-spin" />,
      }}
      style={
        {
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "calc(var(--radius) * 1.4)",
        } as React.CSSProperties
      }
      // Sonner injects its styles outside any cascade layer, so overriding them takes `!`.
      toastOptions={{
        closeButtonAriaLabel: "Fechar notificação",
        classNames: {
          // More see-through than other `material` surfaces, so the blur shows; solid on request.
          toast:
            "material bg-popover/55! [@media(prefers-reduced-transparency:reduce)]:bg-popover! gap-3! pointer-coarse:gap-2! py-2.5! pr-2.5! pl-4! font-sans text-sm! shadow-md! focus-visible:ring-2! focus-visible:ring-ring!",
          icon: "m-0! size-5! [&_svg]:m-0!",
          content: "py-1",
          description: "text-popover-foreground/80!",
          actionButton:
            "m-0! h-8! rounded-lg! bg-foreground! px-3! text-background! text-sm! focus-visible:ring-2! focus-visible:ring-ring! pointer-coarse:h-11!",
          // Inside the toast, after the action: Sonner's own is a small disc over the corner.
          closeButton:
            "static! order-last size-8! shrink-0 transform-none! rounded-lg! border-transparent! bg-transparent! text-muted-foreground! hover:bg-muted! hover:text-foreground! focus-visible:ring-2! focus-visible:ring-ring! pointer-coarse:size-11!",
        },
      }}
      {...props}
    />
  );
}

export { Toaster };
