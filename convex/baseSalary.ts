import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import {
  calculateBaseSalary,
  createBaseSalaryProfile,
  DEFAULT_BASE_SALARY_SETTINGS,
  reconcileSharedPosts,
  type BaseSalaryProfile,
  type BaseSalarySettings,
} from "../src/lib/baseSalary";
import {
  baseSalaryProfileValidator,
  baseSalarySettingsValidator,
} from "./baseSalaryValidators";
import {
  publicUser,
  requireAdminAnyPage,
  requireAdminPage,
} from "./lib";

const SETTINGS_KEY = "default";

function normalizeDepartmentName(name: string) {
  return name.trim().toLowerCase();
}

function isValidDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

function assertUniqueStrings(values: string[], label: string) {
  if (
    !values.length ||
    values.some((value) => !value.trim()) ||
    new Set(values.map((value) => value.trim())).size !== values.length
  ) {
    throw new Error(`La liste « ${label} » est invalide.`);
  }
}

function validateSettings(settings: BaseSalarySettings) {
  if (
    !Number.isInteger(settings.parameters.seniorityCapYears) ||
    settings.parameters.seniorityCapYears < 0 ||
    !Number.isFinite(settings.parameters.seniorityRate) ||
    settings.parameters.seniorityRate < 0 ||
    !isValidDate(settings.parameters.seniorityAsOfDate)
  ) {
    throw new Error("Les paramètres d'ancienneté sont invalides.");
  }

  const gradeNumbers = new Set<number>();
  for (const grade of settings.grades) {
    if (
      !Number.isInteger(grade.grade) ||
      grade.grade < 1 ||
      !Number.isFinite(grade.salary) ||
      grade.salary < 0 ||
      gradeNumbers.has(grade.grade)
    ) {
      throw new Error("La grille des salaires par grade est invalide.");
    }
    gradeNumbers.add(grade.grade);
  }
  if (!settings.grades.length) {
    throw new Error("La grille des salaires doit contenir au moins un grade.");
  }

  const positionKeys = new Set<string>();
  for (const position of settings.positions) {
    const key = `${position.assignment.trim()}\u0000${position.title.trim()}`;
    if (
      !position.title.trim() ||
      !settings.lists.assignment.includes(position.assignment) ||
      !gradeNumbers.has(position.grade) ||
      !Number.isFinite(position.marketMinimum) ||
      !Number.isFinite(position.marketMaximum) ||
      position.marketMinimum < 0 ||
      position.marketMaximum < position.marketMinimum ||
      positionKeys.has(key)
    ) {
      throw new Error("La liste des postes contient une valeur invalide.");
    }
    positionKeys.add(key);
  }

  const jobOptionKeys = new Set<string>();
  for (const job of settings.jobOptions) {
    const key = `${job.assignment.trim()}\u0000${job.title.trim()}`;
    if (
      !job.title.trim() ||
      !settings.lists.assignment.includes(job.assignment) ||
      jobOptionKeys.has(key)
    ) {
      throw new Error("La liste des postes disponibles est invalide.");
    }
    jobOptionKeys.add(key);
  }

  for (const row of settings.marketRows) {
    if (
      !row.title.trim() ||
      !row.department.trim() ||
      !Number.isInteger(row.grade) ||
      row.grade < 0 ||
      !Number.isFinite(row.minimum) ||
      !Number.isFinite(row.maximum) ||
      row.minimum < 0 ||
      row.maximum < row.minimum
    ) {
      throw new Error("La grille des salaires du marché est invalide.");
    }
  }

  const allowanceKeys = new Set<string>();
  const allowanceLabels = new Set<string>();
  for (const allowance of settings.allowances) {
    const label = allowance.label.trim().toLocaleLowerCase();
    if (
      !allowance.key.trim() ||
      allowance.key !== allowance.key.trim() ||
      !label ||
      allowanceKeys.has(allowance.key) ||
      allowanceLabels.has(label) ||
      !allowance.options.length
    ) {
      throw new Error("Une table de critères est invalide.");
    }
    allowanceKeys.add(allowance.key);
    allowanceLabels.add(label);
    const optionLabels = new Set<string>();
    for (const option of allowance.options) {
      const label = option.label.trim();
      if (
        !label ||
        !Number.isFinite(option.amount) ||
        option.amount < 0 ||
        optionLabels.has(label)
      ) {
        throw new Error(`Les options de « ${allowance.label} » sont invalides.`);
      }
      optionLabels.add(label);
    }
  }
  if (!settings.allowances.length) {
    throw new Error("Au moins un critère doit être conservé.");
  }

  assertUniqueStrings(settings.lists.assignment, "Affectation");
  if (
    new Set(settings.lists.assignment.map(normalizeDepartmentName)).size !==
    settings.lists.assignment.length
  ) {
    throw new Error("Les noms de départements doivent être uniques.");
  }
  assertUniqueStrings(settings.lists.bloodTypes, "Groupe sanguin");
  assertUniqueStrings(settings.lists.educationLevels, "Niveau d'étude");
  assertUniqueStrings(settings.lists.status, "Statut");
}

