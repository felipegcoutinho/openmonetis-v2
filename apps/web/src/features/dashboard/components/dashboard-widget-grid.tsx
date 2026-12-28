import type { DashboardWidgetId } from "@openmonetis/domain/dashboard";
import { useElementScrollRestoration } from "@tanstack/react-router";
import { LayoutGrid } from "lucide-react";
import { useCallback, useDeferredValue, useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import {
  computeDashboardSectionLayout,
  type DashboardSlotLayout,
  hideDashboardWidget,
  moveDashboardWidget,
  showDashboardWidget,
} from "../dashboard.presentation";
import { useDashboardWidgetEditor } from "../useDashboardWidgetEditor";
import { DashboardAddWidgetDialog } from "./dashboard-add-widget-dialog";
import { DashboardWidgetCollapseContext } from "./dashboard-widget-empty-state";
import { DashboardWidgetControlsContext } from "./dashboard-widget-menu";
import {
  type DashboardWidgetDefinition,
  dashboardWidgetById,
  dashboardWidgetRegistry,
  dashboardWidgetSections,
} from "./dashboard-widget-registry";

const mdSpanClassNames: Record<DashboardSlotLayout["mdSpan"], string> = {
  1: "md:col-span-1",
  2: "md:col-span-2",
};

const xlSpanClassNames: Record<DashboardSlotLayout["xlSpan"], string> = {
  2: "xl:col-span-2",
  3: "xl:col-span-3",
  4: "xl:col-span-4",
  6: "xl:col-span-6",
};

/** Regular widgets that fit side by side on wide screens. */
const widgetsPerRow = 3;

/**
 * Six-column base on wide screens (and two on medium ones) lets regular widgets share 3-up (2/6)
 * or 2-up (3/6) rows and wide widgets take 2/3 (4/6) without leaving empty gaps in the last row.
 * Swap the widget row for a short notice when every widget collapsed for lack of data.
 */
const widgetRowClassName =
  "grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-6 [section[data-dashboard-section]:not(:has([data-dashboard-widget-slot]:not(:has([data-dashboard-widget-collapse]))))_&]:hidden";
const collapsedNoticeClassName =
  "hidden rounded-card border border-dashed px-4 py-3 text-muted-foreground text-sm [section[data-dashboard-section]:not(:has([data-dashboard-widget-slot]:not(:has([data-dashboard-widget-collapse]))))_&]:block";

export function DashboardWidgetGrid({
  excludedWidgetIds = [],
  period,
  placeBillsAfterInvoices = false,
  sectionHeadingLevel = "h2",
}: {
  excludedWidgetIds?: readonly DashboardWidgetId[];
  period: string;
  placeBillsAfterInvoices?: boolean;
  /** Use "h3" when the grid is rendered under another section heading. */
  sectionHeadingLevel?: "h2" | "h3";
}) {
  const SectionHeading = sectionHeadingLevel;
  // Only the first row is near the top of the screen. The rest renders right after it, in an
  // interruptible pass, so opening the page never waits for every widget and chart. Going back to a
  // scrolled dashboard renders all at once: the saved position needs the final heights.
  const savedScroll = useElementScrollRestoration({ getElement: () => window });
  const showLowerWidgets = useDeferredValue(true, Boolean(savedScroll?.scrollY));
  const { canEdit, preferences, preferencesQuery, update } = useDashboardWidgetEditor();
  const [collapsedWidgetIds, setCollapsedWidgetIds] = useState<ReadonlySet<DashboardWidgetId>>(
    () => new Set(),
  );
  const handleWidgetCollapseChange = useCallback(
    (widgetId: DashboardWidgetId, collapsed: boolean) => {
      setCollapsedWidgetIds((current) => {
        if (current.has(widgetId) === collapsed) return current;
        const next = new Set(current);
        if (collapsed) next.add(widgetId);
        else next.delete(widgetId);
        return next;
      });
    },
    [],
  );
  const excludedWidgets = new Set<DashboardWidgetId>([...excludedWidgetIds, "attention"]);
  const visibleWidgets = preferences.order.flatMap((widgetId) => {
    const widget = dashboardWidgetById.get(widgetId);
    return widget && !preferences.hidden.includes(widgetId) && !excludedWidgets.has(widgetId)
      ? [widget]
      : [];
  });
  if (placeBillsAfterInvoices) {
    const invoicesIndex = visibleWidgets.findIndex((widget) => widget.id === "invoices");
    const billsIndex = visibleWidgets.findIndex((widget) => widget.id === "bills");
    if (invoicesIndex >= 0 && billsIndex >= 0) {
      const [bills] = visibleWidgets.splice(billsIndex, 1);
      const nextInvoicesIndex = visibleWidgets.findIndex((widget) => widget.id === "invoices");
      visibleWidgets.splice(nextInvoicesIndex + 1, 0, bills);
    }
  }

  function addWidget(widget: DashboardWidgetDefinition) {
    const sectionWidgetIds = dashboardWidgetRegistry
      .filter((candidate) => candidate.section === widget.section)
      .map((candidate) => candidate.id);
    update((current) => showDashboardWidget(current, widget.id, sectionWidgetIds));
    toast.success(`${widget.title} adicionado ao dashboard`);
  }

  function removeWidget(widget: DashboardWidgetDefinition) {
    update((current) => hideDashboardWidget(current, widget.id));
    toast.success(`${widget.title} removido do dashboard`, {
      action: {
        label: "Desfazer",
        onClick: () => addWidget(widget),
      },
    });
  }

  return (
    <div className="grid grid-cols-1 gap-6">
      {preferencesQuery.isError ? (
        <div className="flex flex-col gap-3 rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-muted-foreground text-sm">
            Não foi possível carregar suas preferências. Exibindo a organização padrão.
          </p>
          <Button
            className="shrink-0"
            onClick={() => void preferencesQuery.refetch()}
            size="sm"
            variant="outline"
          >
            Tentar novamente
          </Button>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-(--section-gap)">
        {dashboardWidgetSections.map((section, sectionIndex) => {
          const sectionWidgets = visibleWidgets.filter((widget) => widget.section === section.id);
          const activeSectionWidgets = sectionWidgets.filter(
            (widget) => !collapsedWidgetIds.has(widget.id),
          );
          const sectionLayout = computeDashboardSectionLayout(activeSectionWidgets);
          const availableWidgets = dashboardWidgetRegistry.filter(
            (widget) =>
              widget.section === section.id &&
              preferences.hidden.includes(widget.id) &&
              (widget.id === "attention" || !excludedWidgets.has(widget.id)),
          );
          const titleId = `dashboard-section-${section.id}`;

          return (
            <section
              aria-labelledby={titleId}
              className="grid grid-cols-1 gap-4"
              data-dashboard-section
              key={section.id}
            >
              <div className="flex items-center gap-2">
                <SectionHeading className="eyebrow text-muted-foreground" id={titleId}>
                  {section.title}
                </SectionHeading>
                <DashboardAddWidgetDialog
                  availableWidgets={availableWidgets}
                  disabled={!canEdit}
                  onAdd={addWidget}
                  sectionTitle={section.title}
                />
              </div>

              {sectionWidgets.length > 0 ? (
                <>
                  <div className={widgetRowClassName}>
                    {sectionWidgets.map((widget, widgetIndex) => {
                      const activeIndex = activeSectionWidgets.findIndex(
                        (candidate) => candidate.id === widget.id,
                      );
                      const previous =
                        activeIndex > 0 ? activeSectionWidgets[activeIndex - 1] : undefined;
                      const next =
                        activeIndex >= 0 && activeIndex < activeSectionWidgets.length - 1
                          ? activeSectionWidgets[activeIndex + 1]
                          : undefined;
                      const slotLayout = sectionLayout.get(widget.id);
                      const isFirstRow = sectionIndex === 0 && widgetIndex < widgetsPerRow;

                      return (
                        <div
                          className={cn(
                            "min-w-0",
                            mdSpanClassNames[slotLayout?.mdSpan ?? (widget.wide ? 2 : 1)],
                            xlSpanClassNames[slotLayout?.xlSpan ?? (widget.wide ? 4 : 2)],
                            "has-[[data-dashboard-widget-collapse]]:hidden",
                          )}
                          data-dashboard-widget-slot
                          key={widget.id}
                        >
                          <DashboardWidgetCollapseContext
                            value={{
                              onCollapseChange: handleWidgetCollapseChange,
                              widgetId: widget.id,
                            }}
                          >
                            <DashboardWidgetControlsContext
                              value={
                                canEdit
                                  ? {
                                      onMoveBack: previous
                                        ? () =>
                                            update((current) =>
                                              moveDashboardWidget(current, widget.id, previous.id),
                                            )
                                        : undefined,
                                      onMoveForward: next
                                        ? () =>
                                            update((current) =>
                                              moveDashboardWidget(current, widget.id, next.id),
                                            )
                                        : undefined,
                                      onRemove: () => removeWidget(widget),
                                      title: widget.title,
                                    }
                                  : null
                              }
                            >
                              {isFirstRow || showLowerWidgets ? (
                                widget.render(period)
                              ) : (
                                <Skeleton className="h-80 rounded-card" />
                              )}
                            </DashboardWidgetControlsContext>
                          </DashboardWidgetCollapseContext>
                        </div>
                      );
                    })}
                  </div>
                  <p className={collapsedNoticeClassName}>
                    Nenhum dado neste mês para os widgets deste grupo.
                  </p>
                </>
              ) : (
                <div className="flex items-center gap-3 rounded-card border border-dashed px-4 py-3 text-muted-foreground text-sm">
                  <LayoutGrid aria-hidden="true" className="size-4 shrink-0" />
                  Nenhum widget neste grupo. Use Adicionar para escolher o que acompanhar.
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
