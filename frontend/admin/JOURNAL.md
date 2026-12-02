# Journal de reprise du back-office (A0 → A11)

À relire au début de chaque session, avec `CLAUDE.md` et `frontend/admin/AUTONOMIE.md`.
Mis à jour et commité avec chaque sauvegarde.

## Pause du 02/12/2026 : démo vivante (backend) en cours — REPRENDRE ICI

Plan validé par Loick (DV1 cycles A et B × 4 jours, DV2 ~250 abonnés / ~300 compteurs, DV3 Arnaud
protégé par une RÉSERVE (P1 : jamais ses 2 factures ouvertes les plus récentes ni la plus récente en
retard), DV4 « Factures émises ces 60 derniers jours », « Préparer une présentation » = un logement de
plus seulement s'il manque des factures, verrou MySQL commun des tâches, sauvegarde testée).
Découpage V1 → V7 : enchaîner V1 à V6 (une branche, une PR, CI verte chacune), arrêt avant V7 avec
rapport (chiffres de la répétition sur la base de dev, « Préparer » lancé 2 fois, actions de Loick).
Test exigé : 6 mois simulés → Arnaud toujours ≥ 2 factures à payer dont 1 en retard, jamais > 6 ouvertes.

- **V1 (tournées)** : code et tests écrits, branche `v1-tournees` poussée, PAS encore de PR ni de
  `main`. Fait : `periods.py` (`BillingSchedule`, `schedule_for`, cycle B = décalage d'un mois),
  `Meter.billing_route` + migration `b7e1c4d2a901`, `generate_bill` / relevé quotidien / import
  d'historique / simulateur de factures suivent la tournée, `tests/test_billing_routes.py` (19 tests,
  contre-essai du rattrapage fait), docs SCHEMA et FACTURES. À faire : relancer la suite complète du
  backend + Ruff, PR, CI, `main`.
- **V2 (population)** idée retenue : rendre le seeder sensible à la tournée (`DemoMeter.route`), numéros
  de reçus après le plus grand existant, mot de passe inutilisable pour la population, réutiliser
  `_Seeder` (`_user`, `_household`, `_members`, `_meter_history`, `_receipts`) ; téléphones
  `+24206000 2iii` / `+24205000 2iii` ; routes des 16 compteurs existants A1–A4 ; 3e compteur d'Arnaud en
  B1 (route 5).
- **V3 (activité)** : `PaymentService(now=…)` et le prestataire simulé acceptent une horloge → test des
  6 mois par le vrai chemin (initiate + refresh_transaction).

## État au 02/12/2026 : A11 terminée, back-office terminé (A0 → A11)

- **A11 ✅** (rapport `rapports/A11.md`) : en ligne sur https://elecpay-alpha.vercel.app (projet
  `elecpay-alpha`, Paris, `main` seulement), relié à l'API publique (PC + ngrok) ; relais signé (backend,
  accord de Loick, PR n° 2) ; `vercel.json` + `docs/VERCEL.md` (PR n° 3). Tout dans `main`, CI vertes.
- Restent : essai NVDA complet (points 2 à 7) ; Loick compare l'IP du journal en ligne avec la sienne.
- **Ne rien commencer sans une demande de Loick.**

## État au 01/12/2026 : A10 terminée, en attente du « Continue »

- **A10 ✅** (rapport `rapports/A10.md`) : revue de chaque écran des 3 rôles (axe 1440 et 390 px,
  clavier, états, poids), corrections d'accessibilité, Firefox (`-Navigateur firefox`), guides
  `docs/UTILISATION.md` et `docs/NVDA.md` ; backend : exports CSV protégés (accord de Loick, PR n° 1).
  Essai NVDA : connexion OK, points 2 à 7 à faire plus tard. Périodes dites (menu 30 jours,
  « À surveiller » 7 jours). Tout dans `main`, CI `Admin` et `Backend` vertes. Branche `a10`
  (A11 commencera sur `a11` créée depuis `main`).
