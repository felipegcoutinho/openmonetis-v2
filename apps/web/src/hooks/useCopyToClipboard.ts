import { useEffect, useRef, useState } from "react";

/** How long a copy button shows its check before turning back into the copy icon. */
const COPIED_FEEDBACK_MS = 1500;

/**
 * Writes text to the clipboard and flags `copied` for a moment, so the button that copied can
 * confirm in place (a check instead of the copy icon) rather than through a distant toast.
 * `copy` resolves to `false` when the browser refuses, so the caller can explain the fallback.
 */
export function useCopyToClipboard() {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return false;
    }
    window.clearTimeout(timer.current);
    setCopied(true);
    timer.current = window.setTimeout(() => setCopied(false), COPIED_FEEDBACK_MS);
    return true;
  }

  return { copied, copy };
}
