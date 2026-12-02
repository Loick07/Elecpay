# Schéma de la base ElecPay (B1)

13 tables à l'origine (22 aujourd'hui), MySQL 8.4, créées par 6 migrations Alembic (`backend/alembic/versions/`) ; ajoutées depuis :
`password_reset_codes` (B3), colonnes `operator` / `pin_entered_at` des paiements (B7),
`notification_preferences` et le type `high_consumption` (B9), traitement des anomalies de relevé
(colonnes `anomaly_*`), `payment_disputes`, `announcements` et `alert_settings` (B10),
`two_factor_secrets` et `two_factor_backup_codes` (double authentification de l'équipe, secret chiffré),
`email_verification_codes`, `email_outbox`, `users.email_verified_at` et l'interrupteur
`email_receipts` (reçus par e-mail) (B11).
Conventions : `id` BIGINT auto-incrémenté ; `created_at` / `updated_at` en UTC (microsecondes) ;
montants en FCFA entiers ; énergie en Wh entiers ; prix en millièmes de FCFA ; taux en points de base.
Calculs de facture : voir [`FACTURE_E2C.md`](FACTURE_E2C.md).

## Relations

```mermaid
erDiagram
    users ||--o{ refresh_tokens : "sessions"
    users ||--o{ households : "possède (owner_id)"
    users ||--o{ household_members : "est membre"
    users ||--o{ household_members : "a invité (invited_by)"
    households ||--o{ household_members : "membres"
    households |o--o{ meters : "compteurs (null = détaché)"
    meters ||--o{ meter_readings : "relevés"
    meters ||--o{ bills : "factures"
    tariffs ||--o{ bills : "tarif appliqué"
    bills ||--|{ bill_lines : "lignes"
    bills ||--o{ payment_transactions : "tentatives de paiement"
    users ||--o{ payment_transactions : "payeur"
    payment_transactions ||--o| receipts : "reçu si réussie"
    users ||--o{ notifications : "destinataire"
    users ||--o| notification_preferences : "interrupteurs (B9)"
    users |o--o{ audit_logs : "auteur (null = système)"
    users |o--o{ meter_readings : "anomalie traitée par (B10)"
    payment_transactions ||--o{ payment_disputes : "litiges (B10)"
    users ||--o{ payment_disputes : "ouvert / clos par"
    users ||--o{ announcements : "rédigée par (B10)"
    users |o--o{ announcements : "client visé"
    announcements ||--o{ notifications : "une par destinataire (data_json)"
    refresh_tokens |o--o| refresh_tokens : "remplacé par"

    users {
        string phone UK "+242 + 9 chiffres"
        string email UK "facultatif"
        string role "client support admin super_admin"
        bool is_active
    }
    households {
        string name
        string city
        bigint owner_id FK "seule source du propriétaire"
    }
    household_members {
        string role "payer viewer"
        string status "invited active revoked"
    }
    meters {
        string reference UK "N° Branchement E2C"
        string customer_number "N° Client"
        int subscribed_power_va "3 kVA = 3000"
        string status "active suspended terminated"
        smallint billing_route "tournée 1-8, null = sans tournée"
    }
    meter_readings {
        datetime read_at
        bigint index_wh
        bigint consumption_wh
        bool is_anomaly "avec motif obligatoire"
        string anomaly_status "null control_requested dismissed (B10)"
    }
    tariffs {
        string code
        bigint price_per_kwh_milli "49,08 = 49080"
        int vat_rate_bp "18 % = 1800"
        date valid_from "périodes sans chevauchement"
    }
    bills {
        string reference UK
        date period_start
        int months_count "2 = bimestrielle"
        bigint amount_total "= HT + taxes + redevances"
        string status "unpaid pending_payment paid overdue cancelled"
    }
    bill_lines {
        string kind "energy fixed_fee audiovisual_fee vat additional_tax stamp"
        bigint amount
    }
    payment_transactions {
        string status "en_attente reussie echouee expiree"
        string idempotency_key UK
        bigint amount "= total de la facture"
        string provider "simulated mtn airtel (qui traite)"
        string operator "mtn airtel (choisi par l'abonné, B7)"
        datetime pin_entered_at "PIN saisi : n'expire plus (B7)"
    }
    receipts {
        string number UK "EP-2026-000123"
        string verification_code UK
    }
    notifications {
        string type "dont high_consumption (B9)"
        json data_json
        datetime read_at "null = non lue"
    }
    notification_preferences {
        bigint user_id UK "pas de ligne = valeurs par défaut"
        bool due_soon "true par défaut"
        bool payments "true par défaut"
        bool high_consumption "false par défaut"
    }
    audit_logs {
        string action "domaine.verbe"
        json before_json
        json after_json
    }
    payment_disputes {
        string status "open closed"
        string resolution "no_debit refunded debit_confirmed"
        bigint open_transaction_id UK "un seul litige ouvert"
    }
    announcements {
        string audience "all overdue district client"
        string status "scheduled sent cancelled"
        int recipients "fixé à l'envoi"
    }
    alert_settings {
        string scope UK "global : une seule ligne"
        bool due_soon
        bool overdue
        bool high_consumption
    }
```

## Garde-fous assurés par la base

Ces règles tiennent même si un futur code est bogué ou si quelqu'un écrit du SQL à la main.

| Règle métier | Mécanisme |
|---|---|
| Rien n'est jamais supprimé en cascade | toutes les clés étrangères en `RESTRICT` |
| Montants et énergie entiers, jamais négatifs | type `StrictBigInteger` (refuse les float) + `CHECK >= 0` |
| Valeurs fixes (rôles, statuts, types) | `VARCHAR` + `CHECK ... IN (...)` |
| Un tarif : périodes sans chevauchement | triggers `trg_tariffs_no_overlap_*` |
| Facture jamais supprimée, contenu jamais modifié, figée une fois payée ou annulée | triggers `trg_bills_*`, `trg_bill_lines_*` |
| Une seule facture active par compteur et par période | colonne calculée `active_period_start` + unicité |
| Une seule transaction en attente, une seule réussie par facture | colonnes calculées `pending_bill_id` / `succeeded_bill_id` + unicité |
| Montant payé = total de la facture ; facture payée ou annulée non payable | trigger `trg_payment_transactions_insert` |
| Transaction terminée figée (aucun admin ne peut forcer un succès) ; opérateur, numéro, montant fixés à la création ; « PIN saisi » jamais effacé (B7) | trigger `trg_payment_transactions_update` |
| Reçu seulement pour un paiement réussi, jamais modifié (sauf ajout du PDF) | triggers `trg_receipts_*` |
| Journal d'audit jamais modifié ni supprimé | triggers `trg_audit_logs_*` |
| Traitement d'anomalie seulement sur un relevé en anomalie, toujours avec auteur et date (B10) | `CHECK` sur `meter_readings` |
| Litige jamais supprimé, figé une fois clos, un seul ouvert par transaction (B10) | triggers `trg_payment_disputes_*` + colonne calculée `open_transaction_id` |
| Annonce : cible complète, chaque état avec ses dates (B10) | `CHECK` sur `announcements` |
| Une seule 2FA par membre ; jamais deux fois le même reçu par e-mail à la même personne (B11) | unicité `two_factor_secrets.user_id`, `email_outbox (kind, receipt_id, user_id)` |
| Une adresse vérifiée existe forcément (B11) | `CHECK` sur `users` |

Les triggers exigent l'option MySQL `log_bin_trust_function_creators=1`
(activée dans `docker-compose.yml` et dans la CI).

## Règles vérifiées par les services (pas exprimables en contraintes simples)

- le propriétaire d'un foyer n'est pas aussi membre de son propre foyer (B4) ;
- seul un payeur délégué actif ou le propriétaire peut payer les factures d'un foyer (B7) ;
- l'index d'un nouveau relevé ne descend pas sous le précédent, sinon relevé marqué en anomalie (B2 / B5) ;
- total d'une facture = somme de ses lignes (B2 / B6, testé) ;
- aucun mot de passe, jeton ou hash dans les journaux d'audit (B10 / B11).
