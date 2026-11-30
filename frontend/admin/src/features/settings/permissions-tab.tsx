"use client";

// Onglet « Permissions » (maquette A11), toute l'équipe : la matrice LUE DANS L'API
// (`GET /admin/permissions`), contrôlée par le serveur et pas seulement par l'interface.
// « Marquer une transaction comme réussie » : « Jamais », pour personne.
import { usePermissions } from "@/lib/permissions/permissions";
import { cn } from "@/lib/utils";

const COLUMNS = [
  { role: "support", label: "Support" },
  { role: "admin", label: "Admin" },
  { role: "super_admin", label: "Super admin" },
] as const;

export function PermissionsTab() {
  const permissions = usePermissions();
  const capabilities = permissions.query.data?.capabilities ?? [];
  return (
    <section
      aria-labelledby="permissions-titre"
      // Zone qui défile sur un petit écran : atteignable au clavier (WCAG 2.1.1, règle axe
      // « scrollable-region-focusable », revue A10.1).
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- voir ci-dessus
      tabIndex={0}
      className="bg-surface-1 border-line overflow-x-auto rounded-md border"
    >
      <div className="px-[18px] pt-4 pb-2">
        <h2 id="permissions-titre" className="text-ink text-[15px] leading-[22px] font-semibold">
          Ce que chaque rôle peut faire
        </h2>
        <p className="text-ink-muted text-xs leading-4">
          Contrôlé par le serveur, pas seulement par l’interface.
        </p>
      </div>
      <table className="w-full border-collapse text-[13px] leading-[18px]">
        <caption className="sr-only">Permissions par rôle</caption>
        <thead>
          <tr className="text-ink-muted text-xs leading-4">
            <th scope="col" className="border-line border-b px-[18px] py-2.5 text-left font-medium">
              Action
            </th>
            {COLUMNS.map((column) => (
              <th
                key={column.role}
                scope="col"
                className="border-line border-b px-3 py-2.5 text-center font-medium"
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {capabilities.map((capability) => {
            const never =
              capability.key === "force_payment_success" || capability.roles.length === 0;
            return (
              <tr key={capability.key}>
                <th
                  scope="row"
                  className="border-line border-b px-[18px] py-2.5 text-left font-normal"
                >
                  {capability.label}
                </th>
                {COLUMNS.map((column) => {
                  const yes = !never && capability.roles.includes(column.role);
                  return (
                    <td
                      key={column.role}
                      className={cn(
                        "border-line border-b px-3 py-2.5 text-center font-semibold",
                        never ? "text-error-text" : yes ? "text-success-text" : "text-ink-muted",
                      )}
                    >
                      {never ? (
                        "Jamais"
                      ) : yes ? (
                        "Oui"
                      ) : (
                        <>
                          <span aria-hidden="true">—</span>
                          <span className="sr-only">Non</span>
                        </>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
