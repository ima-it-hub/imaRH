import { query } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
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

/** Per-employee salary or prime amounts for a selected dashboard chart month. */
export const monthPayrollBreakdown = query({
  args: {
    token: v.string(),
    kind: v.union(v.literal("salary"), v.literal("prime")),
    year: v.number(),
    month: v.number(),
  },
  handler: async (ctx, args) => {
    await requireAdminPage(ctx, args.token, "admin-dashboard");
    if (
      !Number.isInteger(args.year) ||
      !Number.isInteger(args.month) ||
      args.month < 1 ||
      args.month > 12
    ) {
      throw new Error("Période invalide.");
    }

    const users = await ctx.db.query("users").collect();
    const employeesById = new Map(
      users
        .filter((user) => user.role === "employee")
        .map((user) => [user._id, user])
    );

    if (args.kind === "salary") {
      const salaries = (
        await ctx.db.query("salaries").collect()
      ).filter(
        (salary) => salary.year === args.year && salary.month === args.month
      );
      const rows = salaries
        .map((salary) => {
          const employee = employeesById.get(salary.employeeId);
          if (!employee) return null;
          const amount = Math.max(
            0,
            salary.baseSalary - (salary.leaveDeductions ?? 0)
          );
          return {
            employeeId: employee._id,
            name: employee.name,
            department: employee.department ?? "—",
            workplace: employee.workplace ?? "—",
            amount,
            detail:
              (salary.leaveDeductions ?? 0) > 0
                ? `Déduction congés ${salary.leaveDeductions}`
                : null,
          };
        })
        .filter((row): row is NonNullable<typeof row> => row != null)
        .sort((a, b) => a.name.localeCompare(b.name, "fr"));

      return {
        kind: "salary" as const,
        year: args.year,
        month: args.month,
        label: MONTH_LABELS[args.month - 1],
        rows,
        total: rows.reduce((sum, row) => sum + row.amount, 0),
      };
    }

    const bonuses = (await ctx.db.query("bonuses").collect()).filter(
      (bonus) => {
        const [bonusYear, bonusMonth] =
          bonus.year != null && bonus.month != null
            ? [bonus.year, bonus.month]
            : todayISO(new Date(bonus.attributedAt))
                .slice(0, 7)
                .split("-")
                .map(Number);
        return bonusYear === args.year && bonusMonth === args.month;
      }
    );

    const byEmployee = new Map<
      string,
      {
        employeeId: (typeof users)[number]["_id"];
        name: string;
        department: string;
        workplace: string;
        amount: number;
        detail: string | null;
      }
    >();

    for (const bonus of bonuses) {
      const employee = employeesById.get(bonus.employeeId);
      if (!employee) continue;
      const key = employee._id;
      const existing = byEmployee.get(key);
      if (existing) {
        existing.amount += bonus.amount;
        existing.detail = existing.detail
          ? `${existing.detail} · ${bonus.title}`
          : bonus.title;
      } else {
        byEmployee.set(key, {
          employeeId: employee._id,
          name: employee.name,
          department: employee.department ?? "—",
          workplace: employee.workplace ?? "—",
          amount: bonus.amount,
          detail: bonus.title || null,
        });
      }
    }

    const rows = [...byEmployee.values()].sort((a, b) =>
      a.name.localeCompare(b.name, "fr")
    );

    return {
      kind: "prime" as const,
      year: args.year,
      month: args.month,
      label: MONTH_LABELS[args.month - 1],
      rows,
      total: rows.reduce((sum, row) => sum + row.amount, 0),
    };
  },
});

