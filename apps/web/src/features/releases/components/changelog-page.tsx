import { useQuery } from "@tanstack/react-query";
import { ExternalLink, FlaskConical, History, RefreshCw } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/protected-route";
import { GithubIcon } from "@/components/github-icon";
import { AppShell } from "@/components/navigation/app-shell";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatReleaseDate,
  openMonetisRepositoryUrl,
  releaseErrorMessage,
  releaseSectionLabels,
} from "../releases.presentation";
import { releasesQueryOptions } from "../releases.queries";

export function ChangelogPage() {
  const releasesQuery = useQuery(releasesQueryOptions());
  const currentRelease = releasesQuery.data?.releases.find((release) => release.isCurrent);

  return (
    <ProtectedRoute>
      <AppShell>
        <section className="app-page project-container text-left">
          <PageHeader
            breadcrumbs={[{ label: "Visão geral", href: "/dashboard" }, { label: "Novidades" }]}
            description={
              <>
                Acompanhe novidades, melhorias e correções disponíveis no{" "}
                {/* Inline, not inline-flex: a flex link takes the icon's bottom edge as its
                    baseline, which lifts the name above the sentence and leaves the period low. */}
                <span className="whitespace-nowrap">
                  <a
                    className="font-medium text-foreground underline-offset-4 hover:underline focus-visible:underline"
                    href={openMonetisRepositoryUrl}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    <GithubIcon className="mr-1 inline-block size-[1.1em] align-[-0.2em]" />
                    OpenMonetis
                    <span className="sr-only"> (repositório no GitHub, abre em nova aba)</span>
                  </a>
                  .
                </span>
              </>
            }
            eyebrow="Aplicativo"
            icon={<History aria-hidden="true" className="size-5" />}
            title="Novidades"
          />

          {releasesQuery.isPending ? <ChangelogSkeleton /> : null}

          {releasesQuery.isError ? (
            <Card>
              <CardContent>
                <div className="flex w-full max-w-4xl flex-col items-start gap-4">
                  <p className="text-muted-foreground text-pretty text-sm">
                    {releaseErrorMessage()}
                  </p>
                  <Button onClick={() => releasesQuery.refetch()} type="button" variant="outline">
                    <RefreshCw aria-hidden="true" className="size-4" data-icon="inline-start" />
                    Tentar novamente
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {releasesQuery.data ? (
            <div className="grid grid-cols-1 gap-5 wrap-anywhere">
              {currentRelease?.isPrerelease ? (
                <Card className="border-warning/30 bg-warning/5">
                  <CardContent className="flex items-start gap-4">
                    <span
                      aria-hidden="true"
                      className="grid size-10 shrink-0 place-items-center rounded-lg bg-warning/10 text-warning"
                    >
                      <FlaskConical className="size-5" />
                    </span>
                    <div className="flex min-w-0 max-w-4xl flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="font-medium text-pretty">Você está no canal beta</p>
                        <Badge className="border-warning/30 bg-warning/10 font-mono text-warning tabular-nums">
                          v{releasesQuery.data.currentVersion}
                        </Badge>
                      </div>
                      <p className="text-muted-foreground text-pretty text-sm">
                        Esta instalação roda uma versão de testes, que valida novidades antes do
                        lançamento estável. Mantenha um backup do banco de dados antes de atualizar
                        ou voltar para uma versão estável anterior.
                      </p>
                    </div>
                  </CardContent>
                </Card>
              ) : null}

              {releasesQuery.data.updateAvailable &&
              releasesQuery.data.latestVersion &&
              releasesQuery.data.latestReleaseUrl ? (
                <Card className="border-brand/30 bg-brand/5">
                  <CardContent>
                    <div className="flex w-full flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 max-w-2xl space-y-0.5">
                        <p className="font-medium text-pretty">
                          Versão {releasesQuery.data.latestVersion} disponível
                        </p>
                        <p className="text-muted-foreground text-pretty text-sm">
                          Esta instalação está na versão {releasesQuery.data.currentVersion}.
                        </p>
                      </div>
                      <Button asChild className="w-full shrink-0 sm:w-auto" variant="outline">
                        <a
                          href={releasesQuery.data.latestReleaseUrl}
                          rel="noopener noreferrer"
                          target="_blank"
                        >
                          Ver notas completas
                          <ExternalLink
                            aria-hidden="true"
                            className="size-4"
                            data-icon="inline-end"
                          />
                        </a>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ) : null}

              {releasesQuery.data.releases.map((release) => (
                <article id={`v-${release.version.replaceAll(".", "-")}`} key={release.version}>
                  <Card>
                    <div className="grid w-full max-w-4xl gap-6 text-left">
                      <CardHeader className="gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <CardTitle className="text-xl">
                            {/* The global card-title font rule outranks utilities on the title itself. */}
                            <span className="font-mono">v{release.version}</span>
                          </CardTitle>
                          {release.isCurrent ? <Badge>Atual</Badge> : null}
                          {release.isPrerelease ? <Badge variant="secondary">Beta</Badge> : null}
                          <time className="text-muted-foreground text-xs" dateTime={release.date}>
                            {formatReleaseDate(release.date)}
                          </time>
                        </div>
                        <p className="text-muted-foreground text-pretty text-sm leading-relaxed">
                          {release.summary}
                        </p>
                      </CardHeader>
                      <CardContent>
                        <div className="grid gap-5 border-border border-t pt-5">
                          {release.upgradeNotes?.length ? (
                            <section
                              className="grid gap-2"
                              aria-label={`Notas de atualização da versão ${release.version}`}
                            >
                              <h2 className="font-medium text-sm">Notas de atualização</h2>
                              <ul className="grid gap-2 pl-5 text-muted-foreground text-pretty text-sm leading-relaxed">
                                {release.upgradeNotes.map((note) => (
                                  <li className="list-disc" key={note}>
                                    {note}
                                  </li>
                                ))}
                              </ul>
                            </section>
                          ) : null}
                          <details>
                            <summary className="cursor-pointer py-3 font-medium text-sm md:py-2.5">
                              Ver todas as mudanças desta versão
                            </summary>
                            <div className="mt-3 grid gap-5">
                              {release.sections.map((section) => (
                                <section className="grid gap-2" key={section.type}>
                                  <h2 className="font-medium text-sm">
                                    {releaseSectionLabels[section.type]}
                                  </h2>
                                  <ul className="grid gap-2 pl-5 text-muted-foreground text-pretty text-sm leading-relaxed">
                                    {section.items.map((item) => (
                                      <li className="list-disc" key={item}>
                                        {item}
                                      </li>
                                    ))}
                                  </ul>
                                </section>
                              ))}
                            </div>
                          </details>
                        </div>
                      </CardContent>
                    </div>
                  </Card>
                </article>
              ))}
            </div>
          ) : null}
        </section>
      </AppShell>
    </ProtectedRoute>
  );
}

function ChangelogSkeleton() {
  return (
    <div className="grid gap-5">
      {[0, 1].map((item) => (
        <Card key={item}>
          <div className="w-full max-w-4xl px-6 text-left">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="mt-4 h-4 w-full" />
            <Skeleton className="mt-2 h-4 w-4/5" />
          </div>
        </Card>
      ))}
    </div>
  );
}
