import type { CreateNoteInput } from "@openmonetis/validators/notes";
import type { TransactionInput } from "@openmonetis/validators/transactions";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  LoaderCircle,
  NotebookPen,
  Plus,
} from "lucide-react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { NoteDialog } from "@/features/notes/components/note-dialog";
import { useCreateNoteMutation } from "@/features/notes/notes.mutations";
import { useUpdateUserPreferencesMutation } from "@/features/preferences/preferences.mutations";
import { userPreferencesQueryOptions } from "@/features/preferences/preferences.queries";
import { TransactionDialog } from "@/features/transactions/components/transaction-dialog";
import { useTransactionFormOptions } from "@/features/transactions/useTransactionFormOptions";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

/*
 * The folded bar is the toggle's own disc at its right end (a 2.5rem button, 0.25rem padding and a
 * hairline border); the open bar unrolls from it, leftwards.
 */
const quickActionsFoldedClip = "inset(0 0 0 calc(100% - 3.125rem) round 9999px)";
const quickActionsOpenClip = "inset(0 0 0 0 round 9999px)";

/** Tinted disc behind each action's icon: the colour names the action before the label is read. */
const quickActionChipClassName =
  "quick-action-chip grid size-8 shrink-0 place-items-center rounded-full transition-colors duration-150 motion-reduce:transition-none md:size-6";

type TransactionAction = Extract<TransactionInput["type"], "expense" | "income" | "transfer">;

const transactionActions: Array<{
  hoverClassName: string;
  icon: typeof ArrowDownLeft;
  iconClassName: string;
  iconMotionClassName: string;
  label: string;
  shortLabel: string;
  type: TransactionAction;
}> = [
  {
    type: "income",
    label: "Nova receita",
    shortLabel: "Receita",
    icon: ArrowDownLeft,
    iconClassName: "[--chip-tone:var(--success)] text-success",
    hoverClassName: "hover:bg-success/8",
    iconMotionClassName:
      "group-hover/quick-action:-translate-x-0.5 group-hover/quick-action:translate-y-0.5 group-focus-visible/quick-action:-translate-x-0.5 group-focus-visible/quick-action:translate-y-0.5",
  },
  {
    type: "expense",
    label: "Nova despesa",
    shortLabel: "Despesa",
    icon: ArrowUpRight,
    iconClassName: "[--chip-tone:var(--destructive)] text-destructive",
    hoverClassName: "hover:bg-destructive/8",
    iconMotionClassName:
      "group-hover/quick-action:translate-x-0.5 group-hover/quick-action:-translate-y-0.5 group-focus-visible/quick-action:translate-x-0.5 group-focus-visible/quick-action:-translate-y-0.5",
  },
  {
    type: "transfer",
    label: "Nova transferência",
    shortLabel: "Transferir",
    icon: ArrowLeftRight,
    iconClassName: "[--chip-tone:var(--info)] text-info",
    hoverClassName: "hover:bg-info/8",
    iconMotionClassName:
      "group-hover/quick-action:scale-x-110 group-focus-visible/quick-action:scale-x-110",
  },
];

/**
 * The dashboard's create actions. With `collapsible` (the desktop hero) they fold into a single
 * discreet button; whether they are open is saved with the user's preferences.
 */
