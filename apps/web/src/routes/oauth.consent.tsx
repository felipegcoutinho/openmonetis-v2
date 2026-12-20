import { createFileRoute } from "@tanstack/react-router";
import { McpConsentPage } from "@/features/mcp-connections/components/mcp-consent-page";

export const Route = createFileRoute("/oauth/consent")({
  head: () => ({ meta: [{ title: "Conectar aplicativo · OpenMonetis" }] }),
  component: McpConsentPage,
});
