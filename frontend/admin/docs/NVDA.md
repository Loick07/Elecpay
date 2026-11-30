# Essai du back-office avec le lecteur d'écran NVDA (A10, décision DA10.1)

But : écouter le back-office comme le ferait un membre de l'équipe aveugle ou malvoyant. Les tests
automatiques (axe) vérifient déjà les règles écrites. Ils ne disent pas si ce qu'on **entend** est clair,
dans le bon ordre et sans bruit inutile.

Durée : 30 à 45 minutes. Il n'est pas nécessaire de tout faire d'un coup.

## 1. Installer NVDA (gratuit)

1. Télécharger NVDA sur le site officiel : <https://www.nvaccess.org/download/> (laisser le don à 0 et
   continuer).
2. Lancer le fichier téléchargé. Il propose trois choix :
   - **« Installer NVDA sur cet ordinateur »** : conseillé, pour qu'il démarre quand on le lance ;
   - « Exécuter temporairement » : à choisir pour essayer sans rien installer (rien ne reste ensuite).
3. NVDA parle en français si Windows est en français. Pour l'**arrêter** : `Insert` + `Q`, puis
   Entrée.

**Deux réglages utiles avant de commencer** (menu NVDA : `Insert` + `N`) :
- **Outils → Visionneuse de parole** : une fenêtre affiche par écrit tout ce que NVDA dit. Tu pourras
  copier ce texte pour me le donner ;
- **Préférences → Paramètres → Parole** : baisser la vitesse si NVDA parle trop vite.

## 2. Les touches à connaître

La « touche NVDA » est `Insert` (ou `Verr. Maj` si tu le choisis à l'installation).

| Touche | Effet |
|---|---|
| `Ctrl` | faire taire NVDA |
| `Tab` / `Maj` + `Tab` | élément suivant / précédent qu'on peut activer (lien, bouton, champ) |
| `H` / `Maj` + `H` | titre suivant / précédent (`1`, `2` : titre de niveau 1, 2) |
| `D` | zone suivante (menu, contenu, région « À surveiller »…) |
| `T` | tableau suivant ; dans un tableau : `Ctrl` + `Alt` + flèches pour aller de case en case |
| `K` / `B` / `F` | lien / bouton / champ de formulaire suivant |
| `Insert` + `F7` | liste de tous les titres, liens, zones de la page |
| `Insert` + `Espace` | passer du mode lecture au mode saisie (NVDA le fait seul dans un champ) |
| `Entrée` / `Espace` | activer un lien / un bouton |
| `Échap` | fermer une fenêtre ou un panneau |

## 3. Préparer le back-office

1. Dans `frontend/admin` : `.\tool\dev-api.ps1`, puis, dans une autre fenêtre, `npm run dev`.
2. Ouvrir **Edge** à l'adresse <http://localhost:3000>, puis lancer NVDA.
3. Comptes de démo (mot de passe `Demo2026!`) :
   - **support** `06 000 00 03` : pas de code demandé, le plus simple pour commencer ;
   - **admin** `06 000 00 02` : code de l'application d'authentification (secret de démo ajouté une
     fois, voir `backend/docs/ADMIN.md`). Il faut ce compte pour les actions des points 5 et 6.

## 4. Ce qu'il faut écouter, écran par écran

Pour chaque point : **OK**, ou bien ce que tu as entendu de faux, d'absent ou de gênant. Le mieux est de
copier la phrase de la visionneuse de parole.

1. **Connexion**
   - Chaque champ est annoncé avec son nom : « Numéro de téléphone, édition », « Mot de passe ».
   - Avec un **mauvais mot de passe**, le message d'erreur est lu tout seul, sans aller le chercher.
   - Le badge « Mode démo » est lu.
2. **Tableau de bord** (après la connexion)
   - `Tab` une fois : « Aller au contenu ». `Entrée` amène au contenu.
   - `H` : « Tableau de bord, titre de niveau 1 », puis les titres des blocs.
   - Les **indicateurs** sont lus comme des liens qui disent la valeur (« Factures impayées 3… »).
   - Le **graphique** est lu comme une image avec une phrase complète : « Encaissements des 30 derniers
     jours : … FCFA, … paiements ; meilleur jour : … ». « Voir les montants jour par jour » s'ouvre
     avec `Entrée`, et le tableau se lit case par case.
   - **À surveiller** : chaque point est un lien qui dit le problème et l'action (« … Voir le client »).
3. **Utilisateurs**
   - Les filtres disent s'ils sont choisis (« Clients, bouton bascule, enfoncé »).
   - Taper une recherche : le nombre de résultats (« … sur … ») est annoncé quand la liste change.
   - Le tableau « Utilisateurs » se lit avec ses en-têtes. `Entrée` sur une ligne ouvre la fiche.
4. **Factures, puis une facture**
   - Les statuts sont dits **en mots** (« Payée », « En retard »), pas seulement en couleur.
   - Les 6 lignes de la facture se lisent dans l'ordre, avec leurs montants en FCFA.
5. **Une action avec motif** (compte admin) : « Annuler la facture » sur une facture à payer
   - La fenêtre est annoncée avec sa question, et le curseur est dans le champ « Motif ».
   - Valider avec un motif trop court : l'erreur est lue (« Motif trop court : 10 caractères minimum »).
   - `Échap` ferme la fenêtre et ramène sur le bouton « Annuler la facture ».
   - Tu n'es pas obligé de confirmer l'annulation.
6. **Compteurs** (compte admin) : ouvrir un compteur qui a une anomalie
   - Le panneau s'ouvre et son titre est lu. `Échap` le ferme et ramène sur la ligne.
   - « Classer sans suite » avec une note : le message « Anomalie classée sans suite. » est lu tout seul.
7. **Le menu**
   - `D` jusqu'à « Menu principal » ; les entrées se lisent avec leur pastille (« Compteurs, 1 … »).
   - L'entrée de la page affichée est dite « page actuelle ».

## 5. Ce que tu m'envoies

Une liste courte, par exemple :

```
1. Connexion : OK
2. Tableau de bord : le graphique est lu « image » sans phrase → (copie de la visionneuse)
3. Utilisateurs : la recherche ne dit pas le nombre de résultats
…
```

Je corrige ce qui doit l'être, avec un test pour chaque correction, puis je termine le rapport d'A10.