- **Ne pas commencer A11 sans le « Continue » de Loick.**

## État précédent : A9 terminée


- **A9 ✅** (rapport `rapports/A9.md`) : sessions réutilisées dans les parcours (A9.0 : 15 tentatives de
  connexion par passage au lieu de 18), tableau de bord devenu l'accueil (indicateurs, graphiques avec
  équivalent en texte, « À surveiller » vers l'écran concerné, activité de l'équipe). Rien dans `backend/`.
  Tout dans `main`, CI `Admin` verte. Branche de travail `a9` (A10 commencera sur `a10` créée depuis `main`).

- **A8 ✅** (rapport `rapports/A8.md`) : journal d'activité (lecture seule), paramètres et rôles (équipe,
  permissions, tarifs datés, intégrations), test transversal du journal. Rien dans `backend/`. Tout dans
  `main`, CI `Admin` verte. Branche de travail `a8` (A9 commencera sur `a9` créée depuis `main`).
- **A7 ✅** (rapport `rapports/A7.md`) : notifications (rédaction et destinataires comptés, envoi,
  programmation, annulation, taux de lecture, alertes automatiques).
- **A6 ✅** (rapport `rapports/A6.md`) : compteurs (liste, panneau, relevé de contrôle, classer sans
  suite).
- Tâche à part (accord de Loick) : démo publique en un double-clic, `backend/deploy/demarrer-demo.ps1`,
  `arreter-demo.ps1`, raccourcis (`creer-raccourcis.ps1`), `DEPLOIEMENT.md` 7.6, `tests/test_deploy_demo.py`.
- **A5 ✅**, **A4 ✅**, **A3 ✅**, **A2 ✅**, **A1 ✅**, **A0 ✅** (rapports dans `rapports/`).

## Avant A0 (préparation du plan)

- Back-office **lancé par Loick le 27/11/2026**. Plan **validé le 27/11/2026** (toutes les
  recommandations ; arrêt maintenu avant `backend/` pour DA4.1 et DA11.1) : `PLAN.md` (A0 → A11),
  `DECOUPAGES.md`, `AUTONOMIE.md`. Fusionné dans `main` depuis la branche `admin-plan`.
- Autorisations DA-G1 : bloc complet de `.claude/settings.local.json` donné à Loick, qui remplace
  lui-même le fichier.
- Outils sur le PC : Node 24.14, npm 11.9 (pnpm absent). Versions publiées au 27/11/2026 : Next 16.4,
  React 19.3, Tailwind 4.3, TanStack Query 5.108, TanStack Table 9.3, React Hook Form 7.92, Zod 4.6,
  Recharts 3.11, Playwright 1.65, Vitest 5.1, openapi-typescript 7.13 ; TypeScript 7.0 (vérifier ce que
  Next 16 prend en charge).
- Points relevés en préparant le plan (détail dans `DECOUPAGES.md`) :
  - boutons des maquettes **sans route** : PDF et « Renvoyer au client » (A6), « Exporter la période »
    (A10), choix du mois (A1, `GET /admin/stats` sans paramètre) ;
  - routes **sans bouton** dans les maquettes : réémettre une facture, clore un litige, annuler une annonce
    programmée, réinitialiser la double authentification d'un membre, détacher / rattacher un compteur ;
  - derrière Vercel, l'API verrait l'**IP de Vercel** (elle ne fait confiance qu'à l'agent ngrok) ;
  - cookies : `elecpay_access` (chemin `/api/v1`), `elecpay_refresh` (`/api/v1/auth/web`),
    `elecpay_csrf` (`/`), tous `Secure` + `SameSite=Strict` : le relais doit garder le préfixe `/api/v1` ;
  - un membre invité choisit son mot de passe avec un code de réinitialisation (SMS) : la connexion du
    back-office a besoin du parcours « mot de passe oublié / première connexion ».

