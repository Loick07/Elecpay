// Une ligne d'historique ou de journal : les libellés du backend (`app/modules/admin/activity.py`)
// sont écrits avec l'auteur pour sujet (« a annulé une facture ») → « Admin Démo a annulé une
// facture ». Sans auteur (le système, l'opérateur), le libellé seul, avec une majuscule.
export function eventText(label: string, actor: string | null | undefined): string {
  const startsLower =
    label.charAt(0) === label.charAt(0).toLowerCase() && /\p{Ll}/u.test(label.charAt(0));
  if (actor && startsLower) return `${actor} ${label}`;
  const text = label.charAt(0).toUpperCase() + label.slice(1);
  return actor ? `${text} · par ${actor}` : text;
}
