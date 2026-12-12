import workbookDefaults from "./baseSalaryDefaults.json";
import { APP_TIMEZONE } from "./format";

export const BASE_SALARY_ALLOWANCES = [
  { key: "nationalService", label: "Service national", source: "AA" },
  { key: "familyStatus", label: "Situation familiale", source: "BB" },
  { key: "declaration", label: "Déclaration", source: "CC" },
  { key: "residence", label: "Résidence", source: "DD" },
  { key: "workLocation", label: "Lieu de travail", source: "EE" },
  { key: "transport", label: "Transport", source: "FF" },
  { key: "distance", label: "Distance", source: "GG" },
  { key: "responsibility", label: "Responsabilité", source: "HH" },
  { key: "criterion9", label: "Critère 9", source: "II" },
  { key: "criterion10", label: "Critère 10", source: "JJ" },
  { key: "criterion11", label: "Critère 11", source: "KK" },
  { key: "criterion12", label: "Critère 12", source: "LL" },
  { key: "criterion13", label: "Critère 13", source: "MM" },
  { key: "criterion14", label: "Critère 14", source: "NN" },
  { key: "criterion15", label: "Critère 15", source: "OO" },
] as const;

export type BaseSalaryAllowanceKey = string;

export type BaseSalarySelection = Record<string, string>;

export type BaseSalaryProfile = {
  arabicName: string;
  frenchName: string;
  employeeCode: string;
  salaryEligible: boolean;
  gender: string;
  birthDate: string;
  birthplace: string;
  birthplaceCommune?: string;
  childCount: number;
  address: string;
  bloodType: string;
  previousDeclaration: string;
  socialSecurityNumber: string;
  educationLevel: string;
  specialty: string;
  status: string;
  branch: string;
  assignment: string;
  position: string;
  selections: BaseSalarySelection;
};

export type BaseSalaryOption = {
  label: string;
  amount: number;
};

export type BaseSalarySettings = {
  parameters: {
    seniorityCapYears: number;
    seniorityRate: number;
    seniorityAsOfDate: string;
  };
  grades: Array<{ grade: number; salary: number }>;
  positions: Array<{
    title: string;
    assignment: string;
    grade: number;
    marketMinimum: number;
    marketMaximum: number;
  }>;
  jobOptions: Array<{ title: string; assignment: string }>;
  marketRows: Array<{
    title: string;
    department: string;
    grade: number;
    minimum: number;
    maximum: number;
  }>;
  allowances: Array<{
    key: string;
    label: string;
    options: BaseSalaryOption[];
  }>;
  lists: {
    assignment: string[];
    bloodTypes: string[];
    educationLevels: string[];
    status: string[];
  };
};

export function postIdentityKey(assignment: string, title: string) {
  return `${assignment.trim()}\u0000${title.trim()}`;
}

export function jobOptionsFromPositions(
  positions: BaseSalarySettings["positions"]
): BaseSalarySettings["jobOptions"] {
  return positions.map(({ title, assignment }) => ({ title, assignment }));
}

/** Keep the Postes catalogue (`jobOptions`) aligned with the GS grid (`positions`). */
export function withPositionsAsPostSource(
  settings: BaseSalarySettings
): BaseSalarySettings {
  return {
    ...settings,
    jobOptions: jobOptionsFromPositions(settings.positions),
  };
}

/**
 * Apply Postes-page catalogue edits back onto the GS grid while preserving
 * grade / market values when the poste identity still matches.
 */
export function withJobOptionsAsPostSource(
  settings: BaseSalarySettings,
  jobOptions: BaseSalarySettings["jobOptions"],
  previousJobOptions: BaseSalarySettings["jobOptions"] = settings.jobOptions
): BaseSalarySettings {
  const defaultGrade = settings.grades[0]?.grade ?? 1;
  const positionsByKey = new Map(
    settings.positions.map((position) => [
      postIdentityKey(position.assignment, position.title),
      position,
    ])
  );
  const previousByIndex = previousJobOptions;

  const positions = jobOptions.map((option, index) => {
    const direct = positionsByKey.get(
      postIdentityKey(option.assignment, option.title)
    );
    if (direct) {
      return {
        ...direct,
        title: option.title,
        assignment: option.assignment,
      };
    }

    const previous = previousByIndex[index];
    if (previous) {
      const renamed = positionsByKey.get(
        postIdentityKey(previous.assignment, previous.title)
      );
      if (renamed) {
        return {
          ...renamed,
          title: option.title,
          assignment: option.assignment,
        };
      }
    }

    return {
      title: option.title,
      assignment: option.assignment,
      grade: defaultGrade,
      marketMinimum: 0,
      marketMaximum: 0,
    };
  });

  return {
    ...settings,
    positions,
    jobOptions: jobOptionsFromPositions(positions),
  };
}

/** Merge any legacy catalogue-only postes into the GS grid, then resync. */
export function reconcileSharedPosts(
  settings: BaseSalarySettings
): BaseSalarySettings {
  const defaultGrade = settings.grades[0]?.grade ?? 1;
  const keys = new Set(
    settings.positions.map((position) =>
      postIdentityKey(position.assignment, position.title)
    )
  );
  const missing = settings.jobOptions.filter(
    (option) => !keys.has(postIdentityKey(option.assignment, option.title))
  );
  if (!missing.length) {
    return withPositionsAsPostSource(settings);
  }
  return withPositionsAsPostSource({
    ...settings,
    positions: [
      ...settings.positions,
      ...missing.map((option) => ({
        title: option.title,
        assignment: option.assignment,
        grade: defaultGrade,
        marketMinimum: 0,
        marketMaximum: 0,
      })),
    ],
  });
}

