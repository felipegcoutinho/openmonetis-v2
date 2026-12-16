import { CircleCheck } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { celebrate as celebrateWin } from "@/lib/celebrate";

export function PaymentSuccess({
  celebrate,
  description,
  onClose,
  title,
}: {
  celebrate: boolean;
  description: string;
  onClose: () => void;
  title: string;
}) {
  useEffect(() => {
    if (celebrate) return celebrateWin();
  }, [celebrate]);

  return (
    <div className="grid justify-items-center gap-6 px-2 py-7 text-center">
      <div className="relative grid size-20 place-items-center">
        <span className="absolute size-20 rounded-full bg-success/15" />
        <span className="absolute size-16 animate-ping rounded-full bg-success/10 motion-reduce:animate-none" />
        <span className="relative grid size-14 place-items-center rounded-full bg-success text-background shadow-lg">
          <CircleCheck aria-hidden="true" className="size-7" />
        </span>
      </div>

      <div className="grid gap-2">
        <DialogTitle className="text-xl">{title}</DialogTitle>
        <DialogDescription className="max-w-sm leading-relaxed">{description}</DialogDescription>
      </div>

      <Button className="min-w-32" onClick={onClose} type="button">
        Fechar
      </Button>
    </div>
  );
}
