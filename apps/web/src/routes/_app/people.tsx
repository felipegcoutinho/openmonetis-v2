import { createFileRoute } from "@tanstack/react-router";
import { PeoplePage } from "@/features/people/components/people-page";
export const Route = createFileRoute("/_app/people")({
  head: () => ({ meta: [{ title: "Pessoas · OpenMonetis" }] }),
  component: PeoplePage,
});