export function DashboardQuickActions({
  collapsible = false,
  period,
}: {
  collapsible?: boolean;
  period: string;
}) {
  const [transactionAction, setTransactionAction] = useState<TransactionAction | null>(null);
  const [preparingAction, setPreparingAction] = useState<TransactionAction | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const formOptions = useTransactionFormOptions();
  const createNote = useCreateNoteMutation();
  const preferencesQuery = useQuery(userPreferencesQueryOptions(collapsible));
  const updatePreferences = useUpdateUserPreferencesMutation();
  // The choice shows at once; it falls back to the saved value once saved, or if saving fails.
  const [pendingExpanded, setPendingExpanded] = useState<boolean | null>(null);
  // Only a change the person makes animates: the saved layout appears in place on page load.
  const [hasToggled, setHasToggled] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const expanded =
    !collapsible ||
    (pendingExpanded ?? preferencesQuery.data?.dashboardQuickActionsExpanded ?? true);

  async function toggleExpanded(next: boolean) {
    // Folding rolls the bar back into the button before the actions leave, quicker than it opened.
    // The final clip holds until the folded layout is committed, so the full bar never flashes back
    // for a frame between the end of the animation and the re-render.
    const section = sectionRef.current;
    const fold =
      !next && section && !matchMedia("(prefers-reduced-motion: reduce)").matches
        ? section.animate(
            [{ clipPath: quickActionsOpenClip }, { clipPath: quickActionsFoldedClip }],
            {
              duration: 160,
              easing: "cubic-bezier(0.23, 1, 0.32, 1)",
              fill: "forwards",
            },
          )
        : null;
    await fold?.finished.catch(() => undefined);
    flushSync(() => {
      setHasToggled(true);
      setPendingExpanded(next);
    });
    fold?.cancel();
    updatePreferences.mutate(
      { dashboardQuickActionsExpanded: next },
      {
        onError: () => toast.error("Não foi possível salvar a preferência."),
        onSettled: () => setPendingExpanded((current) => (current === next ? null : current)),
      },
    );
  }

  async function openTransaction(type: TransactionAction) {
    setPreparingAction(type);
    if (await formOptions.ensureLoaded()) setTransactionAction(type);
    setPreparingAction(null);
  }

  const dialogs = (
    <>
      {transactionAction ? (
        <TransactionDialog
          accounts={formOptions.accounts}
          cards={formOptions.cards}
          categories={formOptions.categories}
          defaultPeriod={period}
          defaultType={transactionAction}
          key={`${transactionAction}-${period}`}
          onOpenChange={(open) => {
            if (!open) setTransactionAction(null);
          }}
          open
          people={formOptions.people}
          transaction={null}
        />
      ) : null}

      <NoteDialog
        key={noteOpen ? "new-note-open" : "new-note-closed"}
        note={null}
        onOpenChange={setNoteOpen}
        onSubmit={async (input, files) => {
          const created = await createNote.mutateAsync({ input: input as CreateNoteInput, files });
          setNoteOpen(false);
          return created;
        }}
        open={noteOpen}
        pending={createNote.isPending}
      />
    </>
  );

  return (
    <section
      aria-label="Ações rápidas"
      className={cn(
        "grid grid-cols-4 gap-1 md:gap-0.5 md:rounded-full md:border md:material md:p-1",
        collapsible &&
          (expanded
            ? "md:grid-cols-[repeat(4,minmax(0,1fr))_auto]"
            : "md:ml-auto md:w-fit md:grid-cols-1"),
        collapsible && expanded && hasToggled && "quick-actions-reveal",
      )}
      data-dashboard-quick-actions
      ref={sectionRef}
    >
      {expanded ? (
        <>
          {transactionActions.map((action) => (
            <Button
              aria-label={action.label}
              className={cn(
                "group/quick-action h-auto min-h-16 flex-col justify-center gap-2 rounded-lg bg-card px-1 py-3 text-foreground text-xs border-border md:h-10 md:min-h-0 md:flex-row md:gap-2.5 md:rounded-full md:border-transparent md:bg-transparent md:pr-4 md:pl-2 md:py-0 md:text-sm hover:text-foreground sm:justify-center",
                action.hoverClassName,
              )}
              aria-busy={preparingAction === action.type}
              disabled={preparingAction !== null}
              key={action.type}
              onClick={() => void openTransaction(action.type)}
              size="sm"
              type="button"
              variant="ghost"
            >
              <span
                aria-hidden="true"
                className={cn(quickActionChipClassName, action.iconClassName)}
              >
                {preparingAction === action.type ? (
                  <LoaderCircle className="size-4 animate-spin md:size-3.5" />
                ) : (
                  <action.icon
                    className={cn(
                      "size-4 transition-transform duration-200 ease-out motion-reduce:transition-none md:size-3.5",
                      action.iconMotionClassName,
                    )}
                  />
                )}
              </span>
              {action.shortLabel}
            </Button>
          ))}

          <Button
            aria-label="Nova anotação"
            className="group/quick-action h-auto min-h-16 flex-col justify-center gap-2 rounded-lg bg-card px-1 py-3 text-foreground text-xs border-border md:h-10 md:min-h-0 md:flex-row md:gap-2.5 md:rounded-full md:border-transparent md:bg-transparent md:pr-4 md:pl-2 md:py-0 md:text-sm hover:bg-warning/8 hover:text-foreground sm:justify-center"
            onClick={() => setNoteOpen(true)}
            size="sm"
            type="button"
            variant="ghost"
          >
            <span
              aria-hidden="true"
              className={cn(quickActionChipClassName, "[--chip-tone:var(--warning)] text-warning")}
            >
              <NotebookPen className="size-4 transition-transform duration-200 ease-out group-hover/quick-action:-translate-y-0.5 group-hover/quick-action:-rotate-6 group-focus-visible/quick-action:-translate-y-0.5 group-focus-visible/quick-action:-rotate-6 motion-reduce:transition-none md:size-3.5" />
            </span>
            Anotação
          </Button>
        </>
      ) : null}

      {/* One button for both states, fixed at the bar's end: its plus turns into a cross. */}
      {collapsible ? (
        <Tooltip>
          <TooltipTrigger
            aria-expanded={expanded}
            aria-label={expanded ? "Recolher ações rápidas" : "Mostrar ações rápidas"}
            render={
              <Button
                className="size-10 rounded-full text-muted-foreground hover:bg-foreground/6 hover:text-foreground aria-expanded:bg-transparent aria-expanded:text-muted-foreground aria-expanded:hover:bg-foreground/6 aria-expanded:hover:text-foreground"
                onClick={() => void toggleExpanded(!expanded)}
                size="icon"
                type="button"
                variant="ghost"
              />
            }
          >
            <Plus
              aria-hidden="true"
              className={cn(
                "size-4.5 transition-transform duration-200 ease-out motion-reduce:transition-none",
                expanded && "rotate-45",
              )}
            />
          </TooltipTrigger>
          <TooltipContent>{expanded ? "Recolher" : "Ações rápidas"}</TooltipContent>
        </Tooltip>
      ) : null}

      {dialogs}
    </section>
  );
}
