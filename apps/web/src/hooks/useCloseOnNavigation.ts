import { useLocation } from "@tanstack/react-router";
import { useState } from "react";

/**
 * The navigation stays mounted across pages, so whatever it has open must close when the page
 * changes, including through the browser's back button. `close` may only set the caller's state.
 */
export function useCloseOnNavigation(close: () => void) {
  const pathname = useLocation({ select: (location) => location.pathname });
  const [currentPathname, setCurrentPathname] = useState(pathname);
  if (currentPathname !== pathname) {
    setCurrentPathname(pathname);
    close();
  }
}
