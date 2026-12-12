"use client";

import { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../../../../convex/_generated/api";
import type { Id } from "../../../../../convex/_generated/dataModel";
import {
  BreakdownBarChart,
  GenderDonutChart,
  MovementBarChart,
} from "@/components/EmployeeStatisticsCharts";
import { PageShell } from "@/components/PageShell";
import { RequireAuth } from "@/components/RequireAuth";
import { Card, Field, StatCard, inputClass } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { formatDate, todayISOLocal } from "@/lib/format";

function startOfYearISO() {
  return `${todayISOLocal().slice(0, 4)}-01-01`;
}

function percent(value: number) {
  return `${value.toLocaleString("fr-DZ", {
    maximumFractionDigits: 1,
    minimumFractionDigits: 1,
  })} %`;
}

export default function EmployeeStatisticsPage() {
  const { token } = useAuth();
  const [fromDate, setFromDate] = useState(startOfYearISO);
  const [toDate, setToDate] = useState(todayISOLocal);
  const [workplaceId, setWorkplaceId] = useState("");
  const [departmentId, setDepartmentId] = useState("");

  const statistics = useQuery(
    api.employeeStatistics.overview,
    token
      ? {
          token,
          fromDate,
          toDate,
          ...(workplaceId
            ? { workplaceId: workplaceId as Id<"workplaces"> }
            : {}),
          ...(departmentId
            ? { departmentId: departmentId as Id<"departments"> }
            : {}),
        }
      : "skip"
  );

  const genderPoints = useMemo(
    () =>
      statistics
        ? [
            {
              key: "male",
              label: "Hommes",
              value: statistics.summary.male,
              color: "#0ea5e9",
            },
            {
              key: "female",
              label: "Femmes",
              value: statistics.summary.female,
              color: "#d946ef",
            },
            {
              key: "unknown",
              label: "Non renseigné",
              value: statistics.summary.unspecifiedGender,
              color: "#d4d4d8",
            },
          ]
        : [],
    [statistics]
  );

  const movementPoints = useMemo(
    () =>
      statistics
        ? [
            {
              key: "start",
              label: "Début",
              value: statistics.summary.headcountStart,
              color: "#64748b",
            },
            {
              key: "hires",
              label: "Embauches",
              value: statistics.summary.hiresInPeriod,
              color: "#10b981",
            },
            {
              key: "departures",
              label: "Départs",
              value: statistics.summary.departuresInPeriod,
              color: "#f43f5e",
            },
            {
              key: "end",
              label: "Fin",
              value: statistics.summary.headcountEnd,
              color: "#0088E8",
            },
          ]
        : [],
    [statistics]
  );

  return (
    <RequireAuth page="admin-employes">
      <PageShell
        title="Statistiques des employés"
        description="Effectifs, mouvements et turnover rate selon la période, le lieu de travail et le poste."
      >
        <Card className="mb-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Field label="Du">
              <input
                type="date"
                className={inputClass}
                value={fromDate}
                max={toDate}
                onChange={(event) => setFromDate(event.target.value)}
              />
            </Field>
            <Field label="Au">
              <input
                type="date"
                className={inputClass}
                value={toDate}
                min={fromDate}
                onChange={(event) => setToDate(event.target.value)}
              />
            </Field>
            <Field label="Lieu de travail">
              <select
                className={inputClass}
                value={workplaceId}
                onChange={(event) => setWorkplaceId(event.target.value)}
              >
                <option value="">Tous les lieux</option>
                {(statistics?.workplaces ?? []).map((workplace) => (
                  <option key={workplace._id} value={workplace._id}>
                    {workplace.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Poste">
              <select
                className={inputClass}
                value={departmentId}
                onChange={(event) => setDepartmentId(event.target.value)}
              >
                <option value="">Tous les postes</option>
                {(statistics?.posts ?? []).map((post) => (
                  <option key={post._id} value={post._id}>
                    {post.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </Card>

        {!statistics ? (
          <Card>
            <p className="text-sm text-zinc-500">Chargement des statistiques…</p>
          </Card>
        ) : (
          <>
            <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                label="Effectif actif"
                value={statistics.summary.active}
                hint={`${statistics.summary.inactive} inactif(s) · ${statistics.summary.resignedTotal} démissionnaire(s)`}
              />
              <StatCard
                label="Embauches (période)"
                value={statistics.summary.hiresInPeriod}
                hint={`${formatDate(fromDate)} → ${formatDate(toDate)}`}
              />
              <StatCard
                label="Départs (période)"
                value={statistics.summary.departuresInPeriod}
                hint={`Effectif début ${statistics.summary.headcountStart} · fin ${statistics.summary.headcountEnd}`}
              />
              <StatCard
                label="Turnover rate"
                value={percent(statistics.summary.turnoverRate)}
                hint={`Départs ÷ effectif moyen (${statistics.summary.averageHeadcount.toLocaleString("fr-DZ", { maximumFractionDigits: 1 })})`}
              />
            </div>

            <div className="mb-6 grid gap-4 lg:grid-cols-2">
              <Card>
                <h2 className="mb-4 font-semibold text-zinc-900">
                  Répartition par sexe (actifs)
                </h2>
                <GenderDonutChart points={genderPoints} />
              </Card>

              <Card>
                <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
                  <h2 className="font-semibold text-zinc-900">
                    Mouvements de la période
                  </h2>
                  <p className="text-sm font-semibold tabular-nums text-[#0088E8]">
                    Turnover rate {percent(statistics.summary.turnoverRate)}
                  </p>
                </div>
                <MovementBarChart points={movementPoints} />
                <p className="mt-3 text-xs text-zinc-500">
                  Effectif moyen{" "}
                  {statistics.summary.averageHeadcount.toLocaleString("fr-DZ", {
                    maximumFractionDigits: 1,
                  })}{" "}
                  · Formule : (départs ÷ effectif moyen) × 100.
                </p>
              </Card>
            </div>

            <div className="mb-6 grid gap-4 lg:grid-cols-2">
              <Card>
                <h2 className="mb-4 font-semibold text-zinc-900">
                  Par lieu de travail
                </h2>
                <BreakdownBarChart
                  points={statistics.byWorkplace}
                  emptyLabel="Aucune donnée par lieu de travail."
                />
              </Card>

              <Card>
                <h2 className="mb-4 font-semibold text-zinc-900">Par poste</h2>
                <BreakdownBarChart
                  points={statistics.byPost}
                  emptyLabel="Aucune donnée par poste."
                  rtlLabels
                />
              </Card>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <Card className="overflow-hidden p-0">
                <div className="border-b border-zinc-200 px-5 py-3">
                  <h2 className="font-semibold text-zinc-900">
                    Dernières embauches
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="min-w-full text-sm">
                    <thead className="bg-zinc-50 text-left text-xs text-zinc-500">
                      <tr>
                        <th className="px-4 py-2 font-semibold">Employé</th>
                        <th className="px-4 py-2 font-semibold">Lieu</th>
                        <th className="px-4 py-2 font-semibold">Poste</th>
                        <th className="px-4 py-2 text-right font-semibold">
                          Embauche
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {statistics.recentHires.map((row) => (
                        <tr
                          key={row._id}
                          className="border-t border-zinc-100 even:bg-zinc-50/40"
                        >
                          <td className="px-4 py-2 font-medium text-zinc-900">
                            {row.name}
                          </td>
                          <td className="px-4 py-2 text-zinc-600">
                            {row.workplace}
                          </td>
                          <td
                            dir="rtl"
                            className="px-4 py-2 text-right text-zinc-600"
                          >
                            {row.post}
                          </td>
                          <td className="px-4 py-2 text-right tabular-nums text-zinc-700">
                            {formatDate(row.hireDate)}
                          </td>
                        </tr>
                      ))}
                      {!statistics.recentHires.length ? (
                        <tr>
                          <td
                            colSpan={4}
                            className="px-4 py-6 text-center text-zinc-500"
                          >
                            Aucune embauche sur la période.
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
              </Card>

              <Card className="overflow-hidden p-0">
                <div className="border-b border-zinc-200 px-5 py-3">
                  <h2 className="font-semibold text-zinc-900">
                    Derniers départs
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="min-w-full text-sm">
                    <thead className="bg-zinc-50 text-left text-xs text-zinc-500">
                      <tr>
                        <th className="px-4 py-2 font-semibold">Employé</th>
                        <th className="px-4 py-2 font-semibold">Lieu</th>
                        <th className="px-4 py-2 font-semibold">Poste</th>
                        <th className="px-4 py-2 text-right font-semibold">
                          Départ
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {statistics.recentDepartures.map((row) => (
                        <tr
                          key={row._id}
                          className="border-t border-zinc-100 even:bg-zinc-50/40"
                        >
                          <td className="px-4 py-2 font-medium text-zinc-900">
                            {row.name}
                          </td>
                          <td className="px-4 py-2 text-zinc-600">
                            {row.workplace}
                          </td>
                          <td
                            dir="rtl"
                            className="px-4 py-2 text-right text-zinc-600"
                          >
                            {row.post}
                          </td>
                          <td className="px-4 py-2 text-right tabular-nums text-zinc-700">
                            {formatDate(row.resignedAt)}
                          </td>
                        </tr>
                      ))}
                      {!statistics.recentDepartures.length ? (
                        <tr>
                          <td
                            colSpan={4}
                            className="px-4 py-6 text-center text-zinc-500"
                          >
                            Aucun départ sur la période.
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          </>
        )}
      </PageShell>
    </RequireAuth>
  );
}
