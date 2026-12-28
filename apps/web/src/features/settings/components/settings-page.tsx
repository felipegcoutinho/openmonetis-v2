import { useNavigate, useSearch } from "@tanstack/react-router";
import { Settings } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/protected-route";
import { AppShell } from "@/components/navigation/app-shell";
import { PageHeader } from "@/components/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DueDateRulesPage } from "@/features/due-date-rules/components/due-date-rules-page";
import { PreferencesForm } from "@/features/preferences/components/preferences-form";
import { useIsMobile } from "@/hooks/useIsMobile";
import { cn } from "@/lib/utils";
import { type SettingsTab, settingsTabs } from "../settings.presentation";
import { AccountDataSettings } from "./account-data-settings";
import { IntegrationsSettings } from "./integrations-settings";
import { ProfileSettings } from "./profile-settings";
import { SecuritySettings } from "./security-settings";
import { SettingsIndex } from "./settings-index";
import { settingsSections } from "./settings-sections";

/** Keeps the active tab visible when the strip scrolls sideways on narrow screens. */
function revealInTabScroller(trigger: HTMLElement | null) {
  const scroller = trigger?.closest<HTMLElement>("[data-tab-scroller]");
  if (!trigger || !scroller || scroller.scrollWidth <= scroller.clientWidth) return;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  scroller.scrollTo({
    left: trigger.offsetLeft - (scroller.clientWidth - trigger.offsetWidth) / 2,
    behavior: reduceMotion ? "auto" : "smooth",
  });
}

export function SettingsPage() {
  const search = useSearch({ from: "/_app/settings" });
  const navigate = useNavigate({ from: "/settings" });
  const isMobile = useIsMobile();
  const requestedTab = settingsTabs.includes(search.tab as SettingsTab)
    ? (search.tab as SettingsTab)
    : null;
  const activeTab = requestedTab ?? "profile";
  // Phones open on the section list and give each section its own page; desktops keep the tabs.
  // Before the viewport is known, both render and CSS picks one, so the first paint never flips.
  const showIndex = !requestedTab && isMobile !== false;
  const showTabs = Boolean(requestedTab) || isMobile !== true;
  const mobileSection =
    isMobile === true && requestedTab
      ? settingsSections.find((section) => section.value === requestedTab)
      : undefined;
  const HeaderIcon = mobileSection?.icon ?? Settings;

  function changeTab(value: string) {
    const tab = value as SettingsTab;
    void navigate({
      replace: true,
      search: { tab: tab === "profile" ? undefined : tab },
    });
  }

  return (
    <ProtectedRoute>
      <AppShell>
        <section className="app-page project-container">
          <PageHeader
            breadcrumbs={[
              { label: "Visão geral", href: "/dashboard" },
              mobileSection ? { label: "Ajustes", href: "/settings" } : { label: "Ajustes" },
              ...(mobileSection ? [{ label: mobileSection.label }] : []),
            ]}
            description={
              mobileSection?.description ??
              "Gerencie sua experiência, integrações e os dados vinculados à sua conta."
            }
            eyebrow="Conta"
            icon={<HeaderIcon aria-hidden="true" className="size-5" />}
            title={mobileSection?.label ?? "Ajustes"}
          />

          {showIndex ? (
            <div className={cn(showTabs && "md:hidden")}>
              <SettingsIndex />
            </div>
          ) : null}

          {showTabs ? (
            <Tabs
              className={cn("min-w-0 gap-0", showIndex && "max-md:hidden")}
              onValueChange={changeTab}
              value={activeTab}
            >
              <div
                className={cn(
                  "scroll-fade-x snap-x overflow-x-auto scroll-px-4 scrollbar-none [&::-webkit-scrollbar]:hidden",
                  requestedTab && "max-md:hidden",
                )}
                data-tab-scroller
              >
                <TabsList className="min-w-max" variant="line">
                  {settingsSections.map(({ value, label, icon: Icon }) => (
                    <TabsTrigger
                      className="snap-start"
                      key={value}
                      ref={value === activeTab ? revealInTabScroller : undefined}
                      value={value}
                    >
                      <Icon aria-hidden="true" />
                      {label}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </div>

              <TabsContent className="pt-5 max-md:pt-0" value="profile">
                <ProfileSettings />
              </TabsContent>
              <TabsContent className="pt-5 max-md:pt-0" value="preferences">
                <PreferencesForm />
              </TabsContent>
              <TabsContent className="pt-5 max-md:pt-0" value="due-date-rules">
                <DueDateRulesPage />
              </TabsContent>
              <TabsContent className="pt-5 max-md:pt-0" value="security">
                <SecuritySettings />
              </TabsContent>
              <TabsContent className="pt-5 max-md:pt-0" value="integrations">
                <IntegrationsSettings />
              </TabsContent>
              <TabsContent className="pt-5 max-md:pt-0" value="account-data">
                <AccountDataSettings />
              </TabsContent>
            </Tabs>
          ) : null}
        </section>
      </AppShell>
    </ProtectedRoute>
  );
}
