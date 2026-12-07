import { query } from "./_generated/server";
import { v } from "convex/values";
import {
  annualLeaveBalanceForYear,
  isFinanceDepartment,
  monthBounds,
  publicUser,
  requireAdminPage,
  requireUser,
  todayISO,
} from "./lib";

export const employeeHome = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    const date = todayISO();
    const leaveYear = Number(date.slice(0, 4));
    const now = new Date();
    const { start, end } = monthBounds(now.getFullYear(), now.getMonth() + 1);

    const todayAttendance = await ctx.db
      .query("attendances")
      .withIndex("by_employee_date", (q) =>
        q.eq("employeeId", user._id).eq("date", date)
      )
      .unique();

    const monthAttendances = (
      await ctx.db
        .query("attendances")
        .withIndex("by_employee", (q) => q.eq("employeeId", user._id))
        .collect()
    ).filter((r) => r.date >= start && r.date <= end);

    const lateMinutes = monthAttendances.reduce(
      (sum, r) => sum + r.lateMinutes,
      0
    );

    const salaries = await ctx.db
      .query("salaries")
      .withIndex("by_employee", (q) => q.eq("employeeId", user._id))
      .collect();
    salaries.sort((a, b) =>
      a.year === b.year ? b.month - a.month : b.year - a.year
    );
    const lastSalary = salaries[0]
      ? {
          ...salaries[0],
          lateDeductions: 0,
          netPay: Math.max(
            0,
            salaries[0].baseSalary - (salaries[0].leaveDeductions ?? 0)
          ),
        }
      : null;

    const bonuses = await ctx.db
      .query("bonuses")
      .withIndex("by_employee", (q) => q.eq("employeeId", user._id))
      .collect();
    bonuses.sort((a, b) => b.attributedAt - a.attributedAt);

    const leaves = await ctx.db
      .query("leaves")
      .withIndex("by_employee", (q) => q.eq("employeeId", user._id))
      .collect();
    leaves.sort((a, b) => b.createdAt - a.createdAt);

    const payments = await ctx.db
      .query("paymentOrders")
      .withIndex("by_employee", (q) => q.eq("employeeId", user._id))
      .collect();
    payments.sort((a, b) => b.requestedAt - a.requestedAt);

    const notifications = (
      await ctx.db
        .query("notifications")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .collect()
    )
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 8);

    return {
      user: {
        ...publicUser(user),
        annualLeaveBalance: await annualLeaveBalanceForYear(
          ctx,
          user,
          leaveYear
        ),
      },
      todayAttendance,
      lateMinutes,
      lastSalary,
      lastBonus: bonuses[0] ?? null,
      recentLeaves: leaves
        .filter((leave) => leave.status !== "CLOTURE")
        .slice(0, 5),
      recentPayments: payments
        .filter((payment) => payment.status !== "PAYE")
        .slice(0, 5),
      notifications,
    };
  },
});

const MONTH_LABELS = [
  "janv.",
  "févr.",
  "mars",
  "avr.",
  "mai",
  "juin",
  "juil.",
  "août",
  "sept.",
  "oct.",
  "nov.",
  "déc.",
];