export const DEFAULT_BASE_SALARY_SETTINGS: BaseSalarySettings =
  reconcileSharedPosts({
    parameters: workbookDefaults.parameters,
    grades: workbookDefaults.grades,
    positions: workbookDefaults.positions,
    jobOptions: Object.entries(workbookDefaults.jobsByAssignment).flatMap(
      ([assignment, titles]) =>
        titles.map((title) => ({ assignment, title }))
    ),
    marketRows: workbookDefaults.marketRows,
    allowances: BASE_SALARY_ALLOWANCES.map(({ key, label, source }) => ({
      key,
      label,
      options: workbookDefaults.lookups[source],
    })),
    lists: {
      assignment: workbookDefaults.lists.assignment,
      bloodTypes: workbookDefaults.lists.bloodTypes,
      educationLevels: workbookDefaults.lists.educationLevels,
      status: workbookDefaults.lists.status,
    },
  });

function emptySelections(): BaseSalarySelection {
  const selections: BaseSalarySelection = {};
  for (const { key } of BASE_SALARY_ALLOWANCES) {
    selections[key] = "";
  }
  return selections;
}

export function createBaseSalaryProfile(
  overrides: Partial<BaseSalaryProfile> = {}
): BaseSalaryProfile {
  return {
    arabicName: "",
    frenchName: "",
    employeeCode: "",
    salaryEligible: true,
    gender: "",
    birthDate: "",
    birthplace: "",
    birthplaceCommune: "",
    childCount: 0,
    address: "",
    bloodType: "",
    previousDeclaration: "",
    socialSecurityNumber: "",
    educationLevel: "",
    specialty: "",
    status: "",
    branch: "",
    assignment: "",
    position: "",
    ...overrides,
    selections: {
      ...emptySelections(),
      ...overrides.selections,
    },
  };
}

function parseDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
    ? null
    : date;
}

function yearsBetween(startDate: Date, endDate: Date) {
  if (startDate > endDate) return null;
  let years = endDate.getUTCFullYear() - startDate.getUTCFullYear();
  const monthDifference = endDate.getUTCMonth() - startDate.getUTCMonth();
  if (
    monthDifference < 0 ||
    (monthDifference === 0 &&
      endDate.getUTCDate() < startDate.getUTCDate())
  ) {
    years -= 1;
  }
  return years;
}

function dateFromTimestamp(timestamp: number) {
  if (!Number.isFinite(timestamp)) return null;
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return null;
  return parseDate(timestampToDateInput(timestamp));
}

export function calculateBaseSalary(
  profile: BaseSalaryProfile,
  hireDate: number | null | undefined,
  settings: BaseSalarySettings
) {
  const position =
    settings.positions.find(
      (item) =>
        item.title === profile.position &&
        item.assignment === profile.assignment
    ) ??
    settings.positions.find((item) => item.title === profile.position);
  const grade = position
    ? settings.grades.find((item) => item.grade === position.grade)
    : undefined;
  const baseSalary01 =
    profile.salaryEligible && position && grade ? grade.salary : 0;

  const birthDate = parseDate(profile.birthDate);
  const today = parseDate(
    new Date().toLocaleDateString("en-CA", { timeZone: APP_TIMEZONE })
  );
  const age =
    birthDate == null || today == null
      ? null
      : yearsBetween(birthDate, today);

  const hireDateValue = hireDate ? dateFromTimestamp(hireDate) : null;
  const asOfDate = parseDate(settings.parameters.seniorityAsOfDate);
  const invalidSeniorityDate = Boolean(
    hireDate &&
      (!hireDateValue ||
        (asOfDate != null &&
          yearsBetween(hireDateValue, asOfDate) === null))
  );
  const seniorityYears =
    hireDateValue == null || asOfDate == null
      ? null
      : yearsBetween(hireDateValue, asOfDate);
  const seniorityAmount =
    seniorityYears == null
      ? null
      : profile.status === settings.lists.status[0]
        ? baseSalary01 *
          settings.parameters.seniorityRate *
          Math.min(seniorityYears, settings.parameters.seniorityCapYears)
        : 0;

  const allowances: Record<string, number | null> = {};
  const missingAllowances: BaseSalaryAllowanceKey[] = [];
  for (const { key } of settings.allowances) {
    const table = settings.allowances.find((item) => item.key === key);
    const selected = profile.selections[key];
    const option = table?.options.find((item) => item.label === selected);
    allowances[key] = selected ? option?.amount ?? null : null;
    if (selected && !option) missingAllowances.push(key);
  }

  const allowancesTotal = Object.values(allowances).reduce<number>(
    (sum, amount) => sum + (amount ?? 0),
    0
  );
  const baseSalary02 =
    baseSalary01 + (seniorityAmount ?? 0) + allowancesTotal;

  return {
    age,
    baseSalary01,
    seniorityYears,
    invalidSeniorityDate,
    seniorityAmount,
    allowances,
    missingAllowances,
    missingPosition: Boolean(
      profile.salaryEligible && profile.position && !position
    ),
    missingGrade: Boolean(profile.salaryEligible && position && !grade),
    baseSalary02,
    difference: baseSalary02 - baseSalary01,
  };
}

export function timestampToDateInput(timestamp: number | null | undefined) {
  if (!timestamp) return "";
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-CA", {
    timeZone: APP_TIMEZONE,
  });
}
