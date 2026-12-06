# Rapport — Démo vivante, V7 : application sur la base publique (06/12/2026)

**V7 est terminée : la démo publique vit.** Tu as fait toutes les actions toi-même. Je n'ai rien lu ni
modifié dans `elecpay_public`, et aucun secret n'a été affiché.

## Ce que tu as fait, et ce que tu as vu

| Action | Résultat |
|---|---|
| Sauvegarde **avant** tout le reste (bonne idée) | `elecpay_public-20261206-0238.sql`, dans `deploy\sauvegardes` (ignoré par git) |
| Arrêter, `git pull`, Démarrer | déjà à jour ; démo démarrée ✅ (migration des tournées appliquée) |
| `-Step demo-vivante` | **167 s** : 22 compteurs répartis sur A1–A4, 250 abonnés, 301 compteurs, 3e compteur d'Arnaud, 2 475 reçus |
| Relancer la démo, créer les raccourcis | ✅, trois raccourcis sur le Bureau |
| « Préparer une présentation » | **Logement 1 (0600-0001)** créé ; Arnaud : **3 factures à payer, dont 1 en retard (59 042 FCFA)** |
| Back-office en ligne | **324 factures sur 60 jours** (242 payées, 49 à payer, 33 en retard), 132 impayées, 151 paiements sur 30 jours, transactions réussies et échouées visibles |

Ta base publique avait **22 compteurs existants**, contre 16 dans la base de développement, parce
qu'elle a vécu depuis M1 (compteurs ajoutés dans l'application). L'installation les a tous répartis
sur les tournées A1 à A4, comme prévu.

## Tes deux questions

### 1. La pastille Compteurs affiche 21 anomalies sur 30 jours : est-ce voulu ?

**C'est la conséquence attendue du réglage actuel, mais ce n'est pas réaliste.**

- Le simulateur de relevés donne à chaque compteur une chance sur 333 par jour d'avoir un index lu
  en baisse (`anomaly_probability = 0,003`), soit environ une anomalie par compteur et par an.
- Avec 16 compteurs, cela faisait environ 1 anomalie par mois. Avec plus de 300 compteurs, c'est
  environ 20 à 25 par mois. Dans la base de développement : **18 sur 30 jours, sur 18 compteurs
  différents de la population de fond**.
- En réalité, une équipe en traiterait la plupart dans la semaine. Ici, personne ne les traite, donc
  la pastille les montre toutes.

**Correction faite avec ton accord** (pull request n° 13 ; détails plus bas, section « Correction des
anomalies ») :
- **Seulement pour les relevés futurs** produits par le relevé quotidien, la probabilité passe à
  **0,0005 par jour** (environ une anomalie tous les 5 à 6 ans par compteur). Le réglage serait
  propre au relevé quotidien : l'historique, le jeu de démo et leurs tests ne bougent pas.
- **Les relevés existants ne sont pas touchés**, comme tu le demandes. Les 21 anomalies actuelles
  sortent de la fenêtre de 30 jours d'ici un mois.
- **Après un mois, la pastille montrerait environ 4 à 5 anomalies**, assez pour montrer « Demander un
  relevé de contrôle » et « Classer sans suite » pendant une présentation.
- Tests prévus :
  - sur 317 compteurs et 30 jours simulés, entre 2 et 10 anomalies ;
  - les relevés existants sont identiques avant et après ;
  - contre-essai.

Une autre solution, rejetée : faire « traiter » les anomalies par un membre simulé de l'équipe. Cela
modifierait le statut de relevés existants, ce que tu ne veux pas.

### 2. Les accents dans PowerShell (« dÚmo », « tÔches ») : corrigé

- **Cause** : quand sa sortie part vers PowerShell, Python écrit dans l'encodage de Windows (cp1252),
  et PowerShell 5.1 la relit dans un autre encodage. D'où « Ú » à la place de « é ».
- **Correction** : `public.ps1` règle maintenant `PYTHONIOENCODING=utf-8` et la sortie de PowerShell en
  UTF-8. C'est valable pour toutes les étapes, donc aussi `demo-vivante`, `presentation` et le
  raccourci « Préparer une présentation ».
- **Vérifié** : la même ligne donnait « T�ches de la d�mo » avant, et « Tâches de la démo » après.
- **Test** : le test de l'étape `secret-relais` exige maintenant le texte accentué complet (« non
  affiché », « existe déjà »). Avant, il avait dû être assoupli à cause de ce même défaut. Un test
  vérifie aussi les deux réglages.
- **Pour en profiter** : rien à relancer. La correction s'applique au prochain lancement d'une étape
  ou d'un raccourci, après ton `git pull`.

## Tests

- Scripts de déploiement : 56 tests, tous réussis (1 de plus).
- La CI `Backend` est verte sur la pull request, puis sur `main`.

## Ce qui reste

- **Ta décision sur les anomalies** : « Accord anomalies » pour la correction proposée, ou la garder
  telle quelle.
- Essai NVDA complet (points 2 à 7), toujours à faire plus tard.
- Avant de vendre : offre Pro de Vercel, domaine personnalisé, double authentification obligatoire
  aussi pour le support.

## Correction des anomalies (faite après ton accord)

- `app/simulators/daily.py` : `DAILY_ANOMALY_PROBABILITY = 0.0005`. Seuls les relevés que le relevé
  quotidien **ajoute** l'utilisent. L'historique (jeu de démo, population) garde la probabilité de
  son profil, et **les relevés existants ne sont jamais touchés**.
- Mesuré sur 320 compteurs et 8 mois : **5,4 anomalies par mois en moyenne**. Un mois varie de 2 à 12,
  au hasard.
- Tests : `tests/test_daily_anomalies.py`.
  - Moyenne entre 3 et 7 par mois.
  - **Contre-essai** : avec l'ancienne probabilité, la même mesure dépasse 15.
  - Relevés existants identiques après 39 passages du relevé quotidien.
  - Le relevé quotidien utilise bien sa propre probabilité.
- Contre-essai sur le code : sans le réglage, le test des anomalies forcées échoue.
- `tests/test_daily_tick.py` : le test qui force des anomalies règle maintenant cette probabilité du
  relevé quotidien. Son intention est la même.
- **Après ton `git pull`, relance la démo** (« Arrêter » puis « Démarrer ») : les tâches chargent le
  code au démarrage. La pastille descend ensuite d'elle-même en un mois, à mesure que les anomalies
  actuelles sortent de la fenêtre de 30 jours.
