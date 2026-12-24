import { useEffect } from "react";
import { consumeFlashToast } from "@/lib/flash-toast";
import { toast } from "@/lib/toast";

export function FlashToast() {
  useEffect(() => {
    const message = consumeFlashToast();
    if (message) toast.success(message);
  }, []);

  return null;
}
