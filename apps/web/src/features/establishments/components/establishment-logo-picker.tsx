import type { EstablishmentLogoSearchResult } from "@openmonetis/validators/establishments";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Image } from "@unpic/react";
import { LoaderCircle } from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import {
  MobilePicker as Popover,
  MobilePickerContent as PopoverContent,
  MobilePickerTrigger as PopoverTrigger,
} from "@/components/forms/mobile-picker";
import { Input } from "@/components/ui/input";
import { CategoryIcon } from "@/features/categories/category-icons";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { toast } from "@/lib/toast";
import {
  useRemoveEstablishmentLogoMutation,
  useSetEstablishmentLogoMutation,
} from "../establishments.mutations";
import {
  establishmentLogoQueryOptions,
  establishmentLogoSearchQueryOptions,
} from "../establishments.queries";

/** Waits for a pause in typing, so each keystroke does not spend a request to the logo provider. */
const searchDebounceMs = 300;
const minimumQueryLength = 2;

const tileClassName =
  "grid min-w-0 content-start justify-items-center gap-1 rounded-md p-2 text-center text-xs transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 aria-pressed:bg-muted aria-pressed:ring-2 aria-pressed:ring-ring";

export function EstablishmentLogoPicker({
  children,
  categoryIcon,
  name,
  selectedDomain,
}: {
  children: ReactNode;
  categoryIcon: string | null;
  name: string;
  selectedDomain: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(name);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchQuery = useDebouncedValue(query.trim(), searchDebounceMs);
  const canSearch = searchQuery.length >= minimumQueryLength;
  const search = useQuery({
    ...establishmentLogoSearchQueryOptions(searchQuery),
    enabled: open && canSearch,
    // Keeps the previous logos on screen while the next search loads, instead of blinking.
    placeholderData: keepPreviousData,
  });
  const currentLogo = useQuery(establishmentLogoQueryOptions(name)).data;
  const setLogo = useSetEstablishmentLogoMutation(name);
  const removeLogo = useRemoveEstablishmentLogoMutation(name);
  const pending = setLogo.isPending || removeLogo.isPending;
  const results = canSearch ? (search.data ?? []) : [];
  const pinnedCurrent: EstablishmentLogoSearchResult | null =
    selectedDomain &&
    currentLogo?.logoUrl &&
    !results.some((result) => result.domain === selectedDomain)
      ? { name: "Logo atual", domain: selectedDomain, logoUrl: currentLogo.logoUrl }
      : null;

  useEffect(() => {
    if (!open) return;

    const frame = requestAnimationFrame(() => {
      searchInputRef.current?.focus({ preventScroll: true });
    });

    return () => cancelAnimationFrame(frame);
  }, [open]);

  const select = async (domain: string | null) => {
    try {
      if (domain) await setLogo.mutateAsync(domain);
      else await removeLogo.mutateAsync();
      setOpen(false);
    } catch {
      toast.error("Não foi possível atualizar o logo.");
    }
  };
  return (
    <Popover
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (nextOpen) setQuery(name);
      }}
      open={open}
    >
      <PopoverTrigger render={children as ReactElement} />
      <PopoverContent
        title="Logo do estabelecimento"
        align="start"
        className="w-[min(28rem,calc(100vw-2rem))] gap-3 p-3"
        initialFocus={false}
      >
        <div>
          <p className="font-medium text-sm">Logo do estabelecimento</p>
          <p className="text-muted-foreground text-xs">
            Vale para todos os lançamentos de <span className="text-foreground">{name}</span>.
          </p>
        </div>
        <div className="relative">
          <Input
            aria-label="Buscar marca ou site"
            className="pe-9"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar marca ou site…"
            ref={searchInputRef}
            value={query}
          />
          {search.isFetching ? (
            <LoaderCircle
              aria-label="Buscando logos"
              className="absolute end-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground"
              role="status"
            />
          ) : null}
        </div>
        {/* Desktop scrolls inside the popover; on phones the sheet itself scrolls. */}
        <div className="grid grid-cols-3 gap-1 p-0.5 sm:grid-cols-4 md:max-h-[min(30rem,65vh)] md:overflow-y-auto">
          <button
            aria-pressed={selectedDomain === null}
            className={tileClassName}
            disabled={pending}
            onClick={() => void select(null)}
            type="button"
          >
            <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
              <CategoryIcon className="size-4" name={categoryIcon} />
            </span>
            <span className="w-full truncate">Sem logo</span>
            <span className="w-full truncate text-2xs text-muted-foreground">Só o ícone</span>
          </button>
          {pinnedCurrent ? (
            <LogoTile
              disabled={pending}
              onSelect={() => void select(pinnedCurrent.domain)}
              result={pinnedCurrent}
              selected
            />
          ) : null}
          {results.map((result) => (
            <LogoTile
              disabled={pending}
              key={result.domain}
              onSelect={() => void select(result.domain)}
              result={result}
              selected={selectedDomain === result.domain}
            />
          ))}
        </div>
        {search.isError && !search.isFetching ? (
          <p className="text-center text-muted-foreground text-sm" role="alert">
            Busca de logos indisponível no momento.
          </p>
        ) : null}
        {canSearch && search.isSuccess && !search.isPlaceholderData && results.length === 0 ? (
          <p className="text-center text-muted-foreground text-sm">
            Nenhuma marca encontrada. Tente digitar o site, como nubank.com.br.
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

function LogoTile({
  disabled,
  onSelect,
  result,
  selected,
}: {
  disabled: boolean;
  onSelect: () => void;
  result: EstablishmentLogoSearchResult;
  selected: boolean;
}) {
  // A website typed in the search comes back named after its own domain.
  const label = result.name === result.domain ? "Este site" : result.name;
  return (
    <button
      aria-label={`${label} (${result.domain})`}
      aria-pressed={selected}
      className={tileClassName}
      disabled={disabled}
      onClick={onSelect}
      title={`${label} · ${result.domain}`}
      type="button"
    >
      {/* Round, like the logo appears everywhere else in the app. */}
      <Image
        alt=""
        className="size-10 rounded-full bg-background object-contain outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
        height={40}
        src={result.logoUrl}
        width={40}
      />
      <span className="w-full truncate">{label}</span>
      <span className="w-full truncate text-2xs text-muted-foreground">{result.domain}</span>
    </button>
  );
}
