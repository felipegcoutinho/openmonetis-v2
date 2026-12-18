import { SettingsPanel } from "@/components/settings-panel";
import { AiProvidersSettings } from "@/features/ai-providers/components/ai-providers-settings";
import { ApiTokenSettings } from "@/features/api-tokens/components/api-token-settings";
import { AndroidAppSettings } from "./android-app-settings";

export function IntegrationsSettings() {
  return (
    <SettingsPanel>
      <AndroidAppSettings />
      <ApiTokenSettings />
      <AiProvidersSettings />
    </SettingsPanel>
  );
}
