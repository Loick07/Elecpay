// État d'un compte (maquettes A2 et A3) : « Actif » ou « Désactivé », petit badge de 22 px. Ce n'est
// pas un statut de facture ni de transaction (`StatusBadge`). Base blanche opaque sous la teinte,
// comme les autres badges (contraste indépendant du fond).
import { cn } from "@/lib/utils";

export function AccountBadge({ active }: { active: boolean }) {
  return (
    <span className="bg-surface-1 inline-flex rounded-[6px]">
      <span
        className={cn(
          "inline-flex h-[22px] items-center rounded-[6px] px-2 text-[11px] leading-[14px] font-semibold whitespace-nowrap",
          active ? "bg-success-soft text-success-text" : "bg-surface-2 text-ink-muted",
        )}
      >
        {active ? "Actif" : "Désactivé"}
      </span>
    </span>
  );
}
