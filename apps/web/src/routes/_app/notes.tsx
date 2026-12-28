import { createFileRoute } from "@tanstack/react-router";
import { NotesPage } from "@/features/notes/components/notes-page";

export const Route = createFileRoute("/_app/notes")({
  head: () => ({ meta: [{ title: "Anotações · OpenMonetis" }] }),
  component: NotesPage,
});