export const adminHome = query({
  args: {
    token: v.string(),
    year: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAdminPage(ctx, args.token, "admin-dashboard");
    const date = todayISO();

    const users = await ctx.db.query("users").collect();
    const employees = users.filter((u) => u.role === "employee" && u.isActive);
    const todayRows = await ctx.db
      .query("attendances")
      .withIndex("by_date", (q) => q.eq("date", date))
      .collect();

    const presentCount = todayRows.filter(
      (r) => r.status === "present" || r.status === "late"
    ).length;
    const presenceRate =
      employees.length === 0
        ? 0
        : Math.round((presentCount / employees.length) * 100);

    const pendingQueue = await ctx.db
      .query("leaves")
      .withIndex("by_status", (q) => q.eq("status", "EN_ATTENTE"))
      .collect();
    const toCloseRetro = (
      await ctx.db
        .query("leaves")
        .withIndex("by_status", (q) => q.eq("status", "APPROUVE"))
        .collect()
    ).filter((leave) => leave.retroactive && !leave.actualStartDate);
    const pendingLeaves = pendingQueue.length + toCloseRetro.length;

    const pendingPayments = (
      await ctx.db
        .query("paymentOrders")
        .withIndex("by_status", (q) => q.eq("status", "DEMANDE"))
        .collect()
    ).length;

    const significantLates = [];
    for (const row of todayRows.filter((r) => r.lateMinutes >= 15)) {
      const employee = await ctx.db.get(row.employeeId);
      if (!employee) continue;
      significantLates.push({
        ...row,
        employee: publicUser(employee),
      });
    }

    const payroll = employees.reduce((sum, e) => sum + (e.baseSalary ?? 0), 0);

    const currentYear = Number(date.slice(0, 4));
    const selectedYear = args.year ?? currentYear;

    const [
      allSalaries,
      allBonuses,
      allDeductions,
      allSettlements,
      allOrders,
      allOpeningBalances,
    ] = await Promise.all([
      ctx.db.query("salaries").collect(),
      ctx.db.query("bonuses").collect(),
      ctx.db.query("approvedLateDeductions").collect(),
      ctx.db.query("annualLeaveSettlements").collect(),
      ctx.db.query("paymentOrders").collect(),
      ctx.db.query("annualOpeningBalances").collect(),
    ]);

    const chartYears = new Set<number>([currentYear, selectedYear]);
    for (const salary of allSalaries) chartYears.add(salary.year);
    for (const bonus of allBonuses) {
      if (bonus.year != null) chartYears.add(bonus.year);
      else {
        chartYears.add(
          Number(todayISO(new Date(bonus.attributedAt)).slice(0, 4))
        );
      }
    }

    const monthKeys = Array.from({ length: 12 }, (_, index) => {
      const month = index + 1;
      return {
        year: selectedYear,
        month,
        key: `${selectedYear}-${String(month).padStart(2, "0")}`,
      };
    });

    const salaryByMonth: Record<string, number> = Object.fromEntries(
      monthKeys.map((m) => [m.key, 0])
    );
    const primeByMonth: Record<string, number> = Object.fromEntries(
      monthKeys.map((m) => [m.key, 0])
    );

    for (const salary of allSalaries) {
      const key = `${salary.year}-${String(salary.month).padStart(2, "0")}`;
      if (key in salaryByMonth) {
        salaryByMonth[key] += Math.max(
          0,
          salary.baseSalary - (salary.leaveDeductions ?? 0)
        );
      }
    }

    for (const bonus of allBonuses) {
      const [bonusYear, bonusMonth] =
        bonus.year != null && bonus.month != null
          ? [bonus.year, bonus.month]
          : todayISO(new Date(bonus.attributedAt))
              .slice(0, 7)
              .split("-")
              .map(Number);
      const key = `${bonusYear}-${String(bonusMonth).padStart(2, "0")}`;
      if (key in primeByMonth) {
        primeByMonth[key] += bonus.amount;
      }
    }

    const yearSalaries = allSalaries.filter(
      (salary) => salary.year === selectedYear
    );
    const yearBonuses = allBonuses.filter(
      (bonus) =>
        bonus.title !== "Solde antérieur importé" &&
        (bonus.year ?? new Date(bonus.attributedAt).getFullYear()) ===
          selectedYear
    );
    const yearDeductions = allDeductions.filter(
      (deduction) => deduction.year === selectedYear
    );
    const yearSettlements = allSettlements.filter(
      (settlement) =>
        new Date(settlement.createdAt).getFullYear() === selectedYear
    );
    const yearOrders = allOrders.filter(
      (order) =>
        new Date(order.requestedAt).getFullYear() === selectedYear &&
        ["DEMANDE", "VALIDE", "A_CONFIRMER", "PAYE"].includes(order.status)
    );
    const yearOpeningBalances = allOpeningBalances.filter(
      (opening) => opening.year === selectedYear
    );

    const totalSalaries = yearSalaries.reduce(
      (sum, salary) =>
        sum + Math.max(0, salary.baseSalary - (salary.leaveDeductions ?? 0)),
      0
    );
    const totalBonuses = yearBonuses.reduce(
      (sum, bonus) => sum + bonus.amount,
      0
    );
    const totalLateDeductions = yearDeductions.reduce(
      (sum, deduction) => sum + deduction.amount,
      0
    );
    const totalAnnualLeaveAdjustments = yearSettlements.reduce(
      (sum, settlement) => sum + settlement.amount,
      0
    );
    const totalOpeningBalance = yearOpeningBalances.reduce(
      (sum, opening) => sum + opening.amount,
      0
    );
    const totalUnusedLeaveAmount = yearOpeningBalances.reduce(
      (sum, opening) =>
        sum +
        (opening.unusedLeaveAmount ?? opening.leaveAmountIncluded ?? 0),
      0
    );
    const totalWithdrawals = yearOrders.reduce(
      (sum, order) => sum + order.amount,
      0
    );
    const employeeDebts = Math.max(
      0,
      totalOpeningBalance +
        totalUnusedLeaveAmount +
        totalSalaries +
        totalBonuses -
        totalLateDeductions +
        totalAnnualLeaveAdjustments -
        totalWithdrawals
    );

    return {
      totalEmployees: employees.length,
      presenceRate,
      presentCount,
      pendingLeaves,
      pendingPayments,
      monthlyPayroll: payroll,
      employeeDebts,
      chartYear: selectedYear,
      chartYears: [...chartYears].sort((a, b) => b - a),
      salaryByMonth: monthKeys.map((m) => ({
        key: m.key,
        label: MONTH_LABELS[m.month - 1],
        amount: salaryByMonth[m.key] ?? 0,
      })),
      primeByMonth: monthKeys.map((m) => ({
        key: m.key,
        label: MONTH_LABELS[m.month - 1],
        amount: primeByMonth[m.key] ?? 0,
      })),
      significantLates: significantLates.sort(
        (a, b) => b.lateMinutes - a.lateMinutes
      ),
    };
  },
});