function validateProfile(
  profile: BaseSalaryProfile,
  settings: BaseSalarySettings
) {
  if (!Number.isInteger(profile.childCount) || profile.childCount < 0) {
    throw new Error("Le nombre d'enfants doit être un entier positif.");
  }
  if (profile.birthDate && !isValidDate(profile.birthDate)) {
    throw new Error("La date de naissance est invalide.");
  }
  if (profile.assignment && !settings.lists.assignment.includes(profile.assignment)) {
    throw new Error("L'affectation sélectionnée n'existe pas dans les paramètres.");
  }
  if (
    profile.status &&
    !settings.lists.status.includes(profile.status)
  ) {
    throw new Error("Le statut sélectionné n'existe pas dans les paramètres.");
  }
  if (
    profile.bloodType &&
    !settings.lists.bloodTypes.includes(profile.bloodType)
  ) {
    throw new Error("Le groupe sanguin sélectionné n'existe pas dans les paramètres.");
  }
  if (
    profile.educationLevel &&
    !settings.lists.educationLevels.includes(profile.educationLevel)
  ) {
    throw new Error("Le niveau d'étude sélectionné n'existe pas dans les paramètres.");
  }
  if (
    profile.position &&
    !settings.jobOptions.some(
      (position) =>
        position.title === profile.position &&
        position.assignment === profile.assignment
    )
  ) {
    throw new Error("Le poste sélectionné ne correspond pas à l'affectation.");
  }

  for (const { key } of settings.allowances) {
    const selected = profile.selections[key];
    if (
      selected &&
      !settings.allowances
        .find((allowance) => allowance.key === key)
        ?.options.some((option) => option.label === selected)
    ) {
      throw new Error("Une option sélectionnée n'existe plus dans les critères.");
    }
  }
}

export const data = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    await requireAdminPage(ctx, args.token, "admin-base-salaires");
    const settingsDoc = await ctx.db
      .query("baseSalarySettings")
      .withIndex("by_key", (q) => q.eq("key", SETTINGS_KEY))
      .unique();
    const settings = reconcileSharedPosts(
      settingsDoc?.settings ?? DEFAULT_BASE_SALARY_SETTINGS
    );
    const [users, profiles] = await Promise.all([
      ctx.db.query("users").collect(),
      ctx.db.query("baseSalaryProfiles").collect(),
    ]);
    const profilesByEmployee = new Map(
      profiles.map((profile) => [profile.employeeId, profile.profile])
    );
    const employees = users
      .filter((user) => user.role === "employee")
      .map((user) => {
        const savedProfile = profilesByEmployee.get(user._id);
        const assignedJobOption = settings.jobOptions.find(
          (job) =>
            normalizeDepartmentName(job.title) ===
            normalizeDepartmentName(user.department ?? "")
        );
        const assignment = settings.lists.assignment.includes(
          user.department ?? ""
        )
          ? user.department ?? ""
          : assignedJobOption?.assignment ?? "";
        const profile = {
          ...(savedProfile ??
            createBaseSalaryProfile({
              frenchName: user.name,
              employeeCode: user.username ?? "",
              salaryEligible: user.isActive && !user.resignedAt,
              position: assignedJobOption?.title ?? "",
              status: user.resignedAt
                ? settings.lists.status.find((item) =>
                    item.includes("استقال")
                  ) ?? settings.lists.status[0]
                : user.isActive
                  ? settings.lists.status[0] ?? ""
                  : settings.lists.status.find(
                      (item) =>
                        item.includes("إقال") || item.includes("استقال")
                    ) ?? settings.lists.status[0] ?? "",
              assignment,
            })),
          branch: user.workplace ?? savedProfile?.branch ?? "",
        };
        return {
          employee: publicUser(user),
          profile,
        };
      })
      .sort((a, b) => a.employee.name.localeCompare(b.employee.name));

    return { settings, employees };
  },
});

