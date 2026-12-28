import { createFileRoute } from "@tanstack/react-router";
import { ChangelogPage } from "@/features/releases/components/changelog-page";

export const Route = createFileRoute("/_app/changelog")({
  head: () => ({ meta: [{ title: "Novidades · OpenMonetis" }] }),
  component: ChangelogPage,
});