## Prochaine action

1. **Attendre Loick** (rapport `rapports/A11.md`) : le plan du back-office est terminé.

## Choix faits en route

- **Next 16 : lire `node_modules/next/dist/docs/`** avant d'écrire du code (`AGENTS.md`, écrit par
  `next dev`, commité). Le middleware s'appelle **`proxy.ts`** depuis Next 16 (Node.js par défaut).
- **Cache Components désactivé** (A0.1) : tout est lu dans le navigateur ; la CSP à nonce exige un rendu
  dynamique, incompatible avec la coque statique de Cache Components. À revoir pour Next 17 (option
  annoncée comme obligatoire).
- **TypeScript 5.9.3** (celui du modèle `create-next-app` 16.4.6), pas la 7.0.
- **jsdom 29.0.2** : jsdom 30 et 31 exigent Node ≥ 24.15 (le PC a 24.14).
- **Défaut de casse du lecteur (Windows), trouvé pas à pas le 27/11/2026** : si Node démarre dans
  `c:\…` (minuscule, ce que donne parfois l'outil Bash lancé par VS Code), Vitest charge son propre
  module DEUX fois (`c:\…` et `C:\…`) → « Vitest failed to find the current suite », assertions de
  jest-dom introuvables. Reproduit à coup sûr (Vitest lancé avec `cwd` en `c:` : échec ; en `C:` :
  succès). Corrigé par **`tool/vitest.ts`** (casse officielle par `realpathSync.native`), utilisé par
  `npm test` : **toujours lancer les tests par `npm test`**, jamais `npx vitest` directement.
  Mes premières conclusions (« l'`expect` global de Vitest 5 est différent ») étaient fausses : c'était
  ce même défaut. Les tests importent quand même `describe`, `it`, `expect` (choix de clarté).
- Tests qui lisent des fichiers (`import.meta.url`) : directive `// @vitest-environment node` (sous
  jsdom, `import.meta.url` n'est pas une adresse `file:`).
- À surveiller : le même défaut de casse pourrait toucher `next dev` ou `next build` lancés depuis un
  dossier en `c:` (rien vu pour l'instant).
- **A0.5, CSP à nonce** : pages rendues à chaque requête (`await connection()` dans `layout.tsx`),
  nonce tiré par `src/proxy.ts`, en-têtes fixes dans `next.config.ts` ; contrôlé sur le vrai serveur
  par `tool/check-headers.ts` (CI) et dans un vrai navigateur par `tool/smoke-browser.ts` (local).
- **MSW 3** : l'option s'appelle `onUnhandledFrame` ; l'ancien nom `onUnhandledRequest` était ignoré
  SANS erreur (la garde « aucun réseau réel » ne marchait pas) : trouvé par le contrôle des types,
  prouvé par `tests/no-network.test.ts` (contre-épreuve faite : il échoue en mode « bypass »).
- **Navigateur local** : Playwright pilote l'Edge du PC (`channel: "msedge"`), rien à télécharger ;
  Edge lancé seul en `--headless` n'écrit ni capture ni sortie sur ce PC (abandonné).
- PC parfois très lent (un fichier de tests : 1 min) : le test de fraîcheur des types a un délai de
  60 s (génération mesurée à 12 s) ; la comparaison reste exacte.
- Statistiques anonymes de Next désactivées en CI (`NEXT_TELEMETRY_DISABLED=1`).
- Arrêter `next dev` : l'arrêt de la tâche ne suit pas le processus Node enfant → vérifier le port 3000
  (`netstat -ano | grep :3000`) et arrêter le processus `node` qui l'écoute.

## Cible du relais en développement et en test (décision de Loick du 27/11/2026, A1.0)

- **Jamais l'API publique** (port 8000, base `elecpay_public`). Aucune valeur par défaut :
  `ELECPAY_API_URL` manquante ou vers le port 8000 → `next dev` / `next start` **refusent de
  démarrer** (`next.config.ts`, prouvé par `tests/startup-guard.test.ts`), le relais répond 500.
- **API de développement** : `.\tool\dev-api.ps1` (port **8001**, base **`elecpay_admin_dev`**,
  écrits en dur ; créée et remplie la première fois, puis gardée ; `-Reset` pour la recréer).
- `frontend/admin/.env.local` (créé par Loick depuis `env.local.example` : je n'ai pas le droit
  d'écrire les fichiers `.env*`) ; pour mes propres essais, `ELECPAY_API_URL` passée dans
  l'environnement de la commande.
- Ports : 8000 = API publique (jamais) · 8001 = API de développement · 8010 = API des tests de bout
  en bout (A1.5) · 8011 = essais ponctuels sur `elecpay_e2e` · 3000 = `npm run dev` de Loick ·
  3001 / 3010 = mes serveurs d'essai. `next dev` et `next start` n'écoutent que `127.0.0.1`.
- `suppressHydrationWarning` sur `<html>` et `<body>` : une extension du navigateur de Loick ajoute
  `__processed_…__` à `<body>` (« 1 Issue » de Next) ; reproduit puis corrigé.

## Commandes utiles

Depuis `frontend/admin` :
- `npm ci` · `npm run dev` (http://localhost:3000) · `npm test` · `npm run typecheck` · `npm run lint` ·
  `npm run format:check` · `npm run build`
- Avant chaque commit, les mêmes contrôles que la CI : lint, typecheck, format:check, test, build.
- Fichiers générés (tests de fraîcheur) : `npm run generate:tokens` après un changement de
  `frontend/design/tokens.json` ; `npm run generate:api` après un changement de `backend/openapi.json`.
- Appels à l'API : `unwrap(api.GET("/api/v1/…"))` (`src/lib/api/client.ts`) → données ou `ApiError`
  (message + `requestId` à afficher en « Référence : … »).
- **Essai réel du relais** (A0.3, sans toucher l'API publique ni la base de démo) : API de test sur le
  port 8011 et la base jetable `elecpay_e2e` (lecture seulement)
  `cd backend; DATABASE_URL=mysql+pymysql://elecpay:elecpay@127.0.0.1:3307/elecpay_e2e?charset=utf8mb4
  .venv/Scripts/uvicorn.exe app.main:app --host 127.0.0.1 --port 8011`, puis le back-office avec
  `ELECPAY_API_URL=http://127.0.0.1:8011 npx next dev` (depuis PowerShell). À la fin : vérifier que
  les ports 3000 et 8011 sont libres (l'arrêt de la tâche ne suit pas toujours le processus enfant).

## A1 : choix et leçons (27–28/11/2026)

- **Pages de l'équipe** dans le groupe `src/app/(equipe)/` (garde `SessionGate` : `/me` puis `/me/2fa`) ;
  pages publiques (connexion, mot de passe oublié) hors du groupe. Le membre connecté :
  `useTeamMember()` ; la lecture de `/me` (`meQueryKey`) se met à jour sans relecture après un changement.
- **Session** (`src/lib/session/`) : un seul rafraîchissement par onglet et entre onglets (Web Locks
  `elecpay-refresh` ; un jeton anti-CSRF changé = un autre onglet a déjà rafraîchi), rejeu avec le NOUVEAU
  jeton anti-CSRF ; `/auth/*` jamais rejoué. **Seuls les 401 de session du backend ont un effet**
  (`REFRESHABLE_CODES`, `SESSION_LOST_CODES`, testés contre `backend/app/modules/auth/errors.py`) : un code
  de vérification faux (401 `TWO_FACTOR_CODE_INVALID`) est une erreur ordinaire (défaut trouvé et corrigé
  le 27/11). Sous un formulaire, une session terminée affiche le texte de la fenêtre (`describeError`).
- **CSP stricte en production** : Zod sans compilation (`src/lib/zod-config.ts`, chargé par les
  fournisseurs), nonce transmis aux `<style>` de Radix (`src/lib/security/nonce.ts`, `get-nonce`), page
  `not-found.tsx` de la charte. Les parcours de bout en bout échouent sur toute violation.
- **`POST /me/password`** renvoie des jetons dans son corps : le relais les retire (`TOKEN_BODY_ROUTES`,
  garde-fou contre `openapi.json`), puis déconnexion « mot-de-passe » (l'API a fermé toutes les sessions).
  La session neuve que l'API ouvre alors reste inutilisée jusqu'à son expiration (point du rapport A1).
- **Alertes** : teinte douce posée sur une base blanche opaque (le bleu d'information sur le fond de
  page tombait à 4,49:1) ; contrastes calculés depuis les jetons (`alert-contrast.test.ts`).
- **Testing Library** remplace les espaces insécables du texte de la page, pas ceux du texte cherché :
  pour un numéro ou un montant formaté, `{ normalizer: (text) => text }`.
- **Charge du PC** : « Failed to start forks worker » ou un délai dépassé dans la suite complète =
  machine surchargée (serveurs d'essai, Edge…), pas le code : arrêter mes serveurs et relancer. Jamais
  allonger un délai pour masquer un vrai échec (le test des types passe seul en 5 s).
- **Python sous Windows** : `write_text` écrit des CRLF ; toujours `open(…, "w", newline="\n")` (git
  normalise, mais un `.yml` non formaté reste en CRLF sur le disque). L'outil Bash avale une barre
  oblique inverse sur deux dans un script passé en ligne : écrire le script dans un fichier.

## Tests de bout en bout (A1.5)

- **`.\tool\e2e.ps1`** (depuis `frontend/admin`, Docker lancé ; `-SkipBuild`, `-Grep <texte>`) : base
  `elecpay_admin_e2e` supprimée et recréée, API de test sur **8010** (jetons d'une minute), back-office
  construit et lancé sur **3010**, Playwright (Edge du PC ; Chromium dans la CI). Résultats, traces,
  journaux, captures : `build/e2e/`. Refuse si 8010 ou 3010 sont déjà pris. ≈ 6 min (construction
  comprise). Garde-fous testés : `tool/e2e.test.ts`, `tests/playwright-guard.test.ts`.
- **Une session par test**, jamais `storageState` réutilisé : le jeton de rafraîchissement tourne, et
  présenter un ancien jeton révoque toute la famille (`REFRESH_TOKEN_REUSED`).
- **Budget de connexions** : l'API accepte 20 tentatives par IP et par quart d'heure (mot de passe ET
  code comptent) ; le passage en fait 16, `signIn` s'arrête au-delà de 18 (regrouper les parcours).
- **Codes de double authentification** : un code ne sert qu'une fois par compte → `freshCode(compte)`
  attend la fenêtre de 30 s suivante si besoin.
- Comptes : support (sessions, Mon compte, Sécurité sans activer), admin (code, cookies, nouveaux codes,
  nom), super admin (mot de passe changé puis oublié, parcours en série). Inactivité : horloge de
  Playwright (`page.clock`).
- L'annonceur de Next (`#__next-route-announcer__`) a le rôle « alert » : chercher les messages DANS la
  carte de l'écran. `getByLabel("Nouveau mot de passe")` trouve aussi « Confirmer le nouveau… » :
  `{ exact: true }`.

## A2 : choix et leçons (28/11/2026)

- **Pas de barre d'en-tête générale** (maquettes) : membre, « Mode démo », Mon compte, Se déconnecter en
  bas du menu. Pastilles : `GET /admin/meters?size=1` et `GET /admin/transactions?status=en_attente&size=1`.
- **Radix sans `Trigger` ni `Cancel`** : ni focus dans la fenêtre, ni retour à la fermeture. Toujours
  `onOpenAutoFocus` / `onCloseAutoFocus` (voir `alert-dialog.tsx`, `confirm-with-reason.tsx`).
- **TanStack Table 9** : ne pas rendre les cellules par `FlexRender` avec des colonnes recréées par la
  page (nouveau composant → bouton recréé, focus perdu) ; `AdminTable` les rend directement.
- **Teinte douce sur fond de page** : bleu `current` à 4,49:1 ; alertes ET badges ont une base blanche
  opaque (`alert-contrast.test.ts`).
- Parcours : couper la session seulement après `networkidle` (le menu lit encore ses droits et ses
  pastilles). Budget toujours 16 connexions : ajouter les vérifications aux parcours existants.
- Écran d'essai : `ELECPAY_ESSAI=1` (posé par `tool/e2e.ps1` et la CI) ; Loick peut l'ajouter à
  `.env.local` pour le voir.
- Après un déplacement de pages, les types de `.next/dev` sont périmés : un court `next dev` les régénère.

## A3 : choix et leçons (29/11/2026)

- Fiche d'un utilisateur = page (`/utilisateurs/[id]`) ; `AdminTable.rowHref` fait du premier élément un
  lien. `params` d'une page Next 16 est une promesse (`await params`).
- `useListParams` : chaque changement part du DERNIER état demandé (sinon une recherche lancée 400 ms
  après une pastille écrasait la pastille). `SearchField` abandonne une recherche en attente quand on
  suit un lien ou une ligne (`data-navigue`).
- Deux régions de même nom (carte et tableau) gênent les lecteurs d'écran : nommer le tableau autrement.
- **Redémarrage brutal du PC** : un fichier de `.git/refs/` peut rester rempli de zéros (« reference
  broken ») ; vérifier la vraie valeur (`git ls-remote`), réécrire le fichier, puis `git fsck`.
- Après un redémarrage, Docker et Windows peuvent ralentir l'API (un changement de mot de passe à 32 s) :
  relancer le passage avant de chercher un défaut ; surveillance des verrous MySQL possible par
  `information_schema.innodb_trx` + `performance_schema.data_lock_waits` (lecture seule).
- Vercel : vérification « vercel » vide sur chaque commit (application GitHub installée, aucun
  déploiement, aucun environnement).

## A4 : choix et leçons (29/11/2026)

- Lignes de facture : mêmes textes et même format des kWh que le mobile (`bills_rules.dart`,
  `formatKwh`) ; le total hors taxes se place après la dernière ligne `energy` / `fixed_fee`.
- `eventText(label, actor)` (`src/lib/journal.ts`) : l'auteur est le sujet (« X a annulé une facture »).
- Ne jamais estomper un tableau pendant une relecture (axe : contraste du texte gris).
- DA4.1 : `GET /admin/bills/{id}/pdf` (staff) = `BillQueries.staff_pdf`, octet pour octet le PDF du
  foyer ; trace `bill.pdf_download` à chaque téléchargement ; 409 `BILL_PDF_UNAVAILABLE` si compteur
  détaché. Après tout changement de `backend/`, rappeler à Loick de relancer l'API publique.
- La base de démo n'a aucune facture strictement « À payer » (toutes en retard) : parcours sur « En retard ».
- Parcours admin long (A1 → A4) : `test.setTimeout(240_000)` ; budget toujours 16 connexions sur 20.
- PC chargé : un passage complet de `npm test` peut faire dépasser des délais (connexion : 79 s au lieu
  de 37 s) ; relancer le fichier seul, puis la suite avec `--maxWorkers=2`, avant de chercher un défaut.
- Horloge simulée de Vitest + Testing Library = test bloqué (Testing Library attend un vrai
  `setTimeout(0)` entre deux événements, même avec `toFake` limité ou `delay: null`). Pour un test
  sensible au délai de 400 ms : `fireEvent` synchrone et horloge réelle.

## A5 : choix et leçons (29/11/2026)

- MSW : dans UN appel `server.use(a, b)`, le PREMIER gestionnaire d'une route répond. Les gestionnaires
  du cadre (`shellHandlers`) lisent aussi `/admin/transactions` : déclarer ceux du test dans un second
  `server.use(...)`, après.
- Le seed n'a aucune transaction en attente : les parcours font payer le client de démo
  (`e2e/support/client-payments.ts` : connexion API, `POST /payments`, jetons rafraîchis par
  `/auth/refresh`, qui n'est pas une tentative de connexion). Prestataire simulé : « 06 000 00 02 » refus
  après 10 s, « 06 000 00 06 » injoignable dès la demande (pas de référence, rien à relancer), autre
  numéro : succès après 10 s. Rien n'avance sans relance ni suivi.
- 503 de la relance : impossible avec le simulateur (voir ci-dessus) : `page.route` dans le parcours.
- Playwright `getByText("…")` ignore la casse et prend les sous-chaînes : `{ exact: true }` pour un badge.
- Relecture « seulement en attente » prouvée par les requêtes (`waitForRequest`, puis aucune en 11 s).
- Le texte de l'API « expire à HH:MM UTC » est réécrit à l'heure de Brazzaville (`expires_at`).
- Schéma `Comparison` du contrat : nommé `app__modules__admin__transactions_schemas__Comparison`
  (doublon avec la consommation) : passer par `AdminTransactionDetail["comparison"][number]`.

## A6 : choix et leçons (29/11/2026)

- `DetailPanel` : UN SEUL panneau du chargement à l'affichage (changer de composant perd la ligne à qui
  rendre le focus). Les lignes du tableau apparaissent APRÈS le tableau : `findByRole` pour leur bouton.
- `open_anomalies` d'une ligne = tout l'historique ; l'indicateur du haut = 30 derniers jours (36
  anomalies anciennes dans la démo) : « N anomalies non traitées », en gris.
- Journal vérifié dans un parcours par `page.request.get("/api/v1/admin/audit-logs?action=…")` (session
  de la page) tant que l'écran A10 n'existe pas.
- Scripts PowerShell 5.1 : UTF-8 AVEC marque d'ordre, et jamais d'apostrophe typographique (’) dans le
  code : PowerShell la prend pour un guillemet. Démo : l'API peut mettre plus de 90 s à répondre juste
  après l'allumage du PC.
- Le système refuse que Claude arrête des processus lancés à la main par Loick : le lui demander.

## A7 : choix et leçons (29/11/2026)

- L'API ne coupe que 3 alertes (`due_soon`, `overdue`, `high_consumption`) : les 3 autres de la maquette
  sont « Toujours envoyée », sans interrupteur. Limites du backend (titre 3–120, message 10–500).
- Lint `react-hooks/purity` : jamais `Date.now()` pendant l'affichage (bornes calculées au clic).
- Pourcentages : `formatPercent` (espace insécable), jamais `${n} %`.
- Données de test MSW : les typer avec le schéma du contrat (`components["schemas"]["…"]`), sinon le
  type déduit est trop étroit (`null`).
- Parcours : `DemoClient.notificationTitles()` prouve qu'une annonce arrive dans l'application.
- Annonce programmée : envoyée par `scripts.send_announcements` (fenêtre « Tâches » de la démo publique ;
  rien sur l'API de développement).

## A8 : choix et leçons (29/11/2026)

- `FormDialog` (`src/components/form-dialog.tsx`) : fenêtre de formulaire commune (litiges, invitation,
  rôle, tarif). Pour un simple motif : `ConfirmWithReason`.
- Montants saisis → entiers par le TEXTE (`parseScaled`), jamais par un nombre à virgule.
- Teinte douce (`bg-*-soft`) hors d'une carte : toujours sur `bg-surface-1` opaque (axe, encore vu en A8).
- Parcours : attendre qu'une page soit prête avant de remplir (`networkidle`) ; jetons d'une minute :
  recharger avant de regarder les cookies ; `getByLabel("Admin", { exact: true })` (sinon « Super admin ») ;
  vérifier l'absence d'un bouton par un nom qui COMMENCE par le verbe.
- Un passage avec `-Grep` vide `build/e2e` : copier les captures avant le passage suivant.
- Budget des connexions des parcours : 18 / 18 (le membre invité d'A8).

## A9 : choix et leçons (30/11/2026)

- Parcours : sessions reprises (`test.use({ session: "support" | "admin" })`, `e2e/support/sessions.ts`) ;
  fichiers joués dans l'ordre alphabétique (numérotés), un seul processus. Vraies connexions : seulement les
  parcours qui testent la connexion. Budget : 15 / 18 (compte dans `build/e2e/tentatives-de-connexion.txt`,
  car Playwright relance son processus après un échec).
- Lire l'API dans un parcours : `apiGet(page, …)` (relit la page sur 401 : jeton d'une minute expiré).
- Un passage `-Grep` doit inclure les deux parcours de connexion qui enregistrent les sessions
  (« support : connecté », « admin : mot de passe puis code »).
- Ne pas lancer la suite unitaire PENDANT les parcours : dépassements de délai et processus qui ne
  démarrent pas.
- Recharts : largeur mesurée (pas de `ResponsiveContainer`), `accessibilityLayer={false}`, résumé en
  `aria-label` sur un `role="img"` et tableau dépliable ; marges latérales pour la première étiquette.
- Fiche utilisateur et détail de transaction : le titre de la page est le nom ou la référence, pas
  « Utilisateur » / « Transaction ».

## A10 : choix et leçons (30/11/2026)

- `networkidle` ne convient pas aux écrans de l'équipe : Next précharge les liens (`?_rsc=`) ; attendre
  les requêtes vers l'API (`trackApi` / `apiSettled` dans `e2e/support/review.ts`).
- Enregistrer une session seulement une fois les requêtes vers l'API terminées (`storeSession`) ; ne
  jamais lire l'API pendant que la page renouvelle la session (relire la page la coupe → session perdue).
- Le super admin réinitialise la double authentification de l'admin (11-mot-de-passe) : tout parcours
  admin passe AVANT ce fichier.
- Champ de date : au clavier, le focus est dans ses segments ; le champ n'a ni `:focus` ni
  `:focus-visible` → contour par `focus-within` (`filterFieldClasses`).
- Sous Firefox (Playwright), axe fait planter la page : non lancé (vérifié dans Edge et la CI).
- Dossier de trace dézippé : dans le scratchpad, jamais dans `build/` (tsc le lit).
- « Issues » de Next en développement : lire `get_errors` (POST `/_next/mcp`, `tools/call`) avant de
  chercher dans le code ; celles de Loick venaient d'une extension de son navigateur.
- Workflow `Backend` : ne tourne sur une branche qu'avec une pull request (sinon seulement sur `main`).

## A11 : choix et leçons (02/12/2026)

- Le navigateur ne parle qu'au back-office : aucun CORS à ouvrir pour Vercel ; cookies sans domaine.
- IP réelle : seulement `x-forwarded-for` (réécrit par Vercel) ; envoyée seulement si
  `ELECPAY_PROXY_SECRET` est configuré.
- Vercel : une variable existante ne devient pas Sensitive (la recréer, puis Redeploy) ; `x-vercel-id`
  dit la région (`…::cdg1::…`).
- Pydantic recopie les valeurs saisies dans ses erreurs : `hide_input_in_errors=True` dans les réglages.
- Sous ce Windows, `bash` lancé par Node est l'amorce de WSL sans distribution : ne pas compter dessus
  dans un test (exécuter seulement si un shell POSIX répond).
- Le dossier de travail est celui de la démo publique : rester sur `main` quand Loick relance la démo.