/** Pending confirmation counts for sidebar green dots (by nav link key). */
export const navPendingBadges = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    const badges: Record<string, number> = {};

    if (user.role === "admin") {
      const pendingQueue = await ctx.db
        .query("leaves")
        .withIndex("by_status", (q) => q.eq("status", "EN_ATTENTE"))
        .collect();
      const toCloseRetro = (
        await ctx.db
          .query("leaves")
          .withIndex("by_status", (q) => q.eq("status", "APPROUVE"))
          .collect()
      ).filter((leave) => leave.retroactive && !leave.actualStartDate);
      const pendingLeaves = pendingQueue.length + toCloseRetro.length;

      const pendingPayments = (
        await ctx.db
          .query("paymentOrders")
          .withIndex("by_status", (q) => q.eq("status", "DEMANDE"))
          .collect()
      ).length;

      const pendingEvalPrimes = (
        await ctx.db.query("monthlyReports").collect()
      ).filter((r) => (r.status ?? "CONFIRME") === "EN_ATTENTE").length;

      const pendingPrimeRows = (
        await ctx.db
          .query("primeCalculations")
          .withIndex("by_status", (q) => q.eq("status", "BROUILLON"))
          .collect()
      );
      let pendingCalculatedPrimes = 0;
      for (const row of pendingPrimeRows) {
        if (row.calculationVersion !== 2) continue;
        const employee = await ctx.db.get(row.employeeId);
        if (employee?.role === "employee" && !employee.resignedAt) {
          pendingCalculatedPrimes += 1;
        }
      }

      const pendingPrimes = pendingCalculatedPrimes;

      if (pendingLeaves > 0) badges["admin-conges"] = pendingLeaves;
      if (pendingPayments > 0) badges["admin-ordres"] = pendingPayments;
      if (pendingPrimes > 0) badges["admin-primes"] = pendingPrimes;
      if (pendingEvalPrimes > 0) badges["admin-rapports"] = pendingEvalPrimes;
    } else {
      if (isFinanceDepartment(user.department)) {
        const pendingCash = (
          await ctx.db
            .query("paymentOrders")
            .withIndex("by_status", (q) => q.eq("status", "VALIDE"))
            .collect()
        ).length;
        if (pendingCash > 0) badges["caisse-paiements"] = pendingCash;
      }
    }

    return badges;
  },
});
