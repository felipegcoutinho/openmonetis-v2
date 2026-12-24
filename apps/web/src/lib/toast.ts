import { type ExternalToast, toast as sonner } from "sonner";

const CONFIRMATION_DURATION_MS = 4000;
const PROBLEM_DURATION_MS = 6000;
const ACTION_DURATION_MS = 8000;

type ToastMessage = Parameters<typeof sonner.success>[0];

function withDuration(duration: number, options?: ExternalToast): ExternalToast {
  return { duration: options?.action ? ACTION_DURATION_MS : duration, ...options };
}

/**
 * Sonner only takes one duration for every toast. Problems stay longer than confirmations, and
 * anything with an action (such as "Desfazer") stays the longest, so there is time to reach it.
 */
export const toast = {
  success: (message: ToastMessage, options?: ExternalToast) =>
    sonner.success(message, withDuration(CONFIRMATION_DURATION_MS, options)),
  info: (message: ToastMessage, options?: ExternalToast) =>
    sonner.info(message, withDuration(CONFIRMATION_DURATION_MS, options)),
  warning: (message: ToastMessage, options?: ExternalToast) =>
    sonner.warning(message, withDuration(PROBLEM_DURATION_MS, options)),
  error: (message: ToastMessage, options?: ExternalToast) =>
    sonner.error(message, withDuration(PROBLEM_DURATION_MS, options)),
};
