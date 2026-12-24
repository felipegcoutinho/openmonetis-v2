import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Megaphone, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/lib/toast";
import { useMarkReleaseSeenMutation } from "../releases.mutations";
import { releaseStateErrorMessage } from "../releases.presentation";
import { releasesQueryOptions } from "../releases.queries";

export function ReleaseNotice({ enabled }: { enabled: boolean }) {
  const releasesQuery = useQuery(releasesQueryOptions(enabled));
  const markSeenMutation = useMarkReleaseSeenMutation();
  const currentRelease = releasesQuery.data?.releases.find((release) => release.isCurrent);
  const currentVersion = currentRelease?.version;

  if (!releasesQuery.data?.hasUnseenCurrentRelease || !currentRelease || !currentVersion)
    return null;

  const dismiss = () => {
    markSeenMutation.mutate(currentVersion, {
      onError: () => toast.error(releaseStateErrorMessage()),
    });
  };

  return (
    // Positioned above the dashboard atmosphere (absolute, z-0 in the same shell), which would
    // otherwise paint its wash over the strip. A frosted surface keeps it legible over the brand.
    <aside
      className="relative z-10 border-border/60 border-b bg-background/75 backdrop-blur-md dark:border-brand/20 dark:bg-brand/10"
      aria-label="Novidades da versão"
    >
      <div className="project-container flex items-center gap-3 py-1.5 pr-[max(clamp(1rem,3.5vw,3rem),var(--safe-right))] pl-[max(clamp(1rem,3.5vw,3rem),var(--safe-left))] pointer-coarse:py-1">
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand/15 text-brand-strong">
          <Megaphone aria-hidden="true" className="size-3.5" />
        </span>
        <p className="min-w-0 flex-1 truncate text-sm">
          <span className="font-medium">
            {currentRelease.isPrerelease
              ? `Novidades da beta ${currentRelease.version}`
              : `Novidades da versão ${currentRelease.version}`}
          </span>
          <span className="hidden text-muted-foreground md:inline">
            {" "}
            · {currentRelease.summary}
          </span>
        </p>
        <div className="flex shrink-0 items-center gap-1 pointer-coarse:gap-2">
          <Button asChild size="sm" variant="outline">
            <Link aria-label="Ver novidades" onClick={dismiss} to="/changelog">
              <span className="sm:hidden">Ver</span>
              <span className="hidden sm:inline">Ver novidades</span>
            </Link>
          </Button>
          <Button
            aria-label="Dispensar aviso desta versão"
            disabled={markSeenMutation.isPending}
            onClick={dismiss}
            size="icon-sm"
            type="button"
            variant="ghost"
          >
            <X aria-hidden="true" />
          </Button>
        </div>
      </div>
    </aside>
  );
}
