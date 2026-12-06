# Rapport — Démo vivante, V1 à V6 (06/12/2026)

**V1 à V6 sont terminées.** Chacune a eu sa branche et sa pull request (n° 5 à 10), avec la CI verte
**avant** son intégration dans `main`, puis de nouveau verte sur `main`.

**Je m'arrête avant V7** : l'application sur la base publique `elecpay_public`, avec toi. Tes actions
sont à la fin, une par une.

## Ce qui a été fait

| | Contenu | Pull request |
|---|---|---|
| V1 | **Tournées de facturation** : 8 tournées = 2 cycles × émission le 3, 10, 17 ou 24 du mois qui suit la période. <ul><li>Cycle A : janv.-févr.… ; cycle B : févr.-mars… déc.-janv.</li><li>Toujours bimestrielles, toujours par `generate_bill`.</li><li>Colonne facultative `meters.billing_route` : sans tournée, rien ne change.</li><li>**PC éteint : une tournée manquée est émise au passage suivant, avec sa date d'émission et son échéance prévues.**</li></ul> | n° 5 |
| V2 | **Population de fond** : 250 abonnés **fictifs** et 300 compteurs, à parts égales sur les 8 tournées. <ul><li>Noms inventés, numéros `+242 06/05 000 2xxx`, aucun e-mail, mot de passe connu de personne.</li><li>18 mois d'historique créés par la même mécanique que le jeu de démo.</li><li>Les compteurs existants sont répartis sur A1 à A4.</li><li>Arnaud reçoit un 3e compteur en cycle B (« Appartement Loandjili »).</li></ul> | n° 6 |
| V3 | **Activité de paiement simulée**, chaque minute dans les tâches. <ul><li>Un plan fixe par facture, aux proportions validées.</li><li>Toujours `PaymentService.initiate` et le prestataire simulé, puis `check_pending_payments` et `apply_provider_update` : le simulateur ne pose jamais lui-même « payé » ou « réussi ».</li><li>**Réserve d'Arnaud (P1)**.</li><li>**Verrou MySQL commun** : les tâches sautent leur tour pendant une préparation.</li></ul> | n° 7 |
| V4 | **« Préparer une présentation »**. <ul><li>Arnaud a au moins 2 factures à payer, dont 1 en retard.</li><li>Sinon, un nouveau logement est créé, avec exactement 2 factures émises par `generate_bill` à leurs dates prévues.</li><li>Rien n'est créé si tout est déjà prêt. Aucune facture n'est supprimée ni modifiée.</li></ul> | n° 8 |
| V5 | **Tableau de bord** : « Factures émises ces 60 derniers jours, par statut », dans l'API et dans le back-office (décision DV4). | n° 9 |
| V6 | **Démo publique** : <ul><li>`public.ps1 -Step demo-vivante` et `-Step presentation` ;</li><li>raccourci **« ElecPay — Préparer une présentation »** ;</li><li>activité ajoutée aux tâches ;</li><li>test de la sauvegarde ;</li><li>guide `DEPLOIEMENT.md`, section 7.8.</li></ul> | n° 10 |

### Tes exigences, et où elles sont tenues

- **Aucune facture de tournée sautée quand le PC est éteint.** Testé dans
  `tests/test_billing_routes.py` : tournée du 10 manquée, passage le 13, la facture est datée du 10.
  Un autre test couvre une coupure de plus de 2 mois. Contre-essai fait.
- **`-Step demo-vivante` sans conflit.** Verrou MySQL commun (`app/core/task_lock.py`) : les tâches
  sautent leur tour pendant la préparation ; si une tâche écrit depuis plus de 2 minutes, la
  préparation refuse sans rien toucher. Testé, y compris le cas d'une erreur en cours.
- **La sauvegarde** est écrite dans `deploy\sauvegardes` (ignoré par git, testé avec
  `git check-ignore`) par `mysqldump --result-file`. Seul son chemin est affiché, et 14 sauvegardes
  sont gardées. Testé.