/** Per-employee Rest (dette) for the selected dashboard year. */
export const employeeDebtsBreakdown = query({
  args: {
    token: v.string(),
    year: v.number(),
  },
  handler: async (ctx, args) => {
    await requireAdminPage(ctx, args.token, "admin-dashboard");
    if (!Number.isInteger(args.year)) {
      throw new Error("Année invalide.");
    }

    const users = await ctx.db.query("users").collect();
    const employees = users.filter(
      (user) => user.role === "employee" && !user.resignedAt
    );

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

    const rows = employees
      .map((employee) => {
        const salaries = allSalaries.filter(
          (salary) =>
            salary.employeeId === employee._id && salary.year === args.year
        );
        const bonuses = allBonuses.filter((bonus) => {
          if (bonus.employeeId !== employee._id) return false;
          if (bonus.title === "Solde antérieur importé") return false;
          const year =
            bonus.year ?? new Date(bonus.attributedAt).getFullYear();
          return year === args.year;
        });
        const deductions = allDeductions.filter(
          (deduction) =>
            deduction.employeeId === employee._id &&
            deduction.year === args.year
        );
        const settlements = allSettlements.filter(
          (settlement) =>
            settlement.employeeId === employee._id &&
            new Date(settlement.createdAt).getFullYear() === args.year
        );
        const orders = allOrders.filter(
          (order) =>
            order.employeeId === employee._id &&
            new Date(order.requestedAt).getFullYear() === args.year &&
            ["DEMANDE", "VALIDE", "A_CONFIRMER", "PAYE"].includes(order.status)
        );
        const openings = allOpeningBalances.filter(
          (opening) =>
            opening.employeeId === employee._id && opening.year === args.year
        );

        const totalSalaries = salaries.reduce(
          (sum, salary) =>
            sum +
            Math.max(0, salary.baseSalary - (salary.leaveDeductions ?? 0)),
          0
        );
        const totalBonuses = bonuses.reduce(
          (sum, bonus) => sum + bonus.amount,
          0
        );
        const totalLateDeductions = deductions.reduce(
          (sum, deduction) => sum + deduction.amount,
          0
        );
        const totalAnnualLeaveAdjustments = settlements.reduce(
          (sum, settlement) => sum + settlement.amount,
          0
        );
        const totalOpeningBalance = openings.reduce(
          (sum, opening) => sum + opening.amount,
          0
        );
        const totalUnusedLeaveAmount = openings.reduce(
          (sum, opening) =>
            sum +
            (opening.unusedLeaveAmount ?? opening.leaveAmountIncluded ?? 0),
          0
        );
        const totalWithdrawals = orders.reduce(
          (sum, order) => sum + order.amount,
          0
        );

        const rest =
          totalOpeningBalance +
          totalUnusedLeaveAmount +
          totalSalaries +
          totalBonuses -
          totalLateDeductions +
          totalAnnualLeaveAdjustments -
          totalWithdrawals;

        return {
          employeeId: employee._id,
          name: employee.name,
          department: employee.department ?? "—",
          workplace: employee.workplace ?? "—",
          amount: rest,
        };
      })
      .filter((row) => row.amount !== 0)
      .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, "fr"));

    const total = Math.max(
      0,
      rows.reduce((sum, row) => sum + row.amount, 0)
    );

    return {
      year: args.year,
      rows,
      total,
    };
  },
});

function bonusPeriod(bonus: Doc<"bonuses">) {
  if (bonus.year != null && bonus.month != null) {
    return { year: bonus.year, month: bonus.month };
  }
  const iso = todayISO(new Date(bonus.attributedAt));
  return {
    year: Number(iso.slice(0, 4)),
    month: Number(iso.slice(5, 7)),
  };
}

function employeeRestForYear(args: {
  employeeId: Id<"users">;
  year: number;
  salaries: Doc<"salaries">[];
  bonuses: Doc<"bonuses">[];
  deductions: Doc<"approvedLateDeductions">[];
  settlements: Doc<"annualLeaveSettlements">[];
  orders: Doc<"paymentOrders">[];
  openings: Doc<"annualOpeningBalances">[];
}) {
  const salaries = args.salaries.filter(
    (salary) =>
      salary.employeeId === args.employeeId && salary.year === args.year
  );
  const bonuses = args.bonuses.filter((bonus) => {
    if (bonus.employeeId !== args.employeeId) return false;
    if (bonus.title === "Solde antérieur importé") return false;
    return bonusPeriod(bonus).year === args.year;
  });
  const deductions = args.deductions.filter(
    (deduction) =>
      deduction.employeeId === args.employeeId && deduction.year === args.year
  );
  const settlements = args.settlements.filter(
    (settlement) =>
      settlement.employeeId === args.employeeId &&
      new Date(settlement.createdAt).getFullYear() === args.year
  );
  const orders = args.orders.filter(
    (order) =>
      order.employeeId === args.employeeId &&
      new Date(order.requestedAt).getFullYear() === args.year &&
      ["DEMANDE", "VALIDE", "A_CONFIRMER", "PAYE"].includes(order.status)
  );
  const openings = args.openings.filter(
    (opening) =>
      opening.employeeId === args.employeeId && opening.year === args.year
  );

  const totalSalaries = salaries.reduce(
    (sum, salary) =>
      sum + Math.max(0, salary.baseSalary - (salary.leaveDeductions ?? 0)),
    0
  );
  const totalBonuses = bonuses.reduce((sum, bonus) => sum + bonus.amount, 0);
  const totalLateDeductions = deductions.reduce(
    (sum, deduction) => sum + deduction.amount,
    0
  );
  const totalAnnualLeaveAdjustments = settlements.reduce(
    (sum, settlement) => sum + settlement.amount,
    0
  );
  const totalOpeningBalance = openings.reduce(
    (sum, opening) => sum + opening.amount,
    0
  );
  const totalUnusedLeaveAmount = openings.reduce(
    (sum, opening) =>
      sum + (opening.unusedLeaveAmount ?? opening.leaveAmountIncluded ?? 0),
    0
  );
  const totalWithdrawals = orders.reduce((sum, order) => sum + order.amount, 0);

  return (
    totalOpeningBalance +
    totalUnusedLeaveAmount +
    totalSalaries +
    totalBonuses -
    totalLateDeductions +
    totalAnnualLeaveAdjustments -
    totalWithdrawals
  );
}

