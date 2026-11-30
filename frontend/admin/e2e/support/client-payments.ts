// Paiements lancés par un CLIENT de démo, directement sur l'API de test (comme l'application mobile),
// pour que l'équipe ait des transactions EN ATTENTE à vérifier (le seed n'en crée aucune).
// Prestataire simulé (backend/app/integrations/payment_providers/simulated.py) : le numéro choisit le
// scénario — « 06 000 00 02 » : PIN saisi puis « Solde insuffisant » ; « 06 000 00 06 » : opérateur
// injoignable dès la demande (aucune référence chez lui) ; tout autre numéro : succès après 10 s.
// Rien n'avance tout seul : seule la relance de l'équipe (ou le suivi de l'application) interroge
// l'opérateur. Sur la base elecpay_admin_e2e seulement (garde-fou de playwright.config.ts).
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

import { expect, type APIRequestContext } from "@playwright/test";

import { CLIENT_PHONE, countLoginAttempt, DEMO_PASSWORD } from "./demo";
import { sessionFile } from "./sessions";

/** Délai du prestataire simulé avant sa réponse finale (`RESULT_DELAY`), plus une marge. */
export const OPERATOR_RESULT_DELAY_MS = 12_000;

export const TEST_NUMBERS = {
  insufficientFunds: "06 000 00 02",
  unavailable: "06 000 00 06",
  /** Le numéro du client lui-même : le débit réussit. */
  success: CLIENT_PHONE,
} as const;

function apiBase(): string {
  const url = process.env.ELECPAY_API_URL;
  if (!url) throw new Error("ELECPAY_API_URL manque (posée par tool/e2e.ps1 ou la CI).");
  return url;
}

export type DemoPayment = { id: number; reference: string; status: string; createdAt: number };

export class DemoClient {
  private access = "";
  private refresh = "";
  billId = 0;

  constructor(private readonly request: APIRequestContext) {}

  /**
   * Le client déjà connecté dans un parcours précédent : sa session (jeton de rafraîchissement, qui
   * tourne à chaque usage) est reprise au lieu d'une nouvelle connexion.
   */
  static restore(request: APIRequestContext): DemoClient {
    const saved = JSON.parse(readFileSync(sessionFile("client"), "utf8")) as {
      refresh: string;
      billId: number;
    };
    const client = new DemoClient(request);
    client.refresh = saved.refresh;
    client.billId = saved.billId;
    return client;
  }

  /** Une connexion (budget des tentatives), puis la facture que ce client peut payer. */
  async signIn(): Promise<void> {
    countLoginAttempt();
    const login = await this.request.post(`${apiBase()}/api/v1/auth/login`, {
      data: { phone: CLIENT_PHONE, password: DEMO_PASSWORD },
    });
    expect(login.status(), await login.text()).toBe(200);
    this.keep(await login.json());
    const bills = await this.request.get(`${apiBase()}/api/v1/bills`, {
      headers: this.headers(),
    });
    expect(bills.ok()).toBe(true);
    const payable = (
      (await bills.json()) as { items: { id: number; can_pay: boolean }[] }
    ).items.find((bill) => bill.can_pay);
    if (!payable) throw new Error("Aucune facture à payer pour le client de démo.");
    this.billId = payable.id;
    this.save();
  }

  /** Demande de débit (clé d'idempotence neuve), comme l'écran Paiement de l'application. */
  async pay(phone: string, operator: "mtn" | "airtel" = "mtn"): Promise<DemoPayment> {
    await this.renew();
    const created = await this.request.post(`${apiBase()}/api/v1/payments`, {
      headers: { ...this.headers(), "Idempotency-Key": randomUUID() },
      data: { bill_id: this.billId, operator, phone_number: phone },
    });
    expect(created.status(), await created.text()).toBe(201);
    const payment = (await created.json()) as { id: number; reference: string; status: string };
    return { ...payment, createdAt: Date.now() };
  }

  /** Titres des dernières notifications reçues dans l'application (écran Notifications). */
  async notificationTitles(): Promise<string[]> {
    await this.renew();
    const response = await this.request.get(`${apiBase()}/api/v1/notifications?size=20`, {
      headers: this.headers(),
    });
    expect(response.status(), await response.text()).toBe(200);
    // Les notifications sont groupées (aujourd'hui, cette semaine, plus tôt) : tous les titres.
    const titles: string[] = [];
    JSON.stringify(await response.json(), (key, value: unknown) => {
      if (key === "title" && typeof value === "string") titles.push(value);
      return value;
    });
    return titles;
  }

  /**
   * Jetons d'accès d'une minute sur l'API de test : rafraîchis avant chaque demande (ce n'est pas
   * une tentative de connexion).
   */
  private async renew(): Promise<void> {
    const renewed = await this.request.post(`${apiBase()}/api/v1/auth/refresh`, {
      data: { refresh_token: this.refresh },
    });
    expect(renewed.status(), await renewed.text()).toBe(200);
    this.keep(await renewed.json());
  }

  private keep(tokens: { access_token: string; refresh_token: string }): void {
    this.access = tokens.access_token;
    this.refresh = tokens.refresh_token;
    this.save();
  }

  private save(): void {
    writeFileSync(
      sessionFile("client"),
      JSON.stringify({ refresh: this.refresh, billId: this.billId }),
      "utf8",
    );
  }

  private headers(): Record<string, string> {
    return { Authorization: `Bearer ${this.access}` };
  }
}

/** Attend que le prestataire simulé ait sa réponse finale pour ce paiement. */
export async function waitForOperator(payment: DemoPayment): Promise<void> {
  const remaining = payment.createdAt + OPERATOR_RESULT_DELAY_MS - Date.now();
  if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
}