- **6 mois simulés** (`tests/test_presentation.py`, tournées, activité et réserve d'Arnaud) : chaque
  jour, Arnaud a **au moins 2 factures à payer, dont au moins 1 en retard, et jamais plus de 6
  ouvertes**.
- **Jamais de « marquer comme payée »** : un test vérifie que le module d'activité ne pose aucun statut
  lui-même, et que tout passe par le prestataire.

## La répétition sur la base de développement (`elecpay_admin_dev`)

Jouée dans l'ordre de la démo publique, avec les vraies commandes : migration, relevé quotidien,
installation, « Préparer une présentation ».

1. **Installation** : **250 s**. 16 compteurs existants répartis sur A1 à A4 ; 250 abonnés et 301
   compteurs ajoutés (dont le 3e d'Arnaud) ; 2 475 reçus d'historique. **Relancée : rien de créé**
   (0 partout, « déjà fait »).
2. **« Préparer une présentation », deux fois de suite** :
   - Arnaud avait déjà 2 factures à payer, dont 1 en retard (90 391 FCFA) : **rien de créé, les
     deux fois** ;
   - j'ai ensuite **payé ses 2 factures par le vrai chemin du paiement simulé**, jusqu'au reçu, comme
     tu le feras pendant une présentation ;
   - **1re fois** : « Nouveau logement pour Arnaud : Logement 1 (0600-0001) (2 factures émises). Prêt :
     Arnaud a 2 factures à payer, dont 1 en retard (38 889 FCFA) » ;
   - **2e fois** : « Rien à créer : Arnaud avait déjà ce qu'il faut », avec le même état.
3. **Factures par statut, aujourd'hui** :

   | | Total | Payées | À payer | En retard |
   |---|---|---|---|---|
   | Toutes | 2 744 | 2 617 (95 %) | 48 (2 %) | 79 (3 %) |
   | **Émises ces 60 derniers jours** | **318** | **241 (76 %)** | **48 (15 %)** | **29 (9 %)** |

4. **Projection sur 30 jours** : relevé quotidien, activité et confirmation des paiements, dans une
   transaction **annulée à la fin**, donc rien n'a été gardé dans la base.
   - **Factures émises les jours de tournée** : 37 le 10/12, 37 le 17/12, 37 le 24/12, 42 le 03/01.
     Une tournée par semaine, comme prévu.
   - **Paiements par jour** : **5,8 réussis en moyenne, et 0,8 échec ou expiration**.
     - Les 3 premiers jours font du **rattrapage** : 35, 23, puis 13 paiements. Ce sont des factures
       d'historique dont la date de paiement prévue était déjà passée ; le rattrapage est étalé,
       jamais en rafale.
     - **Ensuite, environ 3 à 4 paiements réussis par jour.** C'est un peu moins que les « ~5 »
       annoncés : en décembre, une grande partie de l'historique est déjà payée.
   - **Dans 30 jours, factures émises ces 60 derniers jours** : 306, dont **66 % payées, 20 % à
     payer et 14 % en retard**. Le mélange voulu est bien là, avec un peu plus de factures payées
     qu'annoncé (55 / 20 / 25).
   - **Arnaud, chaque jour des 30 : au moins 2 factures à payer, dont au moins 1 en retard.**

## Tests

- **Backend** : 2 094 tests avant V2, plus ceux de V2 à V6 :

  | Fichier | Tests |
  |---|---|
  | `test_billing_routes.py` | 19 |
  | `test_living_demo.py` | 10 |
  | `test_demo_activity.py` | 13 |
  | `test_presentation.py` | 4 |
  | statistiques, scripts de déploiement | +11 |

  Tous verts dans la CI de chaque pull request et sur `main`, Ruff propre.
- **Back-office** : tests du tableau de bord mis à jour (titre et fenêtre de 60 jours) ; les 32
  parcours de bout en bout sont verts dans la CI.
- **Contre-essais** :
  - sans la règle de rattrapage, les 2 tests du PC éteint échouent ;
  - sans la protection d'Arnaud, le test voit une facture de sa réserve payée.
- Le test des 6 mois et les journées simulées prenaient d'abord 18 minutes. Je les ai allégés à
  3 minutes : moins de passages par jour, population réduite dans ces tests. La population complète
  est vérifiée par la répétition ci-dessus.

## Ce qu'il faut savoir

- **La première semaine**, l'activité rattrape les paiements d'historique en retard sur leur plan
  (35, 23, puis 13 paiements les 3 premiers jours), puis se stabilise.
- **Les tâches tournent seulement quand ta démo est lancée.** PC éteint : les factures de tournée
  sont rattrapées au retour, et les paiements manqués sont étalés sur les jours suivants.
- Le contrat de `/admin/stats` change (`recent_bills` remplace `latest_bills`). Seul le back-office
  l'utilise, et il est à jour : **Vercel se redéploie tout seul depuis `main`**.
- **Base de développement** : la répétition y a laissé la démo vivante installée, et un « Logement 1 »
  pour Arnaud. C'est sans effet sur la démo publique.

## Tes actions pour V7, une par une

Chaque action se fait dans **Windows PowerShell**, et tu me réponds « fait » avant de passer à la
suivante. Aucun secret n'est affiché.

1. **Récupérer la dernière version**, dans `C:\Users\makos\Documents\CODING\ElecPay` : `git pull`.
2. **Démarrer la démo** (raccourci « ElecPay — Démarrer la démo »). Elle applique la migration des
   tournées à `elecpay_public` ; attends le ✅.
3. **Sauvegarde**, dans `backend` : `.\deploy\public.ps1 -Step sauvegarde`. Tu dois voir « Sauvegarde :
   …\deploy\sauvegardes\elecpay_public-AAAAMMJJ-HHMM.sql ».
4. **Installer la démo vivante**, dans `backend` : `.\deploy\public.ps1 -Step demo-vivante`. Compte
   **environ 4 à 5 minutes**. Tu dois voir :
   - « Activité simulée permise » ;
   - les compteurs (16 répartis, 250 abonnés, 301 compteurs, 3e compteur d'Arnaud) ;
   - « Démo vivante installée en … s ».
5. **Relancer la démo** (« Arrêter », puis « Démarrer »), pour que les tâches lancent l'activité.
6. **Recréer les raccourcis**, dans `backend` : `.\deploy\creer-raccourcis.ps1`. Tu dois voir « ✅ Les
   trois raccourcis sont prêts ».
7. **Double-clic sur « ElecPay — Préparer une présentation »** : ✅ et « Arnaud a N factures à payer,
   dont M en retard ».
8. **Vérification ensemble**, dans l'application (compte d'Arnaud) et sur le back-office en ligne :
   tableau de bord, factures émises ces 60 derniers jours, transactions du jour.

Retour en arrière, si besoin : `.\deploy\public.ps1 -Step restaurer -Fichier deploy\sauvegardes\<la sauvegarde du point 3>`.
