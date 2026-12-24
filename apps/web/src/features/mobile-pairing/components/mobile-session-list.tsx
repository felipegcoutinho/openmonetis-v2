import type { MobileSessionOutput } from "@openmonetis/validators/mobile-pairing";
import { Trash2 } from "lucide-react";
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
import { toast } from "@/lib/toast";
import { useRevokeMobileSessionMutation } from "../mobile-pairing.mutations";
import { formatMobileSessionDate } from "../mobile-pairing.presentation";

export function MobileSessionList({ sessions }: { sessions: MobileSessionOutput[] }) {
  const [revokeId, setRevokeId] = useState<string | null>(null);
  const revokeMutation = useRevokeMobileSessionMutation();

  async function revoke(id: string) {
    try {
      await revokeMutation.mutateAsync(id);
      toast.success("Sessão encerrada");
      setRevokeId(null);
    } catch {
      toast.error("Não foi possível encerrar a sessão.");
    }
  }

  return (
    <>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {sessions.map((sessionItem) => (
          <li
            className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
            key={sessionItem.id}
          >
            <div className="grid gap-1">
              <p className="font-medium text-sm">{sessionItem.deviceName}</p>
              <p className="text-muted-foreground text-xs">
                Conectado em {formatMobileSessionDate(sessionItem.createdAt)} · expira em{" "}
                {formatMobileSessionDate(sessionItem.expiresAt)}
              </p>
            </div>
            <Button
              disabled={revokeMutation.isPending}
              onClick={() => setRevokeId(sessionItem.id)}
              size="sm"
              type="button"
              variant="outline"
            >
              <Trash2 aria-hidden="true" /> Desconectar
            </Button>
          </li>
        ))}
      </ul>

      <AlertDialog
        onOpenChange={(open) => {
          if (!open && !revokeMutation.isPending) setRevokeId(null);
        }}
        open={Boolean(revokeId)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Desconectar este celular?</AlertDialogTitle>
            <AlertDialogDescription>
              A sessão de{" "}
              {sessions.find((item) => item.id === revokeId)?.deviceName ?? "este celular"} será
              encerrada imediatamente e exigirá novo login ou pareamento.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={revokeMutation.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={revokeMutation.isPending}
              onClick={() => {
                if (revokeId) void revoke(revokeId);
              }}
              variant="destructive"
            >
              {revokeMutation.isPending ? "Desconectando…" : "Desconectar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
