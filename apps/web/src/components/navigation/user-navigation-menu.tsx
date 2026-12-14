import { defaultAdminPersonAvatarUrl } from "@openmonetis/domain/people";

import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Check, Copy, ExternalLink, Heart, LogOut, Settings, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { ReleaseMenuItems } from "@/features/releases/components/release-menu-items";
import { releasesQueryOptions } from "@/features/releases/releases.queries";

import type { authClient } from "@/lib/auth-client";

import { getInitials } from "./navigation-initials";

const COPIED_FEEDBACK_DURATION_MS = 5000;
const sponsorUrl = "https://github.com/sponsors/felipegcoutinho";

export function UserNavigationMenu({
  onHero = false,
  user,
  handleSignOut,
  handleCopyUserId,
}: {
  onHero?: boolean;
  user: NonNullable<ReturnType<typeof authClient.useSession>["data"]>["user"] | undefined;
  handleSignOut: () => Promise<void>;
  handleCopyUserId: () => Promise<boolean>;
}) {
  const navigate = useNavigate();
  const releasesQuery = useQuery(releasesQueryOptions(Boolean(user)));
  const updateAvailable = releasesQuery.data?.updateAvailable ?? false;
  const [userIdCopied, setUserIdCopied] = useState(false);
  const copiedResetTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copiedResetTimeoutRef.current) clearTimeout(copiedResetTimeoutRef.current);
    };
  }, []);

  async function handleCopyClick() {
    const copied = await handleCopyUserId();
    if (!copied) return;

    if (copiedResetTimeoutRef.current) clearTimeout(copiedResetTimeoutRef.current);
    setUserIdCopied(true);
    copiedResetTimeoutRef.current = setTimeout(() => {
      setUserIdCopied(false);
      copiedResetTimeoutRef.current = null;
    }, COPIED_FEEDBACK_DURATION_MS);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={
          updateAvailable
            ? "Abrir menu do usuário (nova versão disponível)"
            : "Abrir menu do usuário"
        }
        className="relative ml-2 inline-flex size-11 items-center justify-center appearance-none rounded-full border-0 bg-transparent p-0 shadow-none outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:ml-0 md:size-auto"
      >
        <Avatar
          className="overflow-hidden ring-1 ring-black/10 max-md:data-[size=lg]:size-9 dark:ring-white/10"
          size="lg"
        >
          <AvatarImage
            alt={user?.name ?? "Usuário"}
            className="scale-[1.06]"
            src={user?.image?.trim() || defaultAdminPersonAvatarUrl}
          />
          <AvatarFallback className="bg-primary/10 font-semibold text-foreground">
            {getInitials(user?.name)}
          </AvatarFallback>
        </Avatar>
        {updateAvailable ? (
          <span
            aria-hidden="true"
            className={
              onHero
                ? "absolute right-1 bottom-1 size-3 rounded-full bg-success ring-2 ring-brand dark:ring-background md:right-0 md:bottom-0"
                : "absolute right-1 bottom-1 size-3 rounded-full bg-success ring-2 ring-background md:right-0 md:bottom-0"
            }
          />
        ) : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="grid gap-1 px-2 py-2">
            <span className="flex min-w-0 items-center gap-1">
              <span className="truncate font-medium text-foreground text-sm">
                {user?.name ?? "Usuário"}
              </span>
              <Tooltip>
                <TooltipTrigger
                  aria-label="Copiar ID do usuário"
                  render={
                    <Button
                      className="shrink-0 text-muted-foreground hover:bg-accent hover:text-foreground"
                      disabled={!user?.id}
                      onClick={() => void handleCopyClick()}
                      size="icon-xs"
                      type="button"
                      variant="ghost"
                    />
                  }
                >
                  {userIdCopied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                </TooltipTrigger>
                <TooltipContent>
                  {userIdCopied ? "ID copiado" : "Copiar ID do usuário"}
                </TooltipContent>
              </Tooltip>
            </span>
            <span className="truncate text-muted-foreground text-xs">{user?.email}</span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={() => void navigate({ to: "/settings" })}>
            <UserRound className="size-4" aria-hidden="true" />
            Meu perfil
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => void navigate({ to: "/settings", search: { tab: "preferences" } })}
          >
            <Settings className="size-4" aria-hidden="true" />
            Ajustes
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <ReleaseMenuItems enabled={Boolean(user)} />
        <DropdownMenuItem onClick={() => window.open(sponsorUrl, "_blank", "noopener,noreferrer")}>
          <Heart aria-hidden="true" />
          <span className="flex-1">Apoiar o projeto</span>
          <ExternalLink aria-hidden="true" className="size-3.5" />
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={handleSignOut} variant="destructive">
          <LogOut className="size-4" aria-hidden="true" />
          Sair
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
