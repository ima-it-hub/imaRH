"use client";

import { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../../../../convex/_generated/api";
import type { Id } from "../../../../../convex/_generated/dataModel";
import {
  ConditionAverageChart,
  type ConditionAveragePoint,
  WeeklyCoverageChart,
  type WeeklyCoveragePoint,
} from "@/components/ReportsStatisticsCharts";
import { PageShell } from "@/components/PageShell";
import { RequireAuth } from "@/components/RequireAuth";
import { Card, Field, StatCard, inputClass } from "@/components/ui";
import { useAuth } from "@/lib/auth";

const MONTHS = [
  "Janvier",
  "Février",
  "Mars",
  "Avril",
  "Mai",
  "Juin",
  "Juillet",
  "Août",
  "Septembre",
  "Octobre",
  "Novembre",
  "Décembre",
];

type PeriodEmployee = {
  _id: Id<"users">;
  managerId: Id<"users"> | null;
  managerName: string;
  hireDate: number | null;
  resignedAt: number | null;
};

type ManagerWeeklyRow = {
  key: string;
  managerId: Id<"users"> | null;
  name: string;
  weeks: Array<{
    submitted: number;
    expected: number;
    lastSubmittedAt: number | null;
  }>;
  submitted: number;
  expected: number;
};

function isEmployeeExpectedForWeek(
  employee: PeriodEmployee,
  weekStart: string
) {
  const start = new Date(`${weekStart}T00:00:00.000Z`).getTime();
  const end = start + 7 * 24 * 60 * 60 * 1000 - 1;
  return (
    (employee.hireDate === null || employee.hireDate <= end) &&
    (employee.resignedAt === null || employee.resignedAt >= start)
  );
}

function isEmployeeExpectedForMonth(
  employee: PeriodEmployee,
  year: number,
  month: number
) {
  const start = Date.UTC(year, month - 1, 1);
  const end = Date.UTC(year, month, 0, 23, 59, 59, 999);
  return (
    (employee.hireDate === null || employee.hireDate <= end) &&
    (employee.resignedAt === null || employee.resignedAt >= start)
  );
}

export default function ReportsStatisticsPage() {
  const { token } = useAuth();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [employeeId, setEmployeeId] = useState("");

  const statistics = useQuery(
    api.reports.statistics,
    token
      ? {
          token,
          year,
          month,
          ...(employeeId ? { employeeId: employeeId as Id<"users"> } : {}),
        }
      : "skip"
  );

  const weeklyCoverage = useMemo<WeeklyCoveragePoint[]>(() => {
    const team = statistics?.team ?? [];
    const weeklyEvaluations = statistics?.weeklyEvaluations ?? [];
    const weeks = statistics?.weeks ?? [];
    const submittedKeys = new Set(
      weeklyEvaluations.map(
        (evaluation) => `${evaluation.employeeId}:${evaluation.weekStart}`
      )
    );

    return weeks.map((weekStart, index) => {
      const expectedEmployees = team.filter((employee) =>
        isEmployeeExpectedForWeek(employee, weekStart)
      );
      const submitted = expectedEmployees.filter((employee) =>
        submittedKeys.has(`${employee._id}:${weekStart}`)
      ).length;
      const expected = expectedEmployees.length;
      return {
        key: weekStart,
        label: `S${index + 1}`,
        weekStart,
        submitted,
        expected,
        percentage: expected ? Math.round((submitted / expected) * 100) : 0,
      };
    });
  }, [statistics]);

  const managerRows = useMemo<ManagerWeeklyRow[]>(() => {
    const team = statistics?.team ?? [];
    const weeklyEvaluations = statistics?.weeklyEvaluations ?? [];
    const weeks = statistics?.weeks ?? [];
    const managers = new Map<
      string,
      { managerId: Id<"users"> | null; name: string }
    >();
    const addManager = (
      managerId: Id<"users"> | null,
      name: string
    ) => {
      const key = managerId ?? "__unassigned__";
      if (!managers.has(key)) managers.set(key, { managerId, name });
      return key;
    };

    for (const employee of team) {
      addManager(employee.managerId, employee.managerName);
    }
    for (const evaluation of weeklyEvaluations) {
      addManager(evaluation.managerId, evaluation.managerName);
    }

    return [...managers.entries()]
      .map(([key, manager]) => {
        const weekStats = weeks.map((weekStart) => {
          const expected = team.filter(
            (employee) =>
              employee.managerId === manager.managerId &&
              isEmployeeExpectedForWeek(employee, weekStart)
          ).length;
          const evaluationsForWeek = weeklyEvaluations.filter(
            (evaluation) =>
              evaluation.managerId === manager.managerId &&
              evaluation.weekStart === weekStart
          );
          const submitted = new Set(
            evaluationsForWeek.map((evaluation) => evaluation.employeeId)
          ).size;
          const submittedAt = evaluationsForWeek.reduce<number | null>(
            (latest, evaluation) =>
              latest === null
                ? evaluation.submittedAt
                : Math.max(latest, evaluation.submittedAt),
            null
          );
          return { submitted, expected, lastSubmittedAt: submittedAt };
        });
        return {
          key,
          managerId: manager.managerId,
          name: manager.name,
          weeks: weekStats,
          submitted: weekStats.reduce((sum, week) => sum + week.submitted, 0),
          expected: weekStats.reduce((sum, week) => sum + week.expected, 0),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [statistics]);

  const conditionAverages = useMemo<ConditionAveragePoint[]>(() => {
    const totals = new Map<
      string,
      {
        key: string;
        label: string;
        department: string;
        sum: number;
        sampleCount: number;
      }
    >();
    for (const report of statistics?.monthlyReports ?? []) {
      for (const score of report.scores) {
        const existing = totals.get(score.conditionId);
        if (existing) {
          existing.sum += score.points;
          existing.sampleCount += 1;
        } else {
          totals.set(score.conditionId, {
            key: score.conditionId,
            label: score.label,
            department: report.department,
            sum: score.points,
            sampleCount: 1,
          });
        }
      }
    }

    return [...totals.values()]
      .map((condition) => ({
        key: condition.key,
        label: condition.label,
        department: condition.department,
        average: condition.sum / condition.sampleCount,
        sampleCount: condition.sampleCount,
      }))
      .sort((a, b) => a.average - b.average);
  }, [statistics]);

  const submittedWeeklyCount = weeklyCoverage.reduce(
    (sum, week) => sum + week.submitted,
    0
  );
  const expectedWeeklyCount = weeklyCoverage.reduce(
    (sum, week) => sum + week.expected,
    0
  );
  const weeklyRate = expectedWeeklyCount
    ? `${Math.round((submittedWeeklyCount / expectedWeeklyCount) * 100)}%`
    : "—";
  const monthlyExpectedCount = (statistics?.team ?? []).filter((employee) =>
    isEmployeeExpectedForMonth(employee, year, month)
  ).length;
  const pendingReports = (statistics?.monthlyReports ?? []).filter(
    (report) => report.status === "EN_ATTENTE"
  ).length;
  const managersBehind = managerRows.filter(
    (manager) =>
      manager.managerId !== null && manager.expected > manager.submitted
  ).length;

  return (
    <RequireAuth page="admin-rapports">
      <PageShell
        title="Statistiques des rapports"
        description="Suivez les notes par condition et la régularité des évaluations hebdomadaires des managers."
      >
        <Card className="mb-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Année">
              <input
                type="number"
                min={2000}
                max={2100}
                className={inputClass}
                value={year}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  if (Number.isInteger(value) && value >= 2000 && value <= 2100) {
                    setYear(value);
                  }
                }}
              />
            </Field>
            <Field label="Mois">
              <select
                className={inputClass}
                value={month}
                onChange={(event) => setMonth(Number(event.target.value))}
              >
                {MONTHS.map((label, index) => (
                  <option key={label} value={index + 1}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Employé">
              <select
                className={inputClass}
                value={employeeId}
                onChange={(event) => setEmployeeId(event.target.value)}
              >
                <option value="">Tous les employés</option>
                {(statistics?.employees ?? []).map((employee) => (
                  <option key={employee._id} value={employee._id}>
                    {employee.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </Card>

        <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Suivi hebdomadaire"
            value={weeklyRate}
            hint={`${submittedWeeklyCount}/${expectedWeeklyCount} évaluations`}
          />
          <StatCard
            label="Rapports mensuels soumis"
            value={`${statistics?.monthlyReports.length ?? 0}/${monthlyExpectedCount}`}
            hint={`${pendingReports} en attente de confirmation`}
          />
          <StatCard
            label="Managers avec des semaines manquantes"
            value={managersBehind}
            hint="D'après les équipes actuellement attribuées"
          />
          <StatCard
            label="Conditions notées"
            value={conditionAverages.length}
            hint={`${conditionAverages.reduce(
              (sum, condition) => sum + condition.sampleCount,
              0
            )} notes dans les rapports mensuels`}
          />
        </div>

        <div className="mb-6 grid gap-4 xl:grid-cols-2">
          <Card className="min-w-0">
            <h2 className="font-semibold text-zinc-900">
              Notes moyennes par condition
            </h2>
            <p className="mb-5 mt-1 text-sm text-zinc-500">
              Moyenne des points sur 5 dans les rapports mensuels soumis.
            </p>
            <ConditionAverageChart points={conditionAverages} />
          </Card>
          <Card className="min-w-0">
            <h2 className="font-semibold text-zinc-900">
              Évaluations créées par semaine
            </h2>
            <p className="mb-5 mt-1 text-sm text-zinc-500">
              Employés évalués / employés attendus pour chaque semaine du mois.
            </p>
            {statistics ? (
              <WeeklyCoverageChart points={weeklyCoverage} />
            ) : (
              <p className="text-sm text-zinc-500">Chargement des données…</p>
            )}
          </Card>
        </div>

        <Card className="mb-6 min-w-0">
          <h2 className="font-semibold text-zinc-900">
            Suivi hebdomadaire par manager
          </h2>
          <p className="mb-4 mt-1 text-sm text-zinc-500">
            Chaque case indique les évaluations soumises par le manager par
            rapport à son équipe attendue cette semaine.
          </p>
          {managerRows.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 text-left text-xs text-zinc-500">
                    <th className="px-3 py-2 font-medium">Manager</th>
                    {weeklyCoverage.map((week) => (
                      <th
                        key={week.key}
                        className="px-3 py-2 text-center font-medium"
                        title={week.weekStart}
                      >
                        <span className="block">{week.label}</span>
                        <span className="block text-[10px]">
                          {week.weekStart.slice(8, 10)}/
                          {week.weekStart.slice(5, 7)}
                        </span>
                      </th>
                    ))}
                    <th className="px-3 py-2 text-right font-medium">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {managerRows.map((manager) => {
                    const percentage = manager.expected
                      ? Math.round(
                          (manager.submitted / manager.expected) * 100
                        )
                      : null;
                    return (
                      <tr
                        key={manager.key}
                        className="border-b border-zinc-100 last:border-0"
                      >
                        <th className="px-3 py-3 text-left font-medium text-zinc-800">
                          {manager.name}
                        </th>
                        {manager.weeks.map((week, index) => {
                          const complete =
                            week.expected > 0 &&
                            week.submitted >= week.expected;
                          const className =
                            week.expected === 0
                              ? "bg-zinc-50 text-zinc-500"
                              : complete
                                ? "bg-emerald-50 text-emerald-700"
                                : week.submitted > 0
                                  ? "bg-amber-50 text-amber-700"
                                  : "bg-rose-50 text-rose-700";
                          return (
                            <td
                              key={weeklyCoverage[index]?.key ?? index}
                              className="px-2 py-2 text-center"
                            >
                              <span
                                className={`inline-flex min-w-12 justify-center rounded-md px-2 py-1 text-xs font-medium ${className}`}
                                title={`${week.submitted} soumise(s) sur ${week.expected} attendue(s)${
                                  week.lastSubmittedAt
                                    ? ` · dernier envoi le ${new Date(
                                        week.lastSubmittedAt
                                      ).toLocaleDateString("fr-FR")}`
                                    : ""
                                }`}
                              >
                                {week.expected
                                  ? `${week.submitted}/${week.expected}`
                                  : week.submitted
                                    ? `${week.submitted}/0`
                                    : "—"}
                              </span>
                            </td>
                          );
                        })}
                        <td className="px-3 py-3 text-right font-semibold text-zinc-800">
                          {percentage === null
                            ? `${manager.submitted} soumise(s)`
                            : `${manager.submitted}/${manager.expected} · ${percentage}%`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-zinc-500">
              Aucune équipe ou évaluation pour cette période.
            </p>
          )}
        </Card>

        <p className="text-xs text-zinc-500">
          La couverture hebdomadaire compte une évaluation par employé et par
          semaine. Les attentes tiennent compte des dates d&apos;embauche et de
          départ; les équipes sont celles actuellement attribuées.
        </p>
      </PageShell>
    </RequireAuth>
  );
}
