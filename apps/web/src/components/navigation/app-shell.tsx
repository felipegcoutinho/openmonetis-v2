import type { ReactNode } from "react";

/**
 * Content of a signed-in page. The navbar comes from the `_app` layout route, outside `<main>`, so
 * the header and navigation keep their own landmarks (WCAG 1.3.1).
 */
export function AppShell({ children }: { children: ReactNode }) {
  return <main>{children}</main>;
}
