# Mettre le back-office en ligne sur Vercel (A11)

Pour Loick : mise en ligne, vérification et redéploiement, sans aide. Le compte Vercel (offre
Hobby), relié à GitHub, existe déjà, et l'application Vercel est installée sur le dépôt.

## 1. Comment ça marche

```
navigateur ──► Vercel (back-office + relais /api/v1/*) ──► ngrok ──► API sur le PC (port 8000, base elecpay_public)
```

- Le navigateur ne parle **qu'à l'adresse Vercel**. Le relais, côté serveur, appelle l'API par
  ngrok. Le CORS de l'API n'a donc pas à connaître l'adresse Vercel, et les cookies de session
  sont posés sur l'adresse Vercel (`Secure`, `SameSite=Strict`).
- Le back-office en ligne vise **toujours l'API publique** (`https://omnivore-pardon-sixth.ngrok-free.dev`),
  jamais une base de développement.
- **Relais signé** : le relais envoie l'IP du navigateur avec un secret partagé. L'API la croit
  seulement avec le bon secret. Le journal montre alors la vraie IP, et chaque membre de l'équipe a
  ses propres limites.
- Réglages écrits dans [`vercel.json`](../vercel.json), testés dans `tool/vercel-config.test.ts` :
  - fonctions à **Paris** (`cdg1`) ;
  - **seule la branche `main` est déployée**, avec deux garde-fous : la règle par branche, et une
    commande qui annule toute autre construction ;
  - Node 24 (`package.json`).
- **Secrets** : saisis par Loick dans Vercel, jamais dans le dépôt, jamais transmis.

| Variable (Vercel, Production) | Valeur |
|---|---|
| `ELECPAY_API_URL` | `https://omnivore-pardon-sixth.ngrok-free.dev` (l'origine seule, sans `/api/v1`) |
| `ELECPAY_PROXY_SECRET` | le secret du relais, collé depuis le presse-papiers (étape 2.1), marqué **Sensitive** |

## 2. Mise en ligne (une seule fois)

### 2.1 Secret du relais (PowerShell, dossier `backend`)

```powershell
cd C:\Users\makos\Documents\CODING\ElecPay\backend
.\deploy\public.ps1 -Step secret-relais
```

Le secret est tiré au hasard et ajouté à `deploy\ngrok.env` (ignoré par git). Il n'est **jamais
affiché**, et il est copié dans le presse-papiers. Relancer ensuite la démo publique (raccourcis
« Arrêter » puis « Démarrer la démo »), puis vérifier :

```powershell
.\deploy\public.ps1 -Step config     # doit finir par « secret du relais : True »
```

### 2.2 Importer le projet dans Vercel

1. <https://vercel.com>, puis **Add New… → Project**.
2. Dans la liste des dépôts, **Import** à côté de `Elecpay`.
3. Écran **Configure Project** :
   - **Project Name** : `elecpay-alpha` (nom retenu le 02/12/2026 ; adresse
     <https://elecpay-alpha.vercel.app>) ;
   - **Framework Preset** : Next.js (détecté seul) ;
   - **Root Directory** : **Edit**, choisir `frontend/admin`, puis **Continue** ;
   - **Build and Output Settings** : ne rien changer ;
   - **Environment Variables** : ajouter les deux variables du tableau ci-dessus. Pour le secret,
     coller avec `Ctrl+V`, sans le regarder.
4. **Deploy**. Attendre « Congratulations » et noter l'adresse (`https://elecpay-admin….vercel.app`).
5. Copier n'importe quel autre texte pour retirer le secret du presse-papiers.

### 2.3 Après le premier déploiement

- **Settings → Environment Variables** : `ELECPAY_PROXY_SECRET` en **Sensitive**, seulement pour
  **Production** ; `ELECPAY_API_URL` seulement pour **Production**. Une variable existante ne peut
  pas devenir Sensitive : la supprimer, relancer l'étape 2.1 (secret recopié, inchangé), la recréer
  Sensitive (clé tapée au clavier, valeur collée), puis **Redeploy**.
- **Settings → Git** : **Production Branch** = `main`.

## 3. Vérifier (après chaque mise en ligne)

1. L'adresse Vercel affiche la page de connexion avec le badge « Mode démo ». Aucune page
   d'avertissement de ngrok n'apparaît.
2. Connexion admin : téléphone, mot de passe, puis code à 6 chiffres. Le tableau de bord s'affiche.
3. Une liste (Utilisateurs) et une fiche s'ouvrent.
4. **Journal d'activité** : la connexion porte **ta** vraie IP, pas une adresse de Vercel.
5. Dans les outils du navigateur (F12 → Application → Cookies) : `elecpay_access`,
   `elecpay_refresh` et `elecpay_csrf`, sur l'adresse Vercel, en `Secure` et `Strict`.
6. PC éteint, ou démo arrêtée : le back-office affiche « L'API ElecPay ne répond pas », jamais une
   page cassée.

## 4. Redéployer

- **Automatique** : chaque `git push` sur `main` redéploie le back-office. Les autres branches ne
  sont jamais déployées.
- **À la main** : **Deployments**, `⋯` sur le dernier déploiement, puis **Redeploy**.
- **Variable changée** dans Vercel : elle ne compte qu'après un **Redeploy**.
- **Changer le secret du relais** :
  1. retirer la ligne `PROXY_SECRET=…` de `backend\deploy\ngrok.env`, sans l'afficher ;
  2. relancer l'étape 2.1 ;
  3. recoller le secret dans Vercel ;
  4. **Redeploy**, puis relancer la démo.

## 5. Problèmes fréquents

| Ce qu'on voit | Cause, et que faire |
|---|---|
| « Le back-office est mal configuré » | `ELECPAY_API_URL` manquante ou fausse, ou `ELECPAY_PROXY_SECRET` de moins de 32 caractères : corriger dans Vercel, puis **Redeploy** |
| « L'API ElecPay ne répond pas » | démo arrêtée ou PC éteint : lancer « Démarrer la démo » |
| Le journal montre une IP de Vercel | secrets différents entre Vercel et `ngrok.env`, ou démo pas relancée : refaire 2.1, recoller, **Redeploy**, relancer la démo |
| Un déploiement d'une autre branche que `main` | ne doit pas arriver (`vercel.json`) : le supprimer (**Deployments**, `⋯`, **Delete**) et me le signaler |

## 6. Offre gratuite de Vercel (DA11.2)

L'offre **Hobby** est réservée à un usage personnel et **non commercial** : elle convient pour la
démonstration et la soutenance. Avant le premier client, passer à l'offre **Pro**, ou à un autre
hébergeur. Un domaine personnalisé (par exemple `admin.elecpay.cg`) pourra alors remplacer
l'adresse `vercel.app`.
