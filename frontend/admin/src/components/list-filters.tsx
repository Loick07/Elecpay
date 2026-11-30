"use client";

// Barre de filtres des listes (maquettes A2, A5, A7) : recherche (loupe, 40 px) et pastilles de
// filtre. La recherche n'interroge l'API qu'après une pause de saisie (400 ms : quotas de ngrok) ;
// les pastilles sont des boutons à bascule (`aria-pressed`), un seul choix à la fois.
import { Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { cn } from "@/lib/utils";

export const SEARCH_DELAY_MS = 400;

/**
 * Champ de filtre (liste déroulante, date) des listes, avec le contour de focus de la charte.
 * `focus-within` et non `focus-visible` : au clavier, un champ de date donne le focus à ses
 * segments internes (jour, mois, année), et le champ lui-même n'a alors ni `:focus` ni
 * `:focus-visible` (vu dans Chromium, revue A10.1).
 */
export const filterFieldClasses =
  "text-admin-body text-ink border-line bg-surface-1 min-h-10 rounded-[10px] border px-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus";

export function SearchField({
  label,
  placeholder,
  value,
  onSearch,
}: {
  /** Nom lu par les lecteurs d'écran (« Rechercher un utilisateur »). */
  label: string;
  placeholder: string;
  /** Valeur de l'adresse (`q`). */
  value: string;
  onSearch: (query: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const id = useId();

  // L'adresse change ailleurs (« Précédent », lien) : le champ suit.
  const [shown, setShown] = useState(value);
  if (value !== shown) {
    setShown(value);
    setDraft(value);
  }

  // Une recherche encore en attente est ABANDONNÉE si l'on suit un lien (ou une ligne qui ouvre une
  // page) : sinon, 400 ms plus tard, elle ramenait à la liste pendant l'ouverture de la fiche (vu
  // le 29/11/2026 dans les parcours).
  useEffect(() => {
    const cancelOnNavigation = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest("a[href], [data-navigue]")) {
        clearTimeout(timer.current ?? undefined);
      }
    };
    document.addEventListener("click", cancelOnNavigation, true);
    return () => {
      document.removeEventListener("click", cancelOnNavigation, true);
      clearTimeout(timer.current ?? undefined);
    };
  }, []);

  function change(next: string) {
    setDraft(next);
    clearTimeout(timer.current ?? undefined);
    timer.current = setTimeout(() => onSearch(next.trim()), SEARCH_DELAY_MS);
  }

  return (
    // Focus clavier visible sur le cadre (charte : contour `focus` de 2 px, comme `:focus-visible`) :
    // le champ, sans bordure, est dans ce cadre (revue A10.1).
    <div className="bg-surface-1 border-line focus-within:border-current-base has-[input:focus-visible]:outline-focus flex min-h-10 max-w-[420px] flex-[1_1_280px] items-center gap-2 rounded-[10px] border px-3 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2">
      <Search aria-hidden="true" className="text-ink-muted size-4 shrink-0" />
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        type="search"
        value={draft}
        placeholder={placeholder}
        onChange={(event) => change(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            clearTimeout(timer.current ?? undefined);
            onSearch(draft.trim());
          }
        }}
        className="text-admin-body text-ink placeholder:text-ink-faint min-w-0 flex-1 bg-transparent outline-none"
      />
    </div>
  );
}

export function FilterChips<V extends string>({
  label,
  options,
  value,
  onChange,
}: {
  /** Nom du groupe (« Filtrer par rôle »). */
  label: string;
  options: readonly { value: V; label: string }[];
  value: V;
  onChange: (value: V) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              "text-ink min-h-9 rounded-full border px-3 text-[13px] leading-5 font-medium",
              selected ? "border-volt bg-volt-soft" : "border-line bg-surface-1 hover:bg-surface-2",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
