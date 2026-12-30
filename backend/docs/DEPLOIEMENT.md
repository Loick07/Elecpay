# Déploiement de l'API ElecPay

Pour la personne qui met l'API en ligne. L'API est une image Docker (`backend/Dockerfile`)
reliée à une base MySQL 8, derrière un proxy HTTPS (répartiteur de l'hébergeur, Nginx, Caddy…).
Le contrat d'API à jour est `backend/openapi.json`.

## 1. Construire l'image

```bash
cd backend
docker build -t elecpay-api:<version> .
```

L'image ne contient **aucun secret** (`.env` exclu par `.dockerignore`), ni les tests. Elle tourne
sous l'utilisateur `elecpay` (jamais root), sans l'en-tête `server`, avec un contrôle de santé
sur `GET /api/v1/health` (200 si l'API et la base répondent, 503 sinon).

## 2. Configuration (variables d'environnement)

En production, l'API **refuse de démarrer** si un réglage de sécurité manque ou est faible.

| Variable | Production | Rôle |
|---|---|---|
| `APP_ENV` | `production` | active les contrôles de sécurité ci-dessous |
| `DATABASE_URL` | obligatoire | `mysql+pymysql://utilisateur:motdepasse@hote:3306/elecpay` |
| `JWT_SECRET` | ≥ 32 caractères aléatoires | signe les jetons de connexion |
| `TWO_FACTOR_KEY` | ≥ 32 caractères, ≠ `JWT_SECRET` | chiffre les secrets de double authentification |
| `PAYMENT_WEBHOOK_SECRET` | ≥ 32 caractères | vérifie la signature des webhooks des opérateurs |
| `RECEIPT_VERIFY_URL` | en `https://` | adresse imprimée dans le QR code des reçus |
| `CORS_ORIGINS` | origines en `https://` | seulement pour un site qui appellerait l'API **depuis le navigateur** ; inutile pour le back-office Next.js, dont le relais appelle l'API côté serveur |
| `AUTH_COOKIE_SECURE` | `true` (imposé) | cookies du back-office seulement en HTTPS |
| `TEAM_2FA_REQUIRED` | `true` (imposé) | double authentification obligatoire pour admin et super admin |
| `TRUSTED_PROXIES` | IP / réseau du proxy | seulement derrière eux, l'IP réelle est lue dans `X-Forwarded-For` |
| `PROXY_SECRET` | ≥ 32 caractères, facultatif | relais signé du back-office (Vercel) : l'IP du navigateur n'est crue qu'avec ce secret (section 7.7) |
| `RATE_LIMIT_PER_MINUTE` | `300` | requêtes par IP et par minute (0 = aucune limite) |
| `LOG_FORMAT` | `json` (par défaut en production) | journaux sur la sortie standard, une ligne JSON par événement |
| `LOG_LEVEL` | `INFO` | `DEBUG`, `INFO`, `WARNING`, `ERROR` |
| `PAYMENT_PROVIDER`, `BILLING_SOURCE` | `simulated` aujourd'hui | MTN, Airtel et E²C se brancheront ici |
| `DEMO_MODE` | `true` tant qu'un simulateur est actif (imposé) | badge « mode démo », mention sur les reçus |

Autres réglages (valeurs par défaut correctes) : `ACCESS_TOKEN_MINUTES` (15),
`REFRESH_TOKEN_DAYS` (30), `PAYMENT_TIMEOUT_MINUTES` (10), `BILLING_PERIOD_MONTHS` (2),
`BILL_ISSUE_DELAY_DAYS` (3), `BILL_DUE_DELAY_DAYS` (15). Modèle complet : `backend/.env.example`.

Générer un secret :

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Chaque secret est **différent** et conservé dans le coffre de l'hébergeur, jamais dans le dépôt.
Changer `TWO_FACTOR_KEY` rend les secrets de 2FA illisibles : chaque membre devra la réactiver
(réinitialisation par un super admin).

## 3. Base de données et migrations

Avant **chaque** mise en service d'une nouvelle version (même image) :

```bash
docker run --rm --env-file .env.production elecpay-api:<version> alembic upgrade head
```

La base doit autoriser les triggers (`log_bin_trust_function_creators=1`) : les garde-fous métier
(facture jamais supprimée, paiement terminé figé, journal intouchable…) en dépendent.
**Jamais** `scripts.reset_db` en production (il le refuse). `scripts.seed` ne sert qu'au serveur de
**démonstration** (section 7) : en production, il exige `DEMO_MODE=true` et un `DEMO_SEED_PASSWORD`
choisi sur le serveur (jamais `Demo2026!`), et tire au hasard le secret 2FA de chaque membre de l'équipe.

## 4. Lancer l'API

```bash
docker run -d --name elecpay-api --env-file .env.production -p 8000:8000 elecpay-api:<version>
```

Derrière le proxy HTTPS, renseigner `TRUSTED_PROXIES` avec l'adresse du proxy. Sans cela, l'API
voit l'IP du proxy pour tout le monde (limites et journal faussés) ; avec une valeur trop large,
un client pourrait choisir son IP. Une seule instance pour l'instant : les compteurs de limites
sont en mémoire du processus (plusieurs instances : prévoir une mémoire partagée).

## 5. Tâches planifiées

Chaque tâche se lance avec la même image et la même configuration
(`docker run --rm --env-file .env.production elecpay-api:<version> python -m scripts.<tâche>`).
Toutes sont **idempotentes** : relancées ou superposées, elles ne font jamais deux fois la même chose.

| Tâche | Fréquence | Rôle |
|---|---|---|
| `check_pending_payments` | toutes les minutes | fait le point sur les paiements en attente (état chez l'opérateur, expiration après 10 min sans code PIN) |
| `send_emails` | toutes les minutes | envoie les récapitulatifs de paiement (reçu PDF joint), retente en cas de panne |
| `send_announcements` | toutes les minutes | envoie les annonces programmées par l'équipe |
| `daily_alerts` | chaque matin (ex. 6 h, heure de Brazzaville) | passage en retard, rappels d'échéance et de retard, consommation inhabituelle |

`daily_tick` (relevés simulés) ne sert **qu'en démonstration** : en production, il exige des sources
simulées et `DEMO_MODE=true` (refusé dès qu'E²C est branché).

## 6. Vérifier après la mise en ligne

- `GET https://<api>/api/v1/health` → `{"status": "ok", "database": "ok", ...}` ;
- `GET https://<api>/docs` → la documentation interactive s'affiche ;
- connexion au back-office avec un compte de l'équipe : la double authentification est demandée ;
- les journaux (sortie standard du conteneur) sont en JSON, sans numéro de téléphone ni jeton ;
  chaque réponse porte `X-Request-ID`, à demander à un utilisateur qui signale un problème.

## 7. Démonstration en ligne depuis le PC, avec ngrok (étape M1)

Pour Loick : l'API tourne **sur ce PC** (Windows, Docker), et **ngrok** la rend joignable en HTTPS à
l'adresse fixe **`https://omnivore-pardon-sixth.ngrok-free.dev`**. C'est l'adresse que l'APK livré
appelle (`frontend/mobile/docs/LIVRAISON.md`). Toutes les commandes se lancent dans PowerShell,
**depuis `backend/`**, avec Docker Desktop démarré.

**Sécurité, en résumé :**
- une base **dédiée**, `elecpay_public`, avec son propre utilisateur MySQL. Les bases `elecpay`,
  `elecpay_test` et `elecpay_e2e` ne sont jamais touchées. MySQL n'écoute que ce PC
  (`127.0.0.1:3307`), et ngrok n'expose **que** l'API (port 8000) ;
- les secrets sont tirés au hasard **sur ce PC** et écrits dans `deploy\ngrok.env`, qui est ignoré
  par git et n'est jamais affiché ni envoyé ;
- l'API tourne en **production** (`APP_ENV=production`), donc avec tous ses garde-fous : secrets
  forts, cookies sécurisés, CORS en https, 2FA de l'équipe obligatoire. Les données restent
  simulées : `DEMO_MODE=true`, badge « Mode démo » ;
- les comptes de démo ont un **mot de passe secret** (`DEMO_SEED_PASSWORD`), jamais `Demo2026!`.
  Les admins ont chacun un **secret 2FA tiré au hasard**.

### 7.1 Préparer (une seule fois)

1. **Base et secrets** :

   ```powershell
   .\deploy\public.ps1 -Step preparer
   ```

   Le script crée la base `elecpay_public` et son utilisateur, puis écrit `deploy\ngrok.env`. Il ne
   change rien si ce fichier existe déjà.
2. **Vérifier la configuration** (rien n'est modifié) :

   ```powershell
   .\deploy\public.ps1 -Step config
   ```

   La sortie attendue : `Configuration valide : production https://omnivore-pardon-sixth.ngrok-free.dev/api/v1/receipts/verify …`.
3. **Créer les tables** :

   ```powershell
   .\deploy\public.ps1 -Step migrer
   ```

4. **Créer les comptes de démo** :

   ```powershell
   .\deploy\public.ps1 -Step seed
   ```

   - Le **mot de passe** des comptes est la valeur `DEMO_SEED_PASSWORD` de `deploy\ngrok.env`.
     Ouvre ce fichier avec le Bloc-notes pour la lire, et ne la recopie nulle part ailleurs.
   - La **double authentification** de l'admin et du super admin est déjà active, avec un secret
     **différent pour chacun**. Les secrets sont affichés **une seule fois**, à la fin du seed :
     ajoute-les **tout de suite** dans ton application d'authentification (Google Authenticator…),
     avec le secret ou le lien en QR code.
   - Perdus ? Un super admin réinitialise la 2FA du compte depuis le back-office.

### 7.2 Installer ngrok et ajouter l'authtoken (par Loick, une seule fois)

**L'authtoken ngrok est un secret : tu l'ajoutes toi-même. Il ne va ni dans le dépôt, ni dans un
fichier du projet, ni dans une conversation.**

1. Installer ngrok, au choix :
   - **Microsoft Store** : chercher « ngrok », puis Installer ;
   - **WinGet**, dans PowerShell :

     ```powershell
     winget install ngrok -s msstore
     ```

   Vérifier dans une **nouvelle** fenêtre PowerShell : `ngrok version`.
2. Sur `https://dashboard.ngrok.com`, avec ton compte, ouvre « Your Authtoken » et copie-le.
3. Dans PowerShell :

   ```powershell
   ngrok config add-authtoken <ton authtoken>
   ```

   ngrok l'enregistre dans **son propre** fichier de configuration, dans ton profil Windows, hors du
   dépôt.

### 7.3 Mettre en ligne (à chaque fois)

**Le plus simple : le raccourci « ElecPay — Démarrer la démo »** (section 7.6) fait tout ce qui suit
en un double-clic. À la main :

Ouvre **trois fenêtres** PowerShell et laisse-les ouvertes :

1. **L'API**, depuis `backend/` :

   ```powershell
   .\deploy\public.ps1 -Step api
   ```

2. **Les tâches planifiées**, depuis `backend/` : paiements en attente, e-mails et annonces chaque
   minute ; chaque jour à partir de 6 h, relevés simulés puis alertes.

   ```powershell
   .\deploy\public.ps1 -Step taches
   ```

3. **ngrok** :

   ```powershell
   ngrok http 8000 --url=omnivore-pardon-sixth.ngrok-free.dev
   ```

   Avec une ancienne version de ngrok, l'option s'appelle `--domain=` au lieu de `--url=`. N'ajoute
   pas d'autre option : ngrok transmet lui-même l'IP réelle du visiteur, et l'API ne la croit que
   venant de ce PC (`TRUSTED_PROXIES`).

Puis **vérifier**, dans une quatrième fenêtre depuis `backend/` :

```powershell
.\deploy\public.ps1 -Step verifier
```

Le résultat attendu : deux lignes `{"status":"ok","database":"ok","demo_mode":true}`, l'une en local,
l'autre par ngrok.

Dans un navigateur, `https://omnivore-pardon-sixth.ngrok-free.dev/api/v1/health` affiche d'abord la
**page d'avertissement de ngrok** (offre gratuite) : clique sur « Visit Site ». L'application, elle,
n'est pas un navigateur et ne voit pas cette page.

**Arrêter** : `Ctrl+C` dans les trois fenêtres. **Relancer plus tard** : seulement les étapes de 7.3.
Pense à arrêter ngrok quand la démonstration ne sert pas.

### 7.4 Sauvegarder et restaurer

- **Sauvegarder** (par exemple chaque jour) :

  ```powershell
  .\deploy\public.ps1 -Step sauvegarde
  ```

  La copie va dans `deploy\sauvegardes\`, ignoré par git. Les **14 plus récentes** sont gardées.
- **Restaurer** : arrête d'abord l'API et les tâches, puis :

  ```powershell
  .\deploy\public.ps1 -Step restaurer -Fichier deploy\sauvegardes\<fichier>.sql
  ```

  Le script demande de taper `RESTAURER` pour confirmer. Seules les sauvegardes de
  `elecpay_public` sont acceptées.
- **Nouvelle version de l'API** : `git pull`, puis `.\deploy\public.ps1 -Step migrer`, puis relancer
  l'API.

### 7.5 Limites de l'offre gratuite de ngrok

- L'API n'est joignable que si **le PC est allumé**, avec l'API et ngrok lancés.
- Les navigateurs voient la page d'avertissement de ngrok une première fois. C'est le cas du lien du
  **QR code d'un reçu**, ouvert depuis un téléphone.
- ngrok fixe des quotas mensuels (requêtes, données) : largement suffisants pour une démonstration.
- Pour une API joignable jour et nuit, il faudra plus tard une machine en ligne (par exemple
  Oracle Cloud), avec la même image Docker (sections 1 à 6).

### 7.6 Démarrer et arrêter la démo en un double-clic

Trois scripts dans `backend/deploy/` font les étapes de 7.3 sans rien taper.

**Une seule fois** : créer les deux raccourcis sur le Bureau, depuis `backend/` :

```powershell
.\deploy\creer-raccourcis.ps1
```

**« ElecPay — Démarrer la démo »** (`demarrer-demo.ps1`). Une fenêtre montre chaque étape :

1. Docker Desktop : lancé s'il ne tourne pas (3 min au plus), puis attente de MySQL (2 min au plus) ;
2. `.\deploy\public.ps1 -Step migrer` : base `elecpay_public` seulement, jamais une autre ;
3. **refus** si le port 8000 est déjà pris, avec le programme en cause. C'est le cas d'une API lancée à
   la main : arrête-la d'abord avec `Ctrl+C`. Si la démo tourne déjà, le script le dit aussi ;
4. trois fenêtres titrées s'ouvrent : **« ElecPay — API »**, **« ElecPay — Tâches »** et
   **« ElecPay — ngrok »** (`ngrok http 8000 --url=omnivore-pardon-sixth.ngrok-free.dev`) ;
5. **pas de mise en veille du PC** tant que ces fenêtres sont ouvertes. L'écran peut s'éteindre, et
   fermer le capot d'un portable suit toujours ton réglage de Windows ;
6. attente de l'API, puis `.\deploy\public.ps1 -Step verifier` : le résumé dit **✅ La démo tourne**
   ou **❌**, avec la cause en français (Docker, MySQL, port pris, API, ngrok…).

La fenêtre du résumé attend `Entrée` pour se fermer. Laisse les trois autres ouvertes.

**« ElecPay — Arrêter la démo »** (`arreter-demo.ps1`) ferme les trois fenêtres et ce qu'elles ont
lancé : l'API, les tâches et ngrok. La mise en veille redevient normale, puisque seules ces fenêtres
l'empêchaient. Docker et MySQL restent lancés. Un programme lancé à la main n'est jamais touché ; s'il
occupe encore le port 8000, le résumé le dit.

Sécurité :

- **aucun secret n'est affiché** : ni le contenu de `deploy\ngrok.env`, ni l'authtoken de ngrok, qui
  reste dans la configuration de ngrok ;
- une seule base est touchée, `elecpay_public`, par les garde-fous de `public.ps1` ;
- `deploy\.etat-demo.json` garde seulement les numéros des trois fenêtres, sans aucun secret. Il est
  ignoré par git.

**Option, non activée : démarrer la démo avec Windows.** Rien ne le fait automatiquement. Si tu le
veux un jour, copie le raccourci « ElecPay — Démarrer la démo » dans le dossier de démarrage
(`Win+R`, puis `shell:startup`) ; pour l'annuler, retire-le de ce dossier. Attention : la démo serait
alors en ligne dès que le PC s'allume.

### 7.7 Back-office sur Vercel : secret du relais signé (A11)

Le back-office en ligne (Vercel) n'appelle jamais l'API depuis le navigateur : son relais
(`/api/v1/*`, côté serveur) le fait. Rien à changer dans `CORS_ORIGINS` ni dans `TRUSTED_PROXIES`.

Sans précaution, l'API prendrait l'adresse de **Vercel** pour celle de chaque membre de l'équipe
(journal faussé, limites partagées). Le relais envoie donc l'IP du navigateur dans
`X-ElecPay-Client-IP`, avec un secret partagé dans `X-ElecPay-Relay-Secret` ; l'API ne la croit
qu'avec le bon secret (`app/core/request_context.py`, tests `tests/test_relay_ip.py`).

Une seule fois, depuis `backend/` :

```powershell
.\deploy\public.ps1 -Step secret-relais
```

- le secret est tiré au hasard, ajouté à `deploy\ngrok.env` (`PROXY_SECRET`, ignoré par git) et
  **jamais affiché** ; relancer l'étape ne le change pas (il est seulement recopié) ;
- il est copié dans le presse-papiers : le coller dans Vercel, variable **`ELECPAY_PROXY_SECRET`**
  (Settings → Environment Variables), puis copier un autre texte pour l'effacer ;
- relancer la démo publique (Arrêter puis Démarrer) pour que l'API le prenne en compte ;
  `.\deploy\public.ps1 -Step config` affiche alors « secret du relais : True ».

Changer le secret : retirer la ligne `PROXY_SECRET=…` de `deploy\ngrok.env` (sans l'afficher),
relancer l'étape, recoller dans Vercel, redéployer le back-office et relancer la démo.

### 7.8 Démo vivante et « Préparer une présentation »

**Ce que c'est.** La démo publique « vit » : des factures sortent chaque semaine et des clients paient
chaque jour.
- **Tournées de facturation** : 8 tournées (2 cycles × émission le 3, 10, 17 ou 24 du mois),
  détaillées dans `FACTURES.md`. Une tournée manquée parce que le PC était éteint est émise au
  passage suivant, avec sa date prévue.
- **Population de fond** : ~250 abonnés fictifs et ~300 compteurs.
- **Activité de paiement simulée** : `scripts.demo_activity`, chaque minute dans les tâches. Elle
  passe toujours par le prestataire simulé, puis `check_pending_payments` et
  `apply_provider_update`.
- **Compte de présentation, Arnaud Mavoungou** (`DEMO_PROTECTED_PHONES`) : le simulateur ne touche
  jamais à ses 2 factures ouvertes les plus récentes, ni à sa plus récente en retard.

**Une fois, sans `reset_db`**, depuis `backend/`, la démo lancée :

1. `.\deploy\public.ps1 -Step sauvegarde` : le filet de sécurité. Il crée une copie dans
   `deploy\sauvegardes` (dossier ignoré par git, jamais affiché).
2. `.\deploy\public.ps1 -Step demo-vivante`. Cette étape :
   - permet l'activité (`DEMO_ACTIVITY=true`) ;
   - répartit les compteurs existants sur les tournées A1 à A4 ;
   - ajoute la population de fond et le 3e compteur d'Arnaud.

   Elle ne supprime ni ne modifie aucune facture, et relancée, elle ne refait rien. Les tâches de la
   démo sont en pause pendant l'installation (verrou MySQL commun). Si elles écrivent depuis plus de
   2 minutes, l'étape refuse sans rien toucher.
3. « Arrêter la démo » puis « Démarrer la démo », pour que les tâches lancent l'activité.

**Avant chaque présentation** : raccourci **« ElecPay — Préparer une présentation »**
(`preparer-presentation.ps1`, créé par `creer-raccourcis.ps1`), ou
`.\deploy\public.ps1 -Step presentation`.
- Arnaud a alors au moins 2 factures à payer, dont 1 en retard.
- Sinon, un nouveau logement est créé dans le foyer « Logements en location ». Il reçoit exactement
  2 factures émises par `generate_bill` à leurs dates prévues : une en retard, une à payer.
- L'outil est relançable sans limite : il ne crée rien si tout est déjà prêt.

**Retour en arrière** : `.\deploy\public.ps1 -Step restaurer -Fichier deploy\sauvegardes\<fichier>.sql`
(section 7.4).

### 7.9 Transférer la démo vers un nouveau PC

**Jamais deux PC en ligne en même temps** : ils partagent la même adresse ngrok, et leurs données ne se
rejoignent pas.

1. **Exporter, sur l'ancien PC** : « Arrêter la démo », puis, depuis le dossier ElecPay :

   ```powershell
   New-Item -ItemType Directory -Force transfert
   foreach ($b in 'elecpay_public', 'elecpay') {
     docker exec elecpay-mysql sh -c "MYSQL_PWD=`$MYSQL_ROOT_PASSWORD mysqldump -uroot --single-transaction --routines --triggers --databases $b --result-file=/tmp/$b.sql"
     docker cp "elecpay-mysql:/tmp/$b.sql" "transfert\$b.sql"
     docker exec elecpay-mysql rm -f "/tmp/$b.sql"
   }
   ```

   Chaque fichier doit se terminer par `-- Dump completed`.
2. **Copier tout le dossier ElecPay** par clé USB ou disque. Un `git clone` ne suffit pas :
   `transfert/`, `deploy\ngrok.env` et `.env` sont ignorés par git. Ils contiennent les comptes et les
   secrets : jamais par e-mail ni messagerie.
3. **Préparer le nouveau PC** : Python 3.14, Docker Desktop, ngrok et son authtoken (7.2). Recréer
   `.venv` (`backend/README.md`), car celui de l'ancien PC n'y fonctionne pas. Puis, depuis le dossier
   ElecPay, `docker compose up -d`, et attendre que `elecpay-mysql` soit « healthy ».
4. **Importer**, depuis le dossier ElecPay, seulement sur un PC où ces bases sont vides (les tables
   existantes seraient remplacées) :

   ```powershell
   foreach ($b in 'elecpay_public', 'elecpay') {
     docker cp "transfert\$b.sql" "elecpay-mysql:/tmp/$b.sql"
     docker exec elecpay-mysql sh -c "MYSQL_PWD=`$MYSQL_ROOT_PASSWORD mysql -uroot < /tmp/$b.sql"
     docker exec elecpay-mysql rm -f "/tmp/$b.sql"
   }
   ```

5. **Recréer l'utilisateur MySQL de la démo**, depuis `backend/` : l'export contient la base, pas
   l'utilisateur.

   ```powershell
   .\deploy\public.ps1 -Step utilisateur-mysql
   ```

   L'étape reprend le mot de passe déjà présent dans `deploy\ngrok.env`, sans l'afficher, et refuse si
   la base n'est pas importée. Elle est relançable. Ne pas effacer `ngrok.env` pour relancer
   `preparer` : une nouvelle `TWO_FACTOR_KEY` rendrait illisible la double authentification de l'équipe.
6. **Terminer**, depuis `backend/` : `.\deploy\public.ps1 -Step migrer`, puis
   `.\deploy\creer-raccourcis.ps1` (les raccourcis contiennent le chemin du projet), puis
   « ElecPay — Démarrer la démo ».
7. Une fois la démo vérifiée, supprimer `transfert/` sur les deux PC.
