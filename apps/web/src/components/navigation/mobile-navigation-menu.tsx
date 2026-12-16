import { Calculator, Eye, EyeOff, Menu, Settings } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import { IconSwap } from "@/components/icon-swap";
import { InstallAppEntry } from "@/components/pwa/install-app-entry";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { dashboardNavItem, navSections } from "./nav-items";
import { NavLink } from "./nav-link";
import {
  headerIconButtonClassName,
  navigationMenuItemActiveClassName,
  navigationMenuItemInteractiveClassName,
} from "./navbar-options";
import { NavigationSectionItems } from "./navigation-section-items";

export function MobileNavigationMenu({
  setCalculatorOpen,
  isPrivacyModeEnabled,
  togglePrivacyMode,
  location,
  mobileNavigationOpen,
  setMobileNavigationOpen,
}: {
  setCalculatorOpen: Dispatch<SetStateAction<boolean>>;
  isPrivacyModeEnabled: boolean;
  togglePrivacyMode: () => void;
  location: { pathname: string };
  mobileNavigationOpen: boolean;
  setMobileNavigationOpen: Dispatch<SetStateAction<boolean>>;
}) {
  return (
    <Sheet onOpenChange={setMobileNavigationOpen} open={mobileNavigationOpen}>
      <SheetTrigger
        aria-label="Abrir navegação"
        className="hidden md:inline-flex xl:hidden"
        render={
          <Button
            className={headerIconButtonClassName}
            size="icon-sm"
            type="button"
            variant="ghost"
          />
        }
      >
        <Menu aria-hidden="true" className="size-4.5" />
      </SheetTrigger>
      <SheetContent side="right" swipeToDismiss>
        <SheetHeader className="pt-[max(1rem,var(--safe-top))]">
          <SheetTitle>Navegação</SheetTitle>
          <SheetDescription>Acesse as áreas do seu controle financeiro.</SheetDescription>
        </SheetHeader>
        <SheetBody className="pb-[max(1rem,var(--safe-bottom))]">
          <nav aria-label="Navegação principal" className="grid gap-5">
            <section className="grid gap-2 md:hidden">
              <h2 className="eyebrow px-1 text-muted-foreground">Ferramentas</h2>
              <div className="grid grid-cols-3 gap-2">
                <Button
                  className="h-20! w-full! flex-col gap-2 rounded-lg p-2 hover:bg-accent"
                  onClick={() => {
                    setMobileNavigationOpen(false);
                    setCalculatorOpen(true);
                  }}
                  type="button"
                  variant="outline"
                >
                  <Calculator aria-hidden="true" className="size-5 text-brand-strong" />
                  <span className="text-xs">Calculadora</span>
                </Button>
                <Button
                  className="h-20! w-full! flex-col gap-2 rounded-lg p-2 hover:bg-accent"
                  onClick={togglePrivacyMode}
                  type="button"
                  variant="outline"
                >
                  <IconSwap
                    active={isPrivacyModeEnabled}
                    className="text-brand-strong"
                    off={<Eye className="size-5" />}
                    on={<EyeOff className="size-5" />}
                  />
                  <span className="whitespace-normal text-center text-xs leading-tight">
                    {isPrivacyModeEnabled ? "Mostrar valores" : "Ocultar valores"}
                  </span>
                </Button>
                <ThemeToggle card />
              </div>
              <InstallAppEntry onInstalling={() => setMobileNavigationOpen(false)} />
            </section>
            <NavLink
              className={cn(
                "pressable flex min-h-11 items-center rounded-md px-3 font-medium text-sm",
                navigationMenuItemInteractiveClassName,
                location.pathname === dashboardNavItem.href && navigationMenuItemActiveClassName,
              )}
              href={dashboardNavItem.href}
              onClick={() => setMobileNavigationOpen(false)}
              preservePeriod
            >
              {dashboardNavItem.label}
            </NavLink>
            {navSections.map((section) => (
              <section className="grid gap-1" key={section.label}>
                <h2 className="eyebrow px-3 pb-1 text-muted-foreground">{section.label}</h2>
                <NavigationSectionItems
                  items={section.items}
                  onNavigate={() => setMobileNavigationOpen(false)}
                  pathname={location.pathname}
                />
              </section>
            ))}
            {/*
             * The divider is its own straight line: drawn on the rounded row itself, its ends
             * curved down with the corners.
             */}
            <div className="border-t pt-2 md:hidden">
              <NavLink
                className={cn(
                  "pressable flex min-h-12 items-center gap-3 rounded-md px-3 font-medium text-sm",
                  navigationMenuItemInteractiveClassName,
                  location.pathname === "/settings" && navigationMenuItemActiveClassName,
                )}
                href="/settings"
                onClick={() => setMobileNavigationOpen(false)}
              >
                <Settings aria-hidden="true" className="size-4 shrink-0 text-brand-strong" />
                Ajustes
              </NavLink>
            </div>
          </nav>
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}
