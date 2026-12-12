import { query } from "./_generated/server";
import { v } from "convex/values";
import { requireAdminAnyPage } from "./lib";

function parseDayStart(isoDate: string) {
  return new Date(`${isoDate}T00:00:00.000Z`).getTime();
}

function parseDayEnd(isoDate: string) {
  return new Date(`${isoDate}T23:59:59.999Z`).getTime();
}

function wasEmployedAt(
  hireDate: number | null | undefined,
  resignedAt: number | null | undefined,
  at: number
) {
  if (hireDate != null && hireDate > at) return false;
  if (resignedAt != null && resignedAt < at) return false;
  return true;
}

export const overview = query({
  args: {
    token: v.string(),
    fromDate: v.string(),
    toDate: v.string(),
    workplaceId: v.optional(v.id("workplaces")),
    departmentId: v.optional(v.id("departments")),
  },
  handler: async (ctx, args) => {
    await requireAdminAnyPage(ctx, args.token, [
      "admin-employes",
      "admin-dashboard",
      "admin-rapports",
    ]);

    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(args.fromDate) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(args.toDate)
    ) {
      throw new Error("Les dates de période sont invalides.");
    }

    const periodStart = parseDayStart(args.fromDate);
    const periodEnd = parseDayEnd(args.toDate);
    if (periodStart > periodEnd) {
      throw new Error("La date de début doit précéder la date de fin.");
    }

    const [users, profiles, workplaces, departments] = await Promise.all([
      ctx.db.query("users").collect(),
      ctx.db.query("baseSalaryProfiles").collect(),
      ctx.db.query("workplaces").collect(),
      ctx.db.query("departments").collect(),
    ]);

    const genderByEmployee = new Map(
      profiles.map((profile) => [
        profile.employeeId,
        (profile.profile.gender ?? "").trim(),
      ])
    );

    const employees = users.filter((user) => {
      if (user.role !== "employee") return false;
      if (args.workplaceId && user.workplaceId !== args.workplaceId) {
        return false;
      }
      if (args.departmentId && user.departmentId !== args.departmentId) {
        return false;
      }
      return true;
    });

    const activeNow = employees.filter(
      (user) => user.isActive && !user.resignedAt
    );
    const inactiveNow = employees.filter(
      (user) => !user.isActive && !user.resignedAt
    );
    const resignedTotal = employees.filter((user) => Boolean(user.resignedAt));

    const hiresInPeriod = employees.filter(
      (user) =>
        user.hireDate != null &&
        user.hireDate >= periodStart &&
        user.hireDate <= periodEnd
    );
    const departuresInPeriod = employees.filter(
      (user) =>
        user.resignedAt != null &&
        user.resignedAt >= periodStart &&
        user.resignedAt <= periodEnd
    );

    const headcountStart = employees.filter((user) =>
      wasEmployedAt(user.hireDate, user.resignedAt, periodStart)
    ).length;
    const headcountEnd = employees.filter((user) =>
      wasEmployedAt(user.hireDate, user.resignedAt, periodEnd)
    ).length;
    const averageHeadcount = (headcountStart + headcountEnd) / 2;
    const turnoverRate =
      averageHeadcount > 0
        ? (departuresInPeriod.length / averageHeadcount) * 100
        : 0;

    let male = 0;
    let female = 0;
    let unspecifiedGender = 0;
    for (const user of activeNow) {
      const gender = (genderByEmployee.get(user._id) ?? "").toLowerCase();
      if (gender === "male" || gender === "homme" || gender === "m") {
        male += 1;
      } else if (
        gender === "female" ||
        gender === "femme" ||
        gender === "f"
      ) {
        female += 1;
      } else {
        unspecifiedGender += 1;
      }
    }

    const byWorkplaceMap = new Map<
      string,
      { key: string; label: string; active: number; resigned: number }
    >();
    const byPostMap = new Map<
      string,
      { key: string; label: string; active: number; resigned: number }
    >();

    for (const user of employees) {
      const workplaceKey = user.workplaceId ?? "none";
      const workplaceLabel = user.workplace?.trim() || "Non renseigné";
      const workplaceRow = byWorkplaceMap.get(workplaceKey) ?? {
        key: workplaceKey,
        label: workplaceLabel,
        active: 0,
        resigned: 0,
      };
      if (user.resignedAt) workplaceRow.resigned += 1;
      else if (user.isActive) workplaceRow.active += 1;
      byWorkplaceMap.set(workplaceKey, workplaceRow);

      const postKey = user.departmentId ?? "none";
      const postLabel = user.department?.trim() || "Non renseigné";
      const postRow = byPostMap.get(postKey) ?? {
        key: postKey,
        label: postLabel,
        active: 0,
        resigned: 0,
      };
      if (user.resignedAt) postRow.resigned += 1;
      else if (user.isActive) postRow.active += 1;
      byPostMap.set(postKey, postRow);
    }

    const recentDepartures = [...departuresInPeriod]
      .sort((a, b) => (b.resignedAt ?? 0) - (a.resignedAt ?? 0))
      .slice(0, 12)
      .map((user) => ({
        _id: user._id,
        name: user.name,
        workplace: user.workplace ?? "—",
        post: user.department ?? "—",
        resignedAt: user.resignedAt ?? null,
        hireDate: user.hireDate ?? null,
      }));

    const recentHires = [...hiresInPeriod]
      .sort((a, b) => (b.hireDate ?? 0) - (a.hireDate ?? 0))
      .slice(0, 12)
      .map((user) => ({
        _id: user._id,
        name: user.name,
        workplace: user.workplace ?? "—",
        post: user.department ?? "—",
        hireDate: user.hireDate ?? null,
      }));

    return {
      period: { fromDate: args.fromDate, toDate: args.toDate },
      filters: {
        workplaceId: args.workplaceId ?? null,
        departmentId: args.departmentId ?? null,
      },
      summary: {
        totalEmployees: employees.length,
        active: activeNow.length,
        inactive: inactiveNow.length,
        resignedTotal: resignedTotal.length,
        hiresInPeriod: hiresInPeriod.length,
        departuresInPeriod: departuresInPeriod.length,
        headcountStart,
        headcountEnd,
        averageHeadcount,
        turnoverRate,
        male,
        female,
        unspecifiedGender,
      },
      byWorkplace: [...byWorkplaceMap.values()].sort((a, b) =>
        a.label.localeCompare(b.label, "fr")
      ),
      byPost: [...byPostMap.values()].sort((a, b) =>
        a.label.localeCompare(b.label, "fr")
      ),
      recentHires,
      recentDepartures,
      workplaces: workplaces
        .map((row) => ({ _id: row._id, name: row.name }))
        .sort((a, b) => a.name.localeCompare(b.name, "fr")),
      posts: departments
        .map((row) => ({ _id: row._id, name: row.name }))
        .sort((a, b) => a.name.localeCompare(b.name, "fr")),
    };
  },
});
