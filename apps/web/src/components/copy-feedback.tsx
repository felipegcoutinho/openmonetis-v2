import { Check, Clipboard } from "lucide-react";
import { IconSwap } from "@/components/icon-swap";

type CopyFeedbackProps = {
  copied: boolean;
  /** Label at rest, e.g. "Copiar código". */
  label: string;
  /** Label while the check shows, e.g. "Código copiado". Announced politely to screen readers. */
  copiedLabel: string;
};

/** Contents of a copy button: the clipboard morphs into a check and the label confirms the copy. */
export function CopyFeedback({ copied, label, copiedLabel }: CopyFeedbackProps) {
  return (
    <>
      <IconSwap active={copied} off={<Clipboard />} on={<Check />} />
      <span aria-live="polite">{copied ? copiedLabel : label}</span>
    </>
  );
}
