import type { ReactNode } from "react";
import { OpenMonetisLogo } from "@/components/openmonetis-logo";

/** Frame of the pages opened by another program, where the logo must not lead elsewhere. */
export function AuthPage({
  children,
  description,
  title,
}: {
  children?: ReactNode;
  description: ReactNode;
  title: string;
}) {
  return (
    <main className="relative isolate flex min-h-svh flex-col items-center justify-center gap-8 overflow-hidden bg-background px-4 py-16">
      <div
        aria-hidden="true"
        className="atmospheric-wash absolute top-1/2 left-1/2 -z-10 size-[min(42rem,90vw)] -translate-x-1/2 -translate-y-1/2 opacity-55"
      />
      <OpenMonetisLogo />
      <section className="w-full max-w-md rounded-card border border-border bg-background/85 p-6 backdrop-blur-md sm:p-8">
        <h1 className="mt-3 font-heading text-4xl font-normal text-balance break-words">{title}</h1>
        <p className="mt-3 text-muted-foreground text-sm text-pretty">{description}</p>
        {children ? <div className="mt-8">{children}</div> : null}
      </section>
    </main>
  );
}