async function buildPayrollExport(ctx: QueryCtx, year: number) {
  const users = await ctx.db.query("users").collect();
  const employees = users.filter(
    (user) => user.role === "employee" && !user.resignedAt
  );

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

  const monthKeys = Array.from({ length: 12 }, (_, index) => {
    const month = index + 1;
    return {
      month,
      key: `${year}-${String(month).padStart(2, "0")}`,
      label: MONTH_LABELS[index],
    };
  });

  const salaryByMonth: Record<string, number> = Object.fromEntries(
    monthKeys.map((m) => [m.key, 0])
  );
  const primeByMonth: Record<string, number> = Object.fromEntries(
    monthKeys.map((m) => [m.key, 0])
  );

  for (const salary of allSalaries) {
    if (salary.year !== year) continue;
    const key = `${salary.year}-${String(salary.month).padStart(2, "0")}`;
    if (key in salaryByMonth) {
      salaryByMonth[key] += Math.max(
        0,
        salary.baseSalary - (salary.leaveDeductions ?? 0)
      );
    }
  }

  for (const bonus of allBonuses) {
    const { year: bonusYear, month: bonusMonth } = bonusPeriod(bonus);
    if (bonusYear !== year) continue;
    const key = `${bonusYear}-${String(bonusMonth).padStart(2, "0")}`;
    if (key in primeByMonth) {
      primeByMonth[key] += bonus.amount;
    }
  }

  const employeeRests = employees
    .map((employee) => {
      const rest = employeeRestForYear({
        employeeId: employee._id,
        year,
        salaries: allSalaries,
        bonuses: allBonuses,
        deductions: allDeductions,
        settlements: allSettlements,
        orders: allOrders,
        openings: allOpeningBalances,
      });
      return {
        employeeId: employee._id,
        code: employee.barcode ?? employee.username ?? null,
        name: employee.name,
        department: employee.department ?? null,
        workplace: employee.workplace ?? null,
        rest,
      };
    })
    .sort((a, b) => b.rest - a.rest || a.name.localeCompare(b.name, "fr"));

  const totalRests = Math.max(
    0,
    employeeRests.reduce((sum, row) => sum + row.rest, 0)
  );

  return {
    year,
    generatedAt: Date.now(),
    currency: "DZD",
    salaryByMonth: monthKeys.map((m) => ({
      key: m.key,
      month: m.month,
      label: m.label,
      total: salaryByMonth[m.key] ?? 0,
    })),
    primeByMonth: monthKeys.map((m) => ({
      key: m.key,
      month: m.month,
      label: m.label,
      total: primeByMonth[m.key] ?? 0,
    })),
    totalSalaries: Object.values(salaryByMonth).reduce((sum, n) => sum + n, 0),
    totalPrimes: Object.values(primeByMonth).reduce((sum, n) => sum + n, 0),
    totalRests,
    employeeRests,
  };
}

/**
 * Machine-to-machine payroll export for external apps.
 * Auth: EXTERNAL_API_SECRET (Convex env) must match the Next.js EXTERNAL_API_SECRET.
 */
export const externalPayrollSummary = query({
  args: {
    apiSecret: v.string(),
    year: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const expected = process.env.EXTERNAL_API_SECRET;
    if (!expected || args.apiSecret !== expected) {
      throw new ConvexError("Unauthorized API client");
    }

    const year = args.year ?? Number(todayISO().slice(0, 4));
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      throw new ConvexError("Année invalide");
    }

    return await buildPayrollExport(ctx, year);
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