export const settings = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    await requireAdminAnyPage(ctx, args.token, [
      "admin-base-salaires",
      "admin-departements",
    ]);
    const settingsDoc = await ctx.db
      .query("baseSalarySettings")
      .withIndex("by_key", (q) => q.eq("key", SETTINGS_KEY))
      .unique();
    return reconcileSharedPosts(
      settingsDoc?.settings ?? DEFAULT_BASE_SALARY_SETTINGS
    );
  },
});

export const saveProfilesBatch = mutation({
  args: {
    token: v.string(),
    entries: v.array(
      v.object({
        employeeId: v.id("users"),
        profile: baseSalaryProfileValidator,
        phone: v.string(),
        email: v.string(),
        applyCalculatedSalary: v.boolean(),
      })
    ),
  },
  handler: async (ctx, args) => {
    await requireAdminPage(ctx, args.token, "admin-base-salaires");
    if (!args.entries.length) {
      throw new Error("Sélectionnez au moins un employé.");
    }
    const settingsDoc = await ctx.db
      .query("baseSalarySettings")
      .withIndex("by_key", (q) => q.eq("key", SETTINGS_KEY))
      .unique();
    const settings = reconcileSharedPosts(
      settingsDoc?.settings ?? DEFAULT_BASE_SALARY_SETTINGS
    );
    const departments = await ctx.db.query("departments").collect();
    const workplaces = await ctx.db.query("workplaces").collect();
    const postDepartments = new Map(
      departments.map((department) => [
        normalizeDepartmentName(department.name),
        { id: department._id, name: department.name },
      ] as const)
    );
    const workplacesByName = new Map(
      workplaces.map((workplace) => [
        normalizeDepartmentName(workplace.name),
        workplace,
      ] as const)
    );

    let profilesSaved = 0;
    let salariesApplied = 0;
    for (const entry of args.entries) {
      const employee = await ctx.db.get(entry.employeeId);
      if (!employee || employee.role !== "employee") {
        throw new Error("Employé introuvable.");
      }
      const email = entry.email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new Error(`L'adresse e-mail de ${employee.name} est invalide.`);
      }
      const existingEmail = await ctx.db
        .query("users")
        .withIndex("by_email", (q) => q.eq("email", email))
        .unique();
      if (existingEmail && existingEmail._id !== employee._id) {
        throw new Error(`L'adresse e-mail ${email} est déjà utilisée.`);
      }
      validateProfile(entry.profile, settings);
      const calculation = calculateBaseSalary(
        entry.profile,
        employee.hireDate,
        settings
      );
      const workplaceName = entry.profile.branch.trim();
      const workplace = workplaceName
        ? workplacesByName.get(normalizeDepartmentName(workplaceName))
        : undefined;
      if (workplaceName && !workplace) {
        throw new Error(
          `Le lieu de travail « ${workplaceName} » est introuvable.`
        );
      }
      const postName = entry.profile.position.trim();
      let postDepartment = postName
        ? postDepartments.get(normalizeDepartmentName(postName))
        : undefined;
      if (postName && !postDepartment) {
        const departmentId = await ctx.db.insert("departments", {
          name: postName,
          createdAt: Date.now(),
        });
        postDepartment = { id: departmentId, name: postName };
        postDepartments.set(normalizeDepartmentName(postName), postDepartment);
      }
      if (
        entry.applyCalculatedSalary &&
        (calculation.baseSalary01 <= 0 ||
          calculation.invalidSeniorityDate ||
          calculation.missingPosition ||
          calculation.missingGrade ||
          calculation.missingAllowances.length > 0)
      ) {
        throw new Error(
          `Le salaire de base ne peut pas être appliqué pour ${employee.name}: vérifiez le poste et les critères.`
        );
      }

      const existing = await ctx.db
        .query("baseSalaryProfiles")
        .withIndex("by_employee", (q) => q.eq("employeeId", entry.employeeId))
        .unique();
      if (existing) {
        await ctx.db.patch(existing._id, {
          profile: entry.profile,
          updatedAt: Date.now(),
        });
      } else {
        await ctx.db.insert("baseSalaryProfiles", {
          employeeId: entry.employeeId,
          profile: entry.profile,
          updatedAt: Date.now(),
        });
      }
      profilesSaved += 1;

      await ctx.db.patch(entry.employeeId, {
        phone: entry.phone.trim(),
        email,
        ...(postDepartment
          ? {
              department: postDepartment.name,
              departmentId: postDepartment.id,
            }
          : {}),
        ...(workplace
          ? {
              workplace: workplace.name,
              workplaceId: workplace._id,
            }
          : {}),
        ...(entry.applyCalculatedSalary
          ? { baseSalary: calculation.baseSalary02 }
          : {}),
      });
      if (entry.applyCalculatedSalary) {
        salariesApplied += 1;
      }
    }

    return { profilesSaved, salariesApplied };
  },
});

