"use client";

// « Encaissements des 30 derniers jours » (maquette A1) : barres Recharts, la dernière journée en
// jaune. ÉQUIVALENT EN TEXTE (charte, PLAN.md) : le graphique porte un résumé lu par les lecteurs
// d'écran (total, paiements, meilleur jour), et le tableau des 30 journées se déplie sous lui.
import { useEffect, useRef, useState } from "react";
import { Bar, BarChart, Cell, Tooltip, XAxis, YAxis } from "recharts";

import type { components } from "@/lib/api/schema";
import { calendarDate, formatDayMonth, formatDecimal, formatFcfa } from "@/lib/format";

import { collectionsSummary } from "./dashboard-labels";

type Collections = components["schemas"]["Collections30Days"];

const HEIGHT = 180;
const FALLBACK_WIDTH = 640;

/** Largeur disponible (ResizeObserver) ; une largeur fixe s'il n'existe pas (tests). */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(FALLBACK_WIDTH);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(240, Math.floor(entry.contentRect.width)));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

export function CollectionsChart({ collections }: { collections: Collections }) {
  const { ref, width } = useWidth();
  const data = collections.days.map((day) => ({
    label: formatDayMonth(calendarDate(day.day)),
    amount: day.amount,
    payments: day.payments,
  }));
  const summary = collectionsSummary(collections.days, collections.total, collections.payments);
  const last = data.length - 1;

  return (
    <div className="flex flex-col gap-3">
      <div ref={ref} role="img" aria-label={summary} className="w-full">
        <BarChart
          width={width}
          height={HEIGHT}
          data={data}
          // Marges latérales : la première étiquette (« 1er nov. ») n'est plus coupée à gauche.
          margin={{ top: 4, right: 16, bottom: 0, left: 16 }}
          accessibilityLayer={false}
        >
          <XAxis
            dataKey="label"
            interval={6}
            tickLine={false}
            axisLine={{ stroke: "var(--line)" }}
            tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
          />
          <YAxis hide />
          <Tooltip
            cursor={{ fill: "var(--surface-2)" }}
            formatter={(value) => [formatFcfa(Number(value)), "Encaissé"]}
            labelStyle={{ color: "var(--ink)" }}
          />
          <Bar dataKey="amount" radius={[4, 4, 1, 1]} isAnimationActive={false}>
            {data.map((entry, index) => (
              <Cell key={entry.label} fill={index === last ? "var(--volt)" : "var(--current)"} />
            ))}
          </Bar>
        </BarChart>
      </div>
      <details className="text-[13px] leading-5">
        <summary className="text-ink cursor-pointer font-medium">
          Voir les montants jour par jour
        </summary>
        <table className="mt-2 w-full border-collapse tabular-nums">
          <caption className="sr-only">Encaissements des 30 derniers jours, jour par jour</caption>
          <thead>
            <tr className="text-ink-muted text-xs">
              <th scope="col" className="py-1 text-left font-medium">
                Jour
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                Encaissé
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                Paiements
              </th>
            </tr>
          </thead>
          <tbody>
            {data.map((day) => (
              <tr key={day.label} className="border-line border-t">
                <th scope="row" className="py-1 text-left font-normal">
                  {day.label}
                </th>
                <td className="py-1 text-right">{formatFcfa(day.amount)}</td>
                <td className="py-1 text-right">{formatDecimal(day.payments, 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
