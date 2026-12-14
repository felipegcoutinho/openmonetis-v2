import { SettingsPanel } from "@/components/settings-panel";
import { AiProvidersSettings } from "@/features/ai-providers/components/ai-providers-settings";
import { DeviceTokenSettings } from "@/features/device-tokens/components/device-token-settings";
import { MobilePairingSettings } from "@/features/mobile-pairing/components/mobile-pairing-settings";

export function IntegrationsSettings() {
  return (
    <SettingsPanel>
      <MobilePairingSettings />
      <DeviceTokenSettings />
      <AiProvidersSettings />
    </SettingsPanel>
  );
}
