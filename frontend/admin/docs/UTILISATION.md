# Guide d'utilisation du back-office ElecPay

Pour les membres de l'équipe ElecPay (support, admin, super admin). Le back-office sert à suivre les
clients, les compteurs, les factures et les paiements Mobile Money. Il sert aussi à prévenir les clients
par annonce, et à garder la trace de chaque action sensible.

> **Mode démo.** Tant que le badge « Mode démo » est affiché, toutes les données sont simulées : relevés,
> factures, paiements MTN MoMo et Airtel Money. Aucun encaissement ni débit n'est réel.

## 1. Se connecter

1. Ouvrir le back-office, saisir son **numéro de téléphone** et son **mot de passe**.
2. **Admin et super admin** : saisir ensuite le **code à 6 chiffres** de l'application
   d'authentification (Google Authenticator, Microsoft Authenticator…). Sans téléphone, utiliser un
   **code de secours** : chacun ne sert qu'une fois.
3. Première connexion d'un membre invité, ou mot de passe oublié : « Mot de passe oublié ou première
   connexion ? ». Un code arrive par SMS (en démo, il est affiché à l'écran).

La session se ferme après **30 minutes sans activité**, avec un avertissement une minute avant.
« Se déconnecter », en bas du menu, ferme aussi les autres onglets ouverts.

## 2. Qui peut faire quoi

Le serveur décide. Le back-office n'affiche que les boutons permis à votre rôle.

| Action | Support | Admin | Super admin |
|---|---|---|---|
| Consulter clients, compteurs, factures, transactions, annonces, tarifs | Oui | Oui | Oui |
| Consulter le journal d'activité | — | Oui | Oui |
| Désactiver ou réactiver un compte client, envoyer un code de réinitialisation | — | Oui | Oui |
| Annuler ou réémettre une facture | — | Oui | Oui |
| Relancer la vérification d'un paiement, ouvrir ou clore un litige | — | Oui | Oui |
| Traiter une anomalie de relevé | — | Oui | Oui |
| Envoyer ou programmer une annonce, couper une alerte automatique | — | Oui | Oui |
| Inviter un membre, changer un rôle, réinitialiser sa double authentification | — | — | Oui |
| Programmer un nouveau tarif | — | — | Oui |
| Marquer un paiement comme réussi | **Jamais** | **Jamais** | **Jamais** |

## 3. Les écrans

- **Tableau de bord** (accueil). Il montre :
  - les 4 chiffres du mois ;
  - les encaissements des 30 derniers jours (« Voir les montants jour par jour » les donne en texte) ;
  - les factures par statut ;
  - **« À surveiller »** : chaque point ouvre directement l'écran où agir ;
  - les dernières actions de l'équipe.
- **Utilisateurs**. Recherche par nom ou numéro (3 chiffres au moins) et filtres. La fiche d'un client
  montre ses foyers et compteurs, ses paiements, ses sessions et le journal de son compte. **Désactiver**
  demande un motif et ferme toutes ses sessions.
- **Compteurs**. Relevés du jour et anomalies (index en baisse, relevé manquant). Une anomalie se traite
  de deux façons, toutes deux inscrites au journal :
  - « **Demander un relevé de contrôle** » ;
  - « **Classer sans suite** », avec une note obligatoire.

  Un relevé n'est jamais modifié.
- **Factures**. Totaux du mois, filtres, export CSV, PDF de chaque facture. Une facture n'est **jamais
  supprimée**. On peut l'**annuler** avec un motif d'au moins 10 caractères, mais pas si elle est payée
  ou en cours de paiement. Elle peut ensuite être **réémise**. Aucun montant ne se modifie à la main.
- **Transactions**. Paiements du jour, filtres (dont « À rapprocher » et « Litiges ouverts »), numéros
  masqués. Le détail compare ElecPay et l'opérateur.
  - Si un paiement semble bloqué : « **Relancer la vérification auprès de l'opérateur** ». Seul
    l'opérateur peut confirmer un paiement.
  - Si un client affirme avoir été débité : « **Ouvrir un litige** ».
- **Notifications**. Une annonce s'écrit pour tous les clients, ceux en retard, un quartier ou un
  client. Le nombre de destinataires est affiché avant l'envoi. Elle s'envoie tout de suite (après
  confirmation) ou se programme : une annonce programmée peut être annulée. Cet écran gère aussi les
  alertes automatiques.
- **Journal d'activité** (admin et super admin). Toutes les actions sensibles, avec leur auteur. Chaque
  ligne se déplie : état avant et après, adresse IP, navigateur. Le journal ne se modifie ni ne se
  supprime.
- **Paramètres et rôles**. Quatre onglets :
  - **Équipe** : membres et double authentification ;
  - **Permissions** : le tableau ci-dessus, lu sur le serveur ;
  - **Tarifs datés** : un nouveau tarif s'applique au plus tôt le lendemain, et seulement aux factures
    suivantes ;
  - **Intégrations** : opérateurs et E²C, en mode simulé.
- **Mon compte**. Votre profil, votre mot de passe, votre double authentification et vos codes de
  secours.

## 4. En cas de problème

- Chaque message d'erreur donne une **référence** (par exemple `Référence : 3f9c…`). Elle est à
  transmettre avec la description du problème : elle permet de retrouver la requête dans les journaux
  du serveur.
- « **L'API ElecPay ne répond pas** » : le serveur de l'API (le PC qui l'héberge en démo) est éteint
  ou arrêté. « Réessayer » recharge les données une fois l'API revenue.
- « **Accès refusé** » : votre rôle ne permet pas cet écran ou cette action. Demandez à un super admin.
- « **Votre session a expiré** » : reconnectez-vous. La page demandée s'ouvre ensuite.

## 5. Clavier et lecteur d'écran

Tout se fait au clavier :
- `Tab` passe d'un élément à l'autre, et le premier `Tab` propose « Aller au contenu » ;
- `Entrée` ouvre une ligne ou un lien ;
- `Échap` ferme un panneau ou une fenêtre ;
- les flèches passent d'un onglet à l'autre.

Les graphiques ont leur équivalent en texte. Les statuts sont toujours écrits en mots, en plus de leur
couleur.