export const saveSettings = mutation({
  args: {
    token: v.string(),
    settings: baseSalarySettingsValidator,
    renames: v.array(
      v.object({
        from: v.string(),
        to: v.string(),
      })
    ),
  },
  handler: async (ctx, args) => {
    await requireAdminAnyPage(ctx, args.token, [
      "admin-base-salaires",
      "admin-departements",
    ]);
    const settings: BaseSalarySettings = reconcileSharedPosts(args.settings);
    const settingsDoc = await ctx.db
      .query("baseSalarySettings")
      .withIndex("by_key", (q) => q.eq("key", SETTINGS_KEY))
      .unique();
    const previousSettings = reconcileSharedPosts(
      settingsDoc?.settings ?? DEFAULT_BASE_SALARY_SETTINGS
    );
    const profiles = await ctx.db.query("baseSalaryProfiles").collect();

    const previousAssignments = new Map<string, string>();
    for (const name of previousSettings.lists.assignment) {
      previousAssignments.set(normalizeDepartmentName(name), name);
    }

    const renameByName = new Map<string, string>();
    const renameTargets = new Set<string>();
    const newAssignmentNames = new Set(
      settings.lists.assignment.map(normalizeDepartmentName)
    );
    for (const { from, to } of args.renames) {
      const source = normalizeDepartmentName(from);
      const target = normalizeDepartmentName(to);
      if (
        !source ||
        !target ||
        from.trim() === to.trim() ||
        !previousAssignments.has(source) ||
        !newAssignmentNames.has(target) ||
        (source !== target && previousAssignments.has(target)) ||
        (source !== target && newAssignmentNames.has(source)) ||
        renameByName.has(source) ||
        renameTargets.has(target)
      ) {
        throw new Error("Un renommage de service est invalide.");
      }
      renameByName.set(source, to.trim());
      renameTargets.add(target);
    }

    const removedAssignments = [...previousAssignments.entries()]
      .filter(
        ([name]) =>
          !newAssignmentNames.has(name) && !renameByName.has(name)
      )
      .map(([, name]) => name);
    for (const name of removedAssignments) {
      const normalizedName = normalizeDepartmentName(name);
      if (
        settings.jobOptions.some(
          (job) => normalizeDepartmentName(job.assignment) === normalizedName
        ) ||
        settings.positions.some(
          (position) =>
            normalizeDepartmentName(position.assignment) === normalizedName
        )
      ) {
        throw new Error(
          `Réaffectez ou supprimez d'abord les postes du service « ${name} ».`
        );
      }
      if (
        profiles.some(
          (saved) =>
            normalizeDepartmentName(saved.profile.assignment) === normalizedName
        )
      ) {
        throw new Error(
          `Le service « ${name} » est encore utilisé par des profils employés.`
        );
      }
    }

    validateSettings(settings);

    const migratedProfiles = profiles.map((saved) => {
      const assignment = renameByName.get(
        normalizeDepartmentName(saved.profile.assignment)
      );
      const profile = assignment
        ? { ...saved.profile, assignment }
        : saved.profile;
      validateProfile(profile, settings);
      return { saved, profile };
    });

    const existingPostNames = new Set(
      (await ctx.db.query("departments").collect()).map((department) =>
        normalizeDepartmentName(department.name)
      )
    );
    for (const title of new Set(
      settings.jobOptions.map((option) => option.title.trim())
    )) {
      const normalizedTitle = normalizeDepartmentName(title);
      if (title && !existingPostNames.has(normalizedTitle)) {
        await ctx.db.insert("departments", {
          name: title,
          createdAt: Date.now(),
        });
        existingPostNames.add(normalizedTitle);
      }
    }

    for (const { saved, profile } of migratedProfiles) {
      if (profile.assignment !== saved.profile.assignment) {
        await ctx.db.patch(saved._id, {
          profile,
          updatedAt: Date.now(),
        });
      }
    }

    if (settingsDoc) {
      await ctx.db.patch(settingsDoc._id, {
        settings,
        updatedAt: Date.now(),
      });
    } else {
      await ctx.db.insert("baseSalarySettings", {
        key: "default",
        settings,
        updatedAt: Date.now(),
      });
    }
    return { saved: true };
  },
});
