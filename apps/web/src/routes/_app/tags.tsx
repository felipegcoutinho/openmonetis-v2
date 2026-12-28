import { isSupportedPeriod } from "@openmonetis/domain/date-range";
import { getCurrentPeriodInBrazil, isCalendarPeriod } from "@openmonetis/shared/date-time";
import { createFileRoute } from "@tanstack/react-router";
import { TagsPage } from "@/features/tags/components/tags-page";
export const Route = createFileRoute("/_app/tags")({
  head: () => ({ meta: [{ title: "Etiquetas · OpenMonetis" }] }),
  validateSearch: (search: Record<string, unknown>) => ({
    period:
      isCalendarPeriod(search.period) && isSupportedPeriod(search.period)
        ? search.period
        : undefined,
  }),
  component: TagsRoute,
});

function TagsRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <TagsPage
      period={search.period ?? getCurrentPeriodInBrazil()}
      onPeriodChange={(period) => void navigate({ replace: true, search: { period } })}
    />
  );
}
