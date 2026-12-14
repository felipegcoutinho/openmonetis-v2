import { Skeleton } from "@/components/ui/skeleton";
import { formatDashboardDate, getDashboardGreeting } from "../dashboard.presentation";

export function DashboardWelcome({
  compactName = false,
  name,
}: {
  compactName?: boolean;
  name?: string | null;
}) {
  const displayName = name?.trim();
  const greetingName = compactName ? displayName?.split(/\s+/)[0] : displayName;

  return (
    <header className="space-y-1 md:space-y-2">
      <p
        className="text-[color:var(--dashboard-hero-muted,var(--muted-foreground))] text-xs md:text-sm"
        suppressHydrationWarning
      >
        {formatDashboardDate()}
      </p>
      {displayName ? (
        <h1 className="page-title text-[color:var(--dashboard-hero-fg,var(--foreground))]">
          <span
            className="text-[color:var(--dashboard-hero-muted,var(--muted-foreground))]"
            suppressHydrationWarning
          >
            {getDashboardGreeting()},
          </span>{" "}
          <span className="font-medium">{greetingName}</span>
        </h1>
      ) : (
        <div className="flex items-center gap-2">
          <h1
            className="page-title text-[color:var(--dashboard-hero-muted,var(--muted-foreground))]"
            suppressHydrationWarning
          >
            {getDashboardGreeting()},
          </h1>
          <Skeleton className="h-7 w-48" />
        </div>
      )}
    </header>
  );
}
