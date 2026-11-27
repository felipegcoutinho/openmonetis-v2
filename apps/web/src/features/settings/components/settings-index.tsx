import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { type SettingsSectionItem, settingsSections } from "./settings-sections";

const destructiveSection: SettingsSectionItem["value"] = "account-data";

/** Phone entry point: every section on one screen, each opening on its own page. */
export function SettingsIndex() {
  const groups = [
    settingsSections.filter((section) => section.value !== destructiveSection),
    settingsSections.filter((section) => section.value === destructiveSection),
  ];

  return (
    <nav aria-label="Seções de ajustes" className="grid gap-4">
      {groups.map((group) => (
        <Card className="gap-0 overflow-hidden py-0" key={group[0]?.value}>
          <ul className="divide-y divide-border">
            {group.map((section) => (
              <li key={section.value}>
                <SettingsIndexLink section={section} />
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </nav>
  );
}

function SettingsIndexLink({ section }: { section: SettingsSectionItem }) {
  const Icon = section.icon;
  const destructive = section.value === destructiveSection;

  return (
    <Link
      className="pressable flex min-h-16 items-center gap-3 px-4 py-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
      search={{ tab: section.value }}
      to="/settings"
    >
      <span
        className={cn(
          "grid size-9 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand-strong",
          destructive && "bg-destructive/10 text-destructive",
        )}
      >
        <Icon aria-hidden="true" className="size-4" />
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="font-medium text-sm">{section.label}</span>
        <span className="truncate text-muted-foreground text-sm">{section.description}</span>
      </span>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}
