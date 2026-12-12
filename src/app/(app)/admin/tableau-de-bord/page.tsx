"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../../../../convex/_generated/api";
import {
  MonthBarChart,
  type MonthBarPoint,
} from "@/components/MonthBarChart";
import { PageShell } from "@/components/PageShell";
import { RequireAuth } from "@/components/RequireAuth";
import { Card, StatCard, inputClass } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { moneyDZD } from "@/lib/format";

type ChartSelection = {
  type: "month";
  kind: "salary" | "prime";
  year: number;
  month: number;
  label: string;
};

type DebtsSelection = {
  type: "debts";
  year: number;
};

type DashboardSelection = ChartSelection | DebtsSelection;

function monthFromChartKey(key: string) {
  const month = Number(key.slice(5, 7));
  return Number.isInteger(month) ? month : 0;
}

export default function AdminDashboardPage() {
  const { token } = useAuth();
  const [chartYear, setChartYear] = useState(() => new Date().getFullYear());
  const [selection, setSelection] = useState<DashboardSelection | null>(null);
  const data = useQuery(
    api.dashboard.adminHome,
    token ? { token, year: chartYear } : "skip"
  );
  const breakdown = useQuery(
    api.dashboard.monthPayrollBreakdown,
    token && selection?.type === "month"
      ? {
          token,
          kind: selection.kind,
          year: selection.year,
          month: selection.month,
        }
      : "skip"
  );
  const debtsBreakdown = useQuery(
    api.dashboard.employeeDebtsBreakdown,
    token && selection?.type === "debts"
      ? { token, year: selection.year }
      : "skip"
  );
  const years = useMemo(() => {
    const list = new Set(data?.chartYears ?? [chartYear]);
    list.add(chartYear);
    return [...list].sort((a, b) => b - a);
  }, [data?.chartYears, chartYear]);

  function openMonth(kind: ChartSelection["kind"], point: MonthBarPoint) {
    const month = monthFromChartKey(point.key);
    if (!month || point.amount <= 0) return;
    setSelection({
      type: "month",
      kind,
      year: chartYear,
      month,
      label: point.label,
    });
  }

  function openDebts() {
    setSelection({ type: "debts", year: chartYear });
  }

  return (
    <RequireAuth page="admin-dashboard">
      <PageShell
        title="Tableau de bord RH"
        description="Indicateurs clés de l'effectif IMA Plomberie."
      >
        <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <StatCard label="Effectif actif" value={data?.totalEmployees ?? "—"} />
          <StatCard
            label="Présence du jour"
            value={`${data?.presenceRate ?? 0}%`}
            hint={`${data?.presentCount ?? 0} présent(s)`}
          />
          <StatCard
            label="Congés à traiter"
            value={data?.pendingLeaves ?? "—"}
          />
          <StatCard
            label="Paiements en attente"
            value={data?.pendingPayments ?? "—"}
          />
          <StatCard
            label="Dettes envers les employés"
            value={moneyDZD(data?.employeeDebts ?? 0)}
            // hint="Somme du Rest des employés pour l'année sélectionnée — cliquer pour le détail"
            onClick={openDebts}
          />
        </div>

        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-zinc-900">
              Statistiques {chartYear}
            </h2>
            <p className="mt-0.5 text-sm text-zinc-500">
              Salaires et primes de janvier à décembre de l&apos;année choisie.
            </p>
          </div>
          <label className="block w-full max-w-[160px]">
            <span className="mb-1.5 block text-sm font-medium text-zinc-700">
              Année
            </span>
            <select
              className={inputClass}
              value={chartYear}
              onChange={(e) => setChartYear(Number(e.target.value))}
            >
              {years.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mb-6 grid gap-4 lg:grid-cols-2">
          <Card>
            <h2 className="font-semibold text-zinc-900">
              Total des salaires par mois
            </h2>
            <p className="mt-1 text-sm text-zinc-500">
              Nets des déductions de congés.
            </p>
            <MonthBarChart
              points={data?.salaryByMonth ?? []}
              color="#0088E8"
              emptyLabel={`Aucun salaire enregistré en ${chartYear}.`}
              onBarClick={(point) => openMonth("salary", point)}
            />
          </Card>
          <Card>
            <h2 className="font-semibold text-zinc-900">
              Total des primes par mois
            </h2>
            <p className="mt-1 text-sm text-zinc-500">Primes attribuées.</p>
            <MonthBarChart
              points={data?.primeByMonth ?? []}
              color="#1A2744"
              emptyLabel={`Aucune prime enregistrée en ${chartYear}.`}
              onBarClick={(point) => openMonth("prime", point)}
            />
          </Card>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <h2 className="font-semibold text-zinc-900">
              Masse salariale mensuelle
            </h2>
            <p className="mt-3 text-3xl font-semibold text-[#0088E8]">
              {moneyDZD(data?.monthlyPayroll ?? 0)}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                href="/admin/gestion-conges"
                className="rounded-lg bg-zinc-100 px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-200"
              >
                Traiter les congés
              </Link>
              <Link
                href="/admin/salaires"
                className="rounded-lg bg-zinc-100 px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-200"
              >
                Salaires
              </Link>
              <Link
                href="/admin/primes"
                className="rounded-lg bg-zinc-100 px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-200"
              >
                Primes
              </Link>
            </div>
          </Card>

          <Card>
            <h2 className="mb-3 font-semibold text-zinc-900">
              Retards significatifs du jour (≥ 15 min)
            </h2>
            <div className="space-y-3">
              {(data?.significantLates ?? []).map((row) => (
                <div
                  key={row._id}
                  className="flex items-center justify-between rounded-xl bg-amber-50 px-3 py-2"
                >
                  <div>
                    <p className="text-sm font-medium text-zinc-900">
                      {row.employee.name}
                    </p>
                    <p className="text-xs text-zinc-500">
                      {row.employee.department || "—"}
                    </p>
                  </div>
                  <p className="text-sm font-semibold text-amber-700">
                    +{row.lateMinutes} min
                  </p>
                </div>
              ))}
              {!data?.significantLates?.length ? (
                <p className="text-sm text-zinc-500">
                  Aucun retard significatif aujourd&apos;hui.
                </p>
              ) : null}
            </div>
          </Card>
        </div>

        {selection?.type === "month" ? (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setSelection(null);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="dashboard-month-breakdown-title"
              className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
            >
              <div className="flex items-start justify-between gap-4 border-b border-zinc-100 px-5 py-4">
                <div>
                  <h2
                    id="dashboard-month-breakdown-title"
                    className="text-lg font-semibold text-zinc-900"
                  >
                    {selection.kind === "salary" ? "Salaires" : "Primes"} —{" "}
                    {selection.label} {selection.year}
                  </h2>
                  <p className="mt-1 text-sm text-zinc-500">
                    Détail par employé pour le mois sélectionné.
                  </p>
                </div>
                <button
                  type="button"
                  className="rounded-lg px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100"
                  onClick={() => setSelection(null)}
                >
                  Fermer
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-auto">
                {!breakdown ? (
                  <p className="p-5 text-sm text-zinc-500">Chargement…</p>
                ) : !breakdown.rows.length ? (
                  <p className="p-5 text-sm text-zinc-500">
                    Aucun{" "}
                    {selection.kind === "salary" ? "salaire" : "prime"} pour ce
                    mois.
                  </p>
                ) : (
                  <table className="min-w-full text-sm">
                    <thead className="sticky top-0 bg-zinc-50 text-left text-xs text-zinc-500">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">#</th>
                        <th className="px-4 py-2.5 font-semibold">Employé</th>
                        <th className="px-4 py-2.5 font-semibold">Poste</th>
                        <th className="px-4 py-2.5 font-semibold">Lieu</th>
                        {selection.kind === "prime" ? (
                          <th className="px-4 py-2.5 font-semibold">Détail</th>
                        ) : null}
                        <th className="px-4 py-2.5 text-right font-semibold">
                          Montant
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {breakdown.rows.map((row, index) => (
                        <tr
                          key={row.employeeId}
                          className="border-t border-zinc-100 even:bg-zinc-50/50"
                        >
                          <td className="px-4 py-2 tabular-nums text-zinc-500">
                            {index + 1}
                          </td>
                          <td className="px-4 py-2 font-medium text-zinc-900">
                            {row.name}
                          </td>
                          <td
                            dir="rtl"
                            className="px-4 py-2 text-right text-zinc-600"
                          >
                            {row.department}
                          </td>
                          <td className="px-4 py-2 text-zinc-600">
                            {row.workplace}
                          </td>
                          {selection.kind === "prime" ? (
                            <td className="px-4 py-2 text-zinc-500">
                              {row.detail || "—"}
                            </td>
                          ) : null}
                          <td className="px-4 py-2 text-right font-semibold tabular-nums text-zinc-900">
                            {moneyDZD(row.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="sticky bottom-0 border-t border-zinc-200 bg-sky-50">
                      <tr>
                        <td
                          colSpan={selection.kind === "prime" ? 5 : 4}
                          className="px-4 py-3 text-right text-sm font-semibold text-sky-950"
                        >
                          Total ({breakdown.rows.length} employé
                          {breakdown.rows.length > 1 ? "s" : ""})
                        </td>
                        <td className="px-4 py-3 text-right text-base font-bold tabular-nums text-[#0088E8]">
                          {moneyDZD(breakdown.total)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                )}
              </div>
            </div>
          </div>
        ) : null}

        {selection?.type === "debts" ? (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setSelection(null);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="dashboard-debts-breakdown-title"
              className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
            >
              <div className="flex items-start justify-between gap-4 border-b border-zinc-100 px-5 py-4">
                <div>
                  <h2
                    id="dashboard-debts-breakdown-title"
                    className="text-lg font-semibold text-zinc-900"
                  >
                    Dettes envers les employés — {selection.year}
                  </h2>
                  <p className="mt-1 text-sm text-zinc-500">
                    Rest de chaque employé pour l&apos;année sélectionnée.
                  </p>
                </div>
                <button
                  type="button"
                  className="rounded-lg px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100"
                  onClick={() => setSelection(null)}
                >
                  Fermer
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-auto">
                {!debtsBreakdown ? (
                  <p className="p-5 text-sm text-zinc-500">Chargement…</p>
                ) : !debtsBreakdown.rows.length ? (
                  <p className="p-5 text-sm text-zinc-500">
                    Aucune dette enregistrée pour {selection.year}.
                  </p>
                ) : (
                  <table className="min-w-full text-sm">
                    <thead className="sticky top-0 bg-zinc-50 text-left text-xs text-zinc-500">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">#</th>
                        <th className="px-4 py-2.5 font-semibold">Employé</th>
                        <th className="px-4 py-2.5 font-semibold">Poste</th>
                        <th className="px-4 py-2.5 font-semibold">Lieu</th>
                        <th className="px-4 py-2.5 text-right font-semibold">
                          Rest
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {debtsBreakdown.rows.map((row, index) => (
                        <tr
                          key={row.employeeId}
                          className="border-t border-zinc-100 even:bg-zinc-50/50"
                        >
                          <td className="px-4 py-2 tabular-nums text-zinc-500">
                            {index + 1}
                          </td>
                          <td className="px-4 py-2 font-medium text-zinc-900">
                            {row.name}
                          </td>
                          <td
                            dir="rtl"
                            className="px-4 py-2 text-right text-zinc-600"
                          >
                            {row.department}
                          </td>
                          <td className="px-4 py-2 text-zinc-600">
                            {row.workplace}
                          </td>
                          <td
                            className={`px-4 py-2 text-right font-semibold tabular-nums ${
                              row.amount < 0
                                ? "text-rose-600"
                                : "text-zinc-900"
                            }`}
                          >
                            {moneyDZD(row.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="sticky bottom-0 border-t border-zinc-200 bg-sky-50">
                      <tr>
                        <td
                          colSpan={4}
                          className="px-4 py-3 text-right text-sm font-semibold text-sky-950"
                        >
                          Total ({debtsBreakdown.rows.length} employé
                          {debtsBreakdown.rows.length > 1 ? "s" : ""})
                        </td>
                        <td className="px-4 py-3 text-right text-base font-bold tabular-nums text-[#0088E8]">
                          {moneyDZD(debtsBreakdown.total)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </PageShell>
    </RequireAuth>
  );
}
