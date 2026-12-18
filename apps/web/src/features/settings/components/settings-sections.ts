import {
  CalendarClock,
  Database,
  type LucideIcon,
  Plug,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
} from "lucide-react";
import type { SettingsTab } from "../settings.presentation";

export type SettingsSectionItem = {
  value: SettingsTab;
  label: string;
  description: string;
  icon: LucideIcon;
};

export const settingsSections = [
  {
    value: "profile",
    label: "Perfil",
    description: "Nome, e-mail e formas de entrar",
    icon: UserRound,
  },
  {
    value: "preferences",
    label: "Preferências",
    description: "Tema, privacidade e padrões",
    icon: SlidersHorizontal,
  },
  {
    value: "due-date-rules",
    label: "Regras de vencimento",
    description: "Dias úteis, feriados e exceções",
    icon: CalendarClock,
  },
  {
    value: "security",
    label: "Segurança",
    description: "Senha e chaves de acesso",
    icon: ShieldCheck,
  },
  {
    value: "integrations",
    label: "Integrações",
    description: "Aplicativos, acesso por API e assistentes de IA",
    icon: Plug,
  },
  {
    value: "account-data",
    label: "Dados da conta",
    description: "Apagar dados ou excluir o acesso",
    icon: Database,
  },
] as const satisfies ReadonlyArray<SettingsSectionItem>;
