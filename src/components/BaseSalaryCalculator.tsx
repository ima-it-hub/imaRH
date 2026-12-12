"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Trash2 } from "lucide-react";
import { api } from "../../convex/_generated/api";
import { FeedbackNotification } from "@/components/FeedbackNotifications";
import { PageShell } from "@/components/PageShell";
import { RequireAuth } from "@/components/RequireAuth";
import {
  Card,
  Field,
  PrimaryButton,
  SecondaryButton,
  inputClass,
} from "@/components/ui";
import algerianCommunes from "@/lib/algerianCommunes.json";
import { useAuth } from "@/lib/auth";
import { moneyDZD, todayISOLocal } from "@/lib/format";
import {
  calculateBaseSalary,
  createBaseSalaryProfile,
  DEFAULT_BASE_SALARY_SETTINGS,
  reconcileSharedPosts,
  timestampToDateInput,
  withPositionsAsPostSource,
  type BaseSalaryAllowanceKey,
  type BaseSalaryProfile,
  type BaseSalarySettings,
} from "@/lib/baseSalary";

type TextProfileKey = Exclude<
  keyof BaseSalaryProfile,
  "salaryEligible" | "childCount" | "selections"
>;
type SheetKey =
  | "market"
  | "salaryScale"
  | "allowances"
  | "salaryStatement"
  | "jobOffer"
  | "contract";

const ALGERIAN_WILAYAS = algerianCommunes.map((wilaya) => wilaya.name);

const SHEETS: Array<{ key: SheetKey; label: string }> = [
  { key: "market", label: "GS-marché" },
  { key: "salaryScale", label: "GS" },
  { key: "allowances", label: "Tableaux" },
  // { key: "salaryStatement", label: "كشف الأجرة" },
  { key: "jobOffer", label: "Offre" },
  { key: "contract", label: "Contrat" },
];

const SHEET_TITLES: Record<SheetKey, string> = {
  market: "GS-marché — salaires du marché",
  salaryScale: "GS — grille salariale",
  allowances: "critères et listes",
  salaryStatement: "كشف الأجرة — aperçu du salaire",
  jobOffer: "عرض عمل — Offre d'emploi",
  contract: "aperçu du contrat",
};

const gridInputClass =
  "w-full min-w-0 rounded-md border border-zinc-200 bg-white px-2 py-1.5 text-xs text-zinc-800 outline-none transition focus:border-[#0088E8] focus:ring-2 focus:ring-[#0088E8]/20";

const sheetCellClass =
  "w-full min-w-0 border-0 bg-transparent px-1.5 py-1 text-[11px] text-zinc-900 outline-none focus:bg-sky-50 focus:ring-1 focus:ring-inset focus:ring-[#0088E8]";

const GS_ASSIGNMENT_TONES: Record<string, { cell: string; header: string }> = {
  Log: { cell: "bg-sky-100 text-sky-950", header: "bg-sky-600 text-white" },
  Vente: { cell: "bg-teal-100 text-teal-950", header: "bg-teal-600 text-white" },
  Vent: { cell: "bg-teal-100 text-teal-950", header: "bg-teal-600 text-white" },
  Achat: { cell: "bg-indigo-100 text-indigo-950", header: "bg-rose-600 text-white" },
  Finance: { cell: "bg-slate-100 text-slate-900", header: "bg-stone-600 text-white" },
  DG: { cell: "bg-violet-100 text-violet-950", header: "bg-violet-700 text-white" },
  DRH: { cell: "bg-fuchsia-100 text-fuchsia-950", header: "bg-fuchsia-700 text-white" },
};

function assignmentTone(assignment: string) {
  return (
    GS_ASSIGNMENT_TONES[assignment] ?? {
      cell: "bg-zinc-100 text-zinc-900",
      header: "bg-zinc-600 text-white",
    }
  );
}

const OFFER_ALLOWANCE_AR: Record<string, string> = {
  nationalService: "الخدمة الوطنية",
  familyStatus: "الحالة العائلية",
  declaration: "التصريح",
  residence: "الإقامة",
  workLocation: "مكان العمل",
  transport: "منحة النقل",
  distance: "منحة البعد",
  responsibility: "منحة المسؤولية",
  criterion9: "المعيار 9",
  criterion10: "المعيار 10",
  criterion11: "المعيار 11",
  criterion12: "المعيار 12",
  criterion13: "المعيار 13",
  criterion14: "المعيار 14",
  criterion15: "المعيار 15",
};

function formatOfferMoney(value: number) {
  return value.toLocaleString("fr-DZ", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function salaryForGsPost(
  settings: BaseSalarySettings,
  post: BaseSalarySettings["positions"][number] | null | undefined
) {
  if (!post) return 0;
  const grade = settings.grades.find((item) => item.grade === post.grade);
  return grade?.salary ?? 0;
}

type OfferDraft = {
  date: string;
  candidateName: string;
  assignment: string;
  probationPostKey: string;
  afterPostKey: string;
  selections: Record<string, string>;
};

function createOfferDraft(settings: BaseSalarySettings): OfferDraft {
  return {
    date: todayISOLocal(),
    candidateName: "",
    assignment: settings.lists.assignment[0] ?? "",
    probationPostKey: "",
    afterPostKey: "",
    selections: Object.fromEntries(
      settings.allowances.map((allowance) => [allowance.key, ""])
    ),
  };
}

function findGsPostByKey(
  posts: BaseSalarySettings["positions"],
  key: string
) {
  if (!key) return null;
  return (
    posts.find(
      (position) => `${position.assignment}|||${position.title}` === key
    ) ?? null
  );
}

function allowanceAmount(
  settings: BaseSalarySettings,
  key: string,
  selected: string
) {
  if (!selected) return 0;
  const table = settings.allowances.find((item) => item.key === key);
  return table?.options.find((option) => option.label === selected)?.amount ?? 0;
}

const DEFAULT_GRADE_SALARY_STEP = 2500;

function inferGradeSalaryStep(
  grades: Array<{ grade: number; salary: number }>
) {
  const sorted = [...grades].sort((a, b) => b.grade - a.grade);
  if (sorted.length < 2) return DEFAULT_GRADE_SALARY_STEP;
  const deltas = sorted
    .slice(0, -1)
    .map((item, index) => item.salary - sorted[index + 1]!.salary)
    .filter((delta) => Number.isFinite(delta) && delta > 0);
  if (!deltas.length) return DEFAULT_GRADE_SALARY_STEP;
  const counts = new Map<number, number>();
  for (const delta of deltas) {
    counts.set(delta, (counts.get(delta) ?? 0) + 1);
  }
  let best = DEFAULT_GRADE_SALARY_STEP;
  let bestCount = 0;
  for (const [delta, count] of counts) {
    if (count > bestCount) {
      best = delta;
      bestCount = count;
    }
  }
  return best;
}

function applyGradeSalaryStep(
  grades: Array<{ grade: number; salary: number }>,
  step: number,
  maxSalary?: number
) {
  if (!grades.length) return grades;
  const maxGrade = Math.max(...grades.map((item) => item.grade));
  const top =
    maxSalary ??
    grades.find((item) => item.grade === maxGrade)?.salary ??
    0;
  const safeStep = Number.isFinite(step) ? Math.max(0, step) : 0;
  return grades.map((item) => ({
    ...item,
    salary: Math.max(0, top - (maxGrade - item.grade) * safeStep),
  }));
}

const COLUMN_TONES = {
  slate:
    "bg-slate-100 text-slate-800 before:absolute before:inset-x-0 before:top-0 before:h-[3px] before:bg-slate-700",
  violet:
    "bg-violet-50 text-violet-900 before:absolute before:inset-x-0 before:top-0 before:h-[3px] before:bg-violet-600",
  cyan:
    "bg-cyan-50 text-cyan-950 before:absolute before:inset-x-0 before:top-0 before:h-[3px] before:bg-cyan-600",
  indigo:
    "bg-indigo-50 text-indigo-950 before:absolute before:inset-x-0 before:top-0 before:h-[3px] before:bg-indigo-600",
  teal:
    "bg-teal-50 text-teal-950 before:absolute before:inset-x-0 before:top-0 before:h-[3px] before:bg-teal-700",
  sky:
    "bg-sky-100 text-sky-950 before:absolute before:inset-x-0 before:top-0 before:h-[3px] before:bg-sky-600",
  emerald:
    "bg-emerald-100 text-emerald-950 before:absolute before:inset-x-0 before:top-0 before:h-[3px] before:bg-emerald-600",
  amber:
    "bg-amber-100 text-amber-950 before:absolute before:inset-x-0 before:top-0 before:h-[3px] before:bg-amber-500",
} as const;

function columnHeaderClass(
  tone: keyof typeof COLUMN_TONES,
  extra = ""
) {
  return `!sticky top-0 z-20 border-b border-r border-zinc-200/80 px-2 py-2 text-left text-[11px] font-semibold leading-snug before:content-[''] ${COLUMN_TONES[tone]} ${extra}`;
}

function percentShare(part: number, total: number) {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, (part / total) * 100));
}

function optionList(values: string[], selectedValue: string) {
  const options = values.includes(selectedValue)
    ? values
    : selectedValue
      ? [selectedValue, ...values]
      : values;
  return options;
}

export function BaseSalaryCalculator() {
  const { token } = useAuth();
  const data = useQuery(
    api.baseSalary.data,
    token ? { token } : "skip"
  );
  const workplaces = useQuery(
    api.workplaces.listOptions,
    token ? { token } : "skip"
  );
  const saveProfilesBatch = useMutation(api.baseSalary.saveProfilesBatch);
  const saveSettingsMutation = useMutation(api.baseSalary.saveSettings);

  const [profileDrafts, setProfileDrafts] = useState<
    Record<string, BaseSalaryProfile>
  >({});
  const [contactDrafts, setContactDrafts] = useState<
    Record<string, { phone: string; email: string }>
  >({});
  const [settingsDraft, setSettingsDraft] =
    useState<BaseSalarySettings | null>(null);
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState("");
  const [templateEmployeeId, setTemplateEmployeeId] = useState("");
  const [activeSheet, setActiveSheet] = useState<SheetKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [gradeSalaryStep, setGradeSalaryStep] = useState(
    DEFAULT_GRADE_SALARY_STEP
  );
  const gradeStepInitialized = useRef(false);
  const [offerDraft, setOfferDraft] = useState<OfferDraft | null>(null);

  const settings = useMemo(
    () =>
      reconcileSharedPosts(
        settingsDraft ?? data?.settings ?? DEFAULT_BASE_SALARY_SETTINGS
      ),
    [settingsDraft, data?.settings]
  );

  const gsPosts = useMemo(
    () =>
      settings.positions.filter(
        (position) => position.title.trim().length > 0
      ),
    [settings.positions]
  );

  useEffect(() => {
    if (gradeStepInitialized.current || !data?.settings?.grades?.length) return;
    setGradeSalaryStep(inferGradeSalaryStep(data.settings.grades));
    gradeStepInitialized.current = true;
  }, [data?.settings?.grades]);
  const rows = useMemo(
    () =>
      (data?.employees ?? []).map(({ employee, profile }) => {
        const draft =
          profileDrafts[employee._id] ?? createBaseSalaryProfile(profile);
        return {
          employee,
          profile: draft,
          calculation: calculateBaseSalary(draft, employee.hireDate, settings),
        };
      }),
    [data, profileDrafts, settings]
  );

  const filteredRows = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    if (!needle) return rows;
    return rows.filter(({ employee, profile }) =>
      [
        employee.name,
        employee.email,
        profile.arabicName,
        profile.frenchName,
        profile.employeeCode,
      ].some((value) => value.toLocaleLowerCase().includes(needle))
    );
  }, [rows, search]);

  const selectedRows = rows.filter(
    ({ employee }) => selectedIds[employee._id] === true
  );
  const templateRow =
    rows.find(({ employee }) => employee._id === templateEmployeeId) ?? rows[0];
  const selectedCount = selectedRows.length;
  const tableSnapshot = useMemo(() => {
    let eligible = 0;
    let male = 0;
    let female = 0;
    let incomplete = 0;
    const salaries: number[] = [];
    const differences: number[] = [];
    const seniorities: number[] = [];

    for (const { profile, calculation } of filteredRows) {
      if (profile.salaryEligible) eligible += 1;
      if (profile.gender === "Male") male += 1;
      else if (profile.gender === "Female") female += 1;

      const blocked =
        calculation.invalidSeniorityDate ||
        calculation.missingPosition ||
        calculation.missingGrade ||
        calculation.missingAllowances.length > 0 ||
        (profile.salaryEligible && !profile.position);
      if (blocked) incomplete += 1;
      else if (calculation.baseSalary02 > 0) {
        salaries.push(calculation.baseSalary02);
        differences.push(calculation.difference);
      }
      if (calculation.seniorityYears != null) {
        seniorities.push(calculation.seniorityYears);
      }
    }

    const average = (values: number[]) =>
      values.length
        ? values.reduce((sum, value) => sum + value, 0) / values.length
        : null;

    return {
      total: filteredRows.length,
      eligible,
      male,
      female,
      unspecified: filteredRows.length - male - female,
      incomplete,
      avgSalary: average(salaries),
      minSalary: salaries.length ? Math.min(...salaries) : null,
      maxSalary: salaries.length ? Math.max(...salaries) : null,
      avgDifference: average(differences),
      avgSeniority: average(seniorities),
      seniorityCap: settings.parameters.seniorityCapYears,
    };
  }, [filteredRows, settings.parameters.seniorityCapYears]);

  function updateTextField<K extends TextProfileKey>(
    employeeId: string,
    field: K,
    value: string
  ) {
    setProfileDrafts((previous) => {
      const current =
        previous[employeeId] ??
        createBaseSalaryProfile(
          data?.employees.find(({ employee }) => employee._id === employeeId)
            ?.profile
        );
      return {
        ...previous,
        [employeeId]: { ...current, [field]: value },
      };
    });
  }

  function updateProfile(
    employeeId: string,
    update: (profile: BaseSalaryProfile) => BaseSalaryProfile
  ) {
    setProfileDrafts((previous) => {
      const current =
        previous[employeeId] ??
        createBaseSalaryProfile(
          data?.employees.find(({ employee }) => employee._id === employeeId)
            ?.profile
        );
      return { ...previous, [employeeId]: update(current) };
    });
  }

  function updateSettings(
    update: (current: BaseSalarySettings) => BaseSalarySettings
  ) {
    setSettingsDirty(true);
    setSettingsDraft((current) =>
      update(current ?? data?.settings ?? DEFAULT_BASE_SALARY_SETTINGS)
    );
  }

  async function onSaveProfiles(applyCalculatedSalary: boolean) {
    if (!token || !selectedRows.length) {
      setError("Sélectionnez au moins un employé.");
      return;
    }
    if (settingsDirty) {
      setError("Enregistrez d'abord les paramètres des fenêtres ouvertes.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await saveProfilesBatch({
        token,
        entries: selectedRows.map(({ employee, profile }) => ({
          employeeId: employee._id,
          profile,
          phone: contactDrafts[employee._id]?.phone ?? employee.phone,
          email: contactDrafts[employee._id]?.email ?? employee.email,
          applyCalculatedSalary,
        })),
      });
      setMessage(
        `${result.profilesSaved} profil(s) enregistré(s). ${result.salariesApplied} salaire(s) de base 02 appliqué(s) aux profils des employés; les salaires mensuels déjà enregistrés n'ont pas été modifiés.`
      );
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : "Erreur d'enregistrement."
      );
    } finally {
      setBusy(false);
    }
  }

  async function onSaveSettings() {
    if (!token) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await saveSettingsMutation({
        token,
        settings,
        renames: [],
      });
      setMessage("Les paramètres du calcul ont été enregistrés.");
      setSettingsDirty(false);
      setActiveSheet(null);
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : "Erreur d'enregistrement."
      );
    } finally {
      setBusy(false);
    }
  }

  function changeStringList(
    key: keyof BaseSalarySettings["lists"],
    index: number,
    value: string
  ) {
    updateSettings((current) => ({
      ...current,
      lists: {
        ...current.lists,
        [key]: current.lists[key].map((item, itemIndex) =>
          itemIndex === index ? value : item
        ),
      },
    }));
  }

  function addStringListItem(key: keyof BaseSalarySettings["lists"]) {
    updateSettings((current) => ({
      ...current,
      lists: { ...current.lists, [key]: [...current.lists[key], ""] },
    }));
  }

  function removeStringListItem(
    key: keyof BaseSalarySettings["lists"],
    index: number
  ) {
    updateSettings((current) => ({
      ...current,
      lists: {
        ...current.lists,
        [key]: current.lists[key].filter((_, itemIndex) => itemIndex !== index),
      },
    }));
  }

  function updatePosition(
    index: number,
    update: Partial<BaseSalarySettings["positions"][number]>
  ) {
    updateSettings((current) =>
      withPositionsAsPostSource({
      ...current,
      positions: current.positions.map((position, itemIndex) =>
        itemIndex === index ? { ...position, ...update } : position
      ),
      })
    );
  }

  function updateMarketRow(
    index: number,
    update: Partial<BaseSalarySettings["marketRows"][number]>
  ) {
    updateSettings((current) => ({
      ...current,
      marketRows: current.marketRows.map((row, itemIndex) =>
        itemIndex === index ? { ...row, ...update } : row
      ),
    }));
  }

  function updateGrade(
    index: number,
    update: Partial<BaseSalarySettings["grades"][number]>
  ) {
    updateSettings((current) => {
      const nextGrades = current.grades.map((grade, itemIndex) =>
        itemIndex === index ? { ...grade, ...update } : grade
      );
      const maxGradeValue = Math.max(...nextGrades.map((item) => item.grade));
      const edited = nextGrades[index];
      const touchesMaxSalary =
        edited != null &&
        edited.grade === maxGradeValue &&
        update.salary !== undefined;

      return {
        ...current,
        grades: touchesMaxSalary
          ? applyGradeSalaryStep(nextGrades, gradeSalaryStep, update.salary)
          : nextGrades,
      };
    });
  }

  function updateGradeSalaryStep(step: number) {
    const safeStep = Number.isFinite(step) ? Math.max(0, step) : 0;
    setGradeSalaryStep(safeStep);
    updateSettings((current) => ({
      ...current,
      grades: applyGradeSalaryStep(current.grades, safeStep),
    }));
  }

  function updateAllowanceOption(
    key: BaseSalaryAllowanceKey,
    index: number,
    update: Partial<{ label: string; amount: number }>
  ) {
    updateSettings((current) => ({
      ...current,
      allowances: current.allowances.map((allowance) =>
        allowance.key === key
          ? {
              ...allowance,
              options: allowance.options.map((option, itemIndex) =>
                itemIndex === index ? { ...option, ...update } : option
              ),
            }
          : allowance
      ),
    }));
  }

  function updateAllowanceLabel(key: BaseSalaryAllowanceKey, label: string) {
    updateSettings((current) => ({
      ...current,
      allowances: current.allowances.map((allowance) =>
        allowance.key === key ? { ...allowance, label } : allowance
      ),
    }));
  }

  function addAllowance() {
    updateSettings((current) => ({
      ...current,
      allowances: [
        ...current.allowances,
        {
          key: `custom_${crypto.randomUUID()}`,
          label: "Nouveau critère",
          options: [{ label: "Nouvelle option", amount: 0 }],
        },
      ],
    }));
  }

  function removeAllowance(key: BaseSalaryAllowanceKey) {
    updateSettings((current) => ({
      ...current,
      allowances: current.allowances.filter(
        (allowance) => allowance.key !== key
      ),
    }));
  }

  function addAllowanceOption(key: BaseSalaryAllowanceKey) {
    updateSettings((current) => ({
      ...current,
      allowances: current.allowances.map((allowance) =>
        allowance.key === key
          ? {
              ...allowance,
              options: [...allowance.options, { label: "", amount: 0 }],
            }
          : allowance
      ),
    }));
  }

  function removeAllowanceOption(key: BaseSalaryAllowanceKey, index: number) {
    updateSettings((current) => ({
      ...current,
      allowances: current.allowances.map((allowance) =>
        allowance.key === key
          ? {
              ...allowance,
              options: allowance.options.filter(
                (_, itemIndex) => itemIndex !== index
              ),
            }
          : allowance
      ),
    }));
  }

  function updateSalaryParameter(
    key: keyof BaseSalarySettings["parameters"],
    value: number | string
  ) {
    updateSettings((current) => ({
      ...current,
      parameters: { ...current.parameters, [key]: value },
    }));
  }

  function renderTextCell(
    employeeId: string,
    profile: BaseSalaryProfile,
    key: TextProfileKey,
    label: string,
    type: "text" | "date" = "text",
    sticky = false
  ) {
    return (
      <td
        key={key}
        className={
            sticky
            ? "sticky left-24 z-20 w-48 min-w-48 max-w-48 border-r-2 border-slate-300 bg-inherit p-2 shadow-[4px_0_10px_-6px_rgba(15,23,42,0.35)]"
            : "min-w-40 border-r border-zinc-100 p-2"
        }
      >
        <input
          aria-label={`${label} — ${profile.frenchName}`}
          className={gridInputClass + " min-w-36"}
          type={type}
          value={profile[key]}
          onChange={(event) =>
            updateTextField(employeeId, key, event.target.value)
          }
        />
      </td>
    );
  }

  function renderSelectCell(
    employeeId: string,
    profile: BaseSalaryProfile,
    key: "bloodType" | "educationLevel" | "status",
    label: string,
    options: string[]
  ) {
    return (
      <td key={key} className="min-w-36 border-r border-zinc-100 p-2">
        <select
          aria-label={`${label} — ${profile.frenchName}`}
          className={gridInputClass + " min-w-32"}
          value={profile[key]}
          onChange={(event) =>
            updateTextField(employeeId, key, event.target.value)
          }
        >
          <option value="">—</option>
          {optionList(options, profile[key]).map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </td>
    );
  }

  function renderSettingsSheet() {
    if (!activeSheet) return null;
    const settingsDraft = settings;

    if (activeSheet === "salaryScale") {
      const gradeSalaryByGrade = new Map(
        settingsDraft.grades.map((item) => [item.grade, item.salary])
      );
      const gradesDescending = [...settingsDraft.grades].sort(
        (a, b) => b.grade - a.grade
      );
      const assignmentColumns = settingsDraft.lists.assignment;
      const matrixByAssignment = Object.fromEntries(
        assignmentColumns.map((assignment) => {
          const byGrade = new Map<number, string[]>();
          for (const position of settingsDraft.positions) {
            if (position.assignment !== assignment) continue;
            const titles = byGrade.get(position.grade) ?? [];
            titles.push(position.title || "—");
            byGrade.set(position.grade, titles);
          }
          return [assignment, byGrade] as const;
        })
      );

      return (
        <div className="flex h-full min-h-0 flex-col gap-3">
          <div className="flex shrink-0 flex-wrap items-stretch overflow-hidden rounded border border-emerald-700/30">
            <div className="flex items-center bg-emerald-700 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-white">
              Ancienneté
            </div>
            <label className="flex min-w-40 flex-1 items-center gap-2 border-l border-emerald-700/20 bg-emerald-50 px-2 py-1">
              <span className="whitespace-nowrap text-[10px] font-semibold uppercase text-emerald-900">
                Date calcul
              </span>
                <input
                  type="date"
                className={sheetCellClass + " bg-white"}
                  value={settingsDraft.parameters.seniorityAsOfDate}
                  onChange={(event) =>
                  updateSalaryParameter("seniorityAsOfDate", event.target.value)
                }
              />
            </label>
            <label className="flex min-w-28 flex-1 items-center gap-2 border-l border-emerald-700/20 bg-emerald-50 px-2 py-1">
              <span className="whitespace-nowrap text-[10px] font-semibold uppercase text-emerald-900">
                Plafond
              </span>
                <input
                  type="number"
                  min={0}
                className={sheetCellClass + " bg-white text-right tabular-nums"}
                  value={settingsDraft.parameters.seniorityCapYears}
                  onChange={(event) =>
                    updateSalaryParameter(
                      "seniorityCapYears",
                      Number(event.target.value)
                    )
                  }
                />
            </label>
            <label className="flex min-w-32 flex-1 items-center gap-2 border-l border-emerald-700/20 bg-emerald-50 px-2 py-1">
              <span className="whitespace-nowrap text-[10px] font-semibold uppercase text-emerald-900">
                Taux %
              </span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                className={sheetCellClass + " bg-white text-right tabular-nums"}
                  value={settingsDraft.parameters.seniorityRate * 100}
                  onChange={(event) =>
                    updateSalaryParameter(
                      "seniorityRate",
                      Number(event.target.value) / 100
                    )
                  }
                />
            </label>
            <div className="flex flex-wrap items-center gap-2 border-l border-emerald-700/20 bg-white px-2 py-1">
              <button
                type="button"
                className="rounded border border-zinc-300 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50"
                onClick={() =>
                  updateSettings((current) =>
                    withPositionsAsPostSource({
                    ...current,
                      positions: [
                        ...current.positions,
                        {
                          title: "",
                          assignment: current.lists.assignment[0] ?? "",
                          grade: current.grades[0]?.grade ?? 1,
                          marketMinimum: 0,
                          marketMaximum: 0,
                        },
                      ],
                    })
                  )
                }
              >
                + Ligne GS
              </button>
              <button
                type="button"
                className="rounded border border-zinc-300 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50"
                onClick={() =>
                  updateSettings((current) => {
                    const maxGrade = Math.max(
                      0,
                      ...current.grades.map((item) => item.grade)
                    );
                    const maxSalary =
                      current.grades.find((item) => item.grade === maxGrade)
                        ?.salary ?? 0;
                    return {
                    ...current,
                      grades: applyGradeSalaryStep(
                        [
                          ...current.grades,
                          {
                            grade: maxGrade + 1,
                            salary: maxSalary + gradeSalaryStep,
                          },
                        ],
                        gradeSalaryStep,
                        maxSalary + gradeSalaryStep
                      ),
                    };
                  })
                }
              >
                + Grade
              </button>
            </div>
          </div>

          <div className="grid min-h-0 flex-1 gap-3 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,1fr)]">
            <div className="min-h-0 overflow-auto rounded border border-zinc-300 bg-white">
              <table className="w-max min-w-full border-separate border-spacing-0 text-[11px]">
                <thead>
                  <tr>
                    {[
                      { label: "N°", className: "w-10 min-w-10 text-center" },
                      { label: "Poste", className: "min-w-52 text-right" },
                      { label: "Dpt", className: "min-w-24" },
                      { label: "Grade", className: "min-w-16 text-center" },
                      { label: "Salaire", className: "min-w-24 text-right" },
                      { label: "Min marché", className: "min-w-28 text-right" },
                      { label: "Max marché", className: "min-w-28 text-right" },
                      { label: "", className: "w-8 min-w-8" },
                    ].map((column) => (
                      <th
                        key={column.label || "actions"}
                        className={`sticky top-0 z-20 border-b border-r border-emerald-800/40 bg-emerald-700 px-2 py-1.5 font-semibold text-white ${column.className}`}
                      >
                        {column.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {settingsDraft.positions.map((position, index) => {
                    const tone = assignmentTone(position.assignment);
                    const salary =
                      gradeSalaryByGrade.get(position.grade) ?? null;
                    return (
                    <tr
                      key={`gs-position-${index}`}
                        className="odd:bg-white even:bg-zinc-50/80"
                    >
                        <td className="border-b border-r border-zinc-200 px-2 py-0.5 text-center tabular-nums text-zinc-500">
                          {index + 1}
                        </td>
                        <td className="border-b border-r border-zinc-200 p-0">
                        <input
                            dir="rtl"
                            className={
                              sheetCellClass + " text-right font-medium"
                            }
                          value={position.title}
                          onChange={(event) =>
                              updatePosition(index, {
                                title: event.target.value,
                              })
                          }
                        />
                      </td>
                        <td className={`border-b border-r border-zinc-200 p-0 ${tone.cell}`}>
                        <select
                            className={
                              sheetCellClass +
                              " cursor-pointer bg-transparent font-semibold"
                            }
                          value={position.assignment}
                          onChange={(event) =>
                            updatePosition(index, {
                              assignment: event.target.value,
                            })
                          }
                        >
                            {optionList(
                              settingsDraft.lists.assignment,
                              position.assignment
                            ).map((assignment) => (
                            <option key={assignment} value={assignment}>
                              {assignment}
                            </option>
                          ))}
                        </select>
                      </td>
                        <td className="border-b border-r border-zinc-200 bg-lime-100 p-0">
                        <select
                            className={
                              sheetCellClass +
                              " cursor-pointer bg-transparent text-center font-semibold tabular-nums"
                            }
                          value={position.grade}
                          onChange={(event) =>
                            updatePosition(index, {
                              grade: Number(event.target.value),
                            })
                          }
                        >
                          {settingsDraft.grades.map((grade) => (
                            <option key={grade.grade} value={grade.grade}>
                              {grade.grade}
                            </option>
                          ))}
                        </select>
                      </td>
                        <td className="border-b border-r border-zinc-200 bg-amber-50 px-2 py-1 text-right font-semibold tabular-nums text-amber-950">
                          {salary == null
                            ? "—"
                            : salary.toLocaleString("fr-DZ")}
                        </td>
                        <td className="border-b border-r border-zinc-200 bg-amber-50/70 p-0">
                        <input
                          type="number"
                          min={0}
                            className={
                              sheetCellClass + " text-right tabular-nums"
                            }
                          value={position.marketMinimum}
                          onChange={(event) =>
                            updatePosition(index, {
                              marketMinimum: Number(event.target.value),
                            })
                          }
                        />
                      </td>
                        <td className="border-b border-r border-zinc-200 bg-amber-50/70 p-0">
                        <input
                          type="number"
                          min={0}
                            className={
                              sheetCellClass + " text-right tabular-nums"
                            }
                          value={position.marketMaximum}
                          onChange={(event) =>
                            updatePosition(index, {
                              marketMaximum: Number(event.target.value),
                            })
                          }
                        />
                      </td>
                        <td className="border-b border-zinc-200 p-0 text-center">
                          <button
                            type="button"
                            aria-label={`Supprimer le poste ${position.title || index + 1}`}
                            className="inline-flex h-7 w-7 items-center justify-center text-zinc-400 hover:text-red-600"
                            onClick={() =>
                              updateSettings((current) =>
                                withPositionsAsPostSource({
                                  ...current,
                                  positions: current.positions.filter(
                                    (_, itemIndex) => itemIndex !== index
                                  ),
                                })
                              )
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex min-h-0 flex-col gap-3 overflow-auto">
              <div className="overflow-auto rounded border border-zinc-300 bg-white">
                <div className="flex flex-wrap items-center gap-2 border-b border-sky-900/20 bg-sky-50 px-2 py-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-sky-900">
                    Écart grades
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={100}
                    aria-label="Différence de salaire entre grades"
                    className={
                      sheetCellClass +
                      " w-24 rounded border border-sky-200 bg-white text-right font-semibold tabular-nums"
                    }
                    value={gradeSalaryStep}
                    onChange={(event) =>
                      updateGradeSalaryStep(Number(event.target.value))
                    }
                  />
                  <span className="text-[10px] text-sky-800">
                    Max → max − écart → … → min
                  </span>
                </div>
                <table className="w-full border-separate border-spacing-0 text-[11px]">
                  <thead>
                    <tr>
                      <th className="sticky top-0 z-10 border-b border-r border-sky-900/30 bg-sky-700 px-2 py-1.5 text-left font-semibold text-white">
                        Grade
                      </th>
                      <th className="sticky top-0 z-10 border-b border-sky-900/30 bg-sky-700 px-2 py-1.5 text-right font-semibold text-white">
                        Salaire mensuel
                      </th>
                      <th className="sticky top-0 z-10 w-8 border-b border-sky-900/30 bg-sky-700" />
                    </tr>
                  </thead>
                  <tbody>
                    {gradesDescending.map((grade) => {
                      const index = settingsDraft.grades.findIndex(
                        (item) => item.grade === grade.grade
                      );
                      const maxGradeNumber = gradesDescending[0]?.grade ?? grade.grade;
                      const isMaxGrade = grade.grade === maxGradeNumber;
                      const stepsFromMax = maxGradeNumber - grade.grade;
                      return (
                        <tr
                          key={`grade-scale-${grade.grade}-${index}`}
                          className="odd:bg-white even:bg-sky-50/50"
                        >
                          <td className="border-b border-r border-zinc-200 bg-sky-700/90 p-0">
                            <input
                              type="number"
                              className={
                                sheetCellClass +
                                " text-center font-bold tabular-nums text-white"
                              }
                              value={grade.grade}
                              onChange={(event) =>
                                updateGrade(index, {
                                  grade: Number(event.target.value),
                                })
                              }
                            />
                          </td>
                          <td
                            className={`border-b border-r border-zinc-200 p-0 ${
                              isMaxGrade ? "" : "bg-sky-50/80"
                            }`}
                          >
                            <input
                              type="number"
                              min={0}
                              readOnly={!isMaxGrade}
                              title={
                                isMaxGrade
                                  ? "Salaire du grade max — modifie toute la grille"
                                  : `Calculé : grade max − ${stepsFromMax} × ${gradeSalaryStep}`
                              }
                              className={
                                sheetCellClass +
                                " text-right font-semibold tabular-nums " +
                                (isMaxGrade
                                  ? ""
                                  : "cursor-default text-sky-950/80")
                              }
                              value={grade.salary}
                              onChange={(event) =>
                                updateGrade(index, {
                                  salary: Number(event.target.value),
                                })
                              }
                            />
                          </td>
                          <td className="border-b border-zinc-200 text-center">
                            <button
                              type="button"
                              aria-label={`Supprimer le grade ${grade.grade}`}
                              className="inline-flex h-7 w-7 items-center justify-center text-zinc-400 hover:text-red-600"
                              disabled={settingsDraft.grades.length <= 1}
                              onClick={() =>
                                updateSettings((current) => {
                                  const remaining = current.grades.filter(
                                    (_, itemIndex) => itemIndex !== index
                                  );
                                  return {
                                    ...current,
                                    grades: applyGradeSalaryStep(
                                      remaining,
                                      gradeSalaryStep
                                    ),
                                  };
                                })
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="min-h-0 flex-1 overflow-auto rounded border border-zinc-300 bg-white">
                <table className="w-max min-w-full border-separate border-spacing-0 text-[11px]">
                  <thead>
                    <tr>
                      <th className="sticky top-0 z-10 border-b border-r border-sky-900/40 bg-sky-800 px-2 py-1.5 font-semibold text-white">
                        Grade
                      </th>
                      {assignmentColumns.map((assignment) => (
                        <th
                          key={`matrix-h-${assignment}`}
                          className={`sticky top-0 z-10 border-b border-r border-black/10 px-2 py-1.5 text-left font-semibold ${assignmentTone(assignment).header}`}
                        >
                          {assignment === "Vente" ? "Vent" : assignment}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {gradesDescending.map((grade) => (
                      <tr key={`matrix-row-${grade.grade}`}>
                        <td className="border-b border-r border-zinc-200 bg-sky-700 px-2 py-1 text-center font-bold tabular-nums text-white">
                          {grade.grade}
                        </td>
                        {assignmentColumns.map((assignment) => {
                          const titles =
                            matrixByAssignment[assignment]?.get(grade.grade) ??
                            [];
                          return (
                            <td
                              key={`matrix-${assignment}-${grade.grade}`}
                              dir="rtl"
                              className={`border-b border-r border-zinc-200 px-2 py-1 align-top text-right leading-snug ${
                                titles.length
                                  ? assignmentTone(assignment).cell
                                  : "bg-white text-zinc-300"
                              }`}
                            >
                              {titles.length ? titles.join(" · ") : ""}
                            </td>
                          );
                        })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </div>
          </div>

          <p className="shrink-0 text-[11px] text-zinc-500">
            Le salaire de base 01 lit le poste dans la grille GS, puis applique
            le salaire du grade. Les postes sont partagés avec la page Postes :
            tout ajout, modification ou suppression est synchronisé des deux
            côtés.
          </p>
        </div>
      );
    }

    if (activeSheet === "market") {
      const departments = Array.from(
        new Set([
          ...settingsDraft.lists.assignment,
          ...settingsDraft.marketRows.map((row) => row.department),
        ])
      ).filter(Boolean);
      const marketByDepartment = Object.fromEntries(
        departments.map((department) => [
          department,
          settingsDraft.marketRows.filter(
            (row) => row.department === department
          ),
        ])
      );

      return (
        <div className="flex h-full min-h-0 flex-col gap-3">
          <div className="flex shrink-0 flex-wrap items-stretch overflow-hidden rounded border border-emerald-700/30">
            <div className="flex items-center bg-emerald-700 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-white">
              GS-marché
            </div>
            <div className="flex flex-1 items-center bg-emerald-50 px-3 py-1.5 text-[11px] text-emerald-950">
              Salaires du marché annuels — les colonnes mensuelles sont
              calculées automatiquement (/12).
            </div>
            <div className="flex items-center gap-2 border-l border-emerald-700/20 bg-white px-2 py-1">
            <button
              type="button"
                className="rounded border border-zinc-300 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50"
              onClick={() =>
                updateSettings((current) => ({
                  ...current,
                  marketRows: [
                    ...current.marketRows,
                    {
                      title: "",
                        department: current.lists.assignment[0] ?? "DG",
                      grade: 0,
                      minimum: 0,
                      maximum: 0,
                    },
                  ],
                }))
              }
            >
                + Ligne marché
            </button>
          </div>
          </div>

          <div className="grid min-h-0 flex-1 gap-3 xl:grid-cols-[minmax(0,1.45fr)_minmax(280px,0.9fr)]">
            <div className="min-h-0 overflow-auto rounded border border-zinc-300 bg-white">
              <table className="w-max min-w-full border-separate border-spacing-0 text-[11px]">
                <thead>
                  <tr>
                    {[
                      { label: "N°", className: "w-10 min-w-10 text-center" },
                      { label: "Poste", className: "min-w-52 text-right" },
                      { label: "Dpt", className: "min-w-24" },
                      { label: "Grade", className: "min-w-16 text-center" },
                      { label: "Min annuel", className: "min-w-28 text-right" },
                      { label: "Max annuel", className: "min-w-28 text-right" },
                      { label: "Moy. annuelle", className: "min-w-28 text-right" },
                      { label: "Min mensuel", className: "min-w-28 text-right" },
                      { label: "Max mensuel", className: "min-w-28 text-right" },
                      { label: "", className: "w-8 min-w-8" },
                    ].map((column) => (
                      <th
                        key={column.label || "actions"}
                        className={`sticky top-0 z-20 border-b border-r border-emerald-800/40 bg-emerald-700 px-2 py-1.5 font-semibold text-white ${column.className}`}
                      >
                        {column.label}
                      </th>
                    ))}
                </tr>
              </thead>
              <tbody>
                  {settingsDraft.marketRows.map((row, index) => {
                    const tone = assignmentTone(row.department);
                    const average = (row.minimum + row.maximum) / 2;
                    return (
                      <tr
                        key={`market-${index}`}
                        className="odd:bg-white even:bg-zinc-50/80"
                      >
                        <td className="border-b border-r border-zinc-200 px-2 py-0.5 text-center tabular-nums text-zinc-500">
                          {index + 1}
                        </td>
                        <td className="border-b border-r border-zinc-200 p-0">
                      <input
                            dir="rtl"
                            className={
                              sheetCellClass + " text-right font-medium"
                            }
                        value={row.title}
                        onChange={(event) =>
                              updateMarketRow(index, {
                                title: event.target.value,
                              })
                        }
                      />
                    </td>
                        <td
                          className={`border-b border-r border-zinc-200 p-0 ${tone.cell}`}
                        >
                          <select
                            className={
                              sheetCellClass +
                              " cursor-pointer bg-transparent font-semibold"
                            }
                        value={row.department}
                        onChange={(event) =>
                          updateMarketRow(index, {
                            department: event.target.value,
                          })
                        }
                          >
                            {optionList(departments, row.department).map(
                              (department) => (
                                <option key={department} value={department}>
                                  {department}
                                </option>
                              )
                            )}
                          </select>
                    </td>
                        <td className="border-b border-r border-zinc-200 bg-lime-100 p-0">
                      <input
                        type="number"
                            className={
                              sheetCellClass +
                              " text-center font-semibold tabular-nums"
                            }
                        value={row.grade}
                        onChange={(event) =>
                          updateMarketRow(index, {
                            grade: Number(event.target.value),
                          })
                        }
                      />
                    </td>
                        <td className="border-b border-r border-zinc-200 bg-amber-50/70 p-0">
                      <input
                        type="number"
                        min={0}
                            className={
                              sheetCellClass + " text-right tabular-nums"
                            }
                        value={row.minimum}
                        onChange={(event) =>
                          updateMarketRow(index, {
                            minimum: Number(event.target.value),
                          })
                        }
                      />
                    </td>
                        <td className="border-b border-r border-zinc-200 bg-amber-50/70 p-0">
                      <input
                        type="number"
                        min={0}
                            className={
                              sheetCellClass + " text-right tabular-nums"
                            }
                        value={row.maximum}
                        onChange={(event) =>
                          updateMarketRow(index, {
                            maximum: Number(event.target.value),
                          })
                        }
                      />
                    </td>
                        <td className="border-b border-r border-zinc-200 bg-amber-50 px-2 py-1 text-right font-semibold tabular-nums text-amber-950">
                          {average.toLocaleString("fr-DZ", {
                            maximumFractionDigits: 0,
                          })}
                    </td>
                        <td className="border-b border-r border-zinc-200 bg-sky-50 px-2 py-1 text-right tabular-nums text-sky-950">
                          {(row.minimum / 12).toLocaleString("fr-DZ", {
                            maximumFractionDigits: 0,
                          })}
                    </td>
                        <td className="border-b border-r border-zinc-200 bg-sky-50 px-2 py-1 text-right tabular-nums text-sky-950">
                          {(row.maximum / 12).toLocaleString("fr-DZ", {
                            maximumFractionDigits: 0,
                          })}
                    </td>
                        <td className="border-b border-zinc-200 p-0 text-center">
                      <button
                        type="button"
                            aria-label={`Supprimer la ligne marché ${row.title || index + 1}`}
                            className="inline-flex h-7 w-7 items-center justify-center text-zinc-400 hover:text-red-600"
                        onClick={() =>
                          updateSettings((current) => ({
                            ...current,
                            marketRows: current.marketRows.filter(
                              (_, itemIndex) => itemIndex !== index
                            ),
                          }))
                        }
                      >
                            <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                    );
                  })}
              </tbody>
            </table>
            </div>

            <div className="min-h-0 overflow-auto rounded border border-zinc-300 bg-white">
              <table className="w-full border-separate border-spacing-0 text-[11px]">
                <thead>
                  <tr>
                    <th className="sticky top-0 z-10 border-b border-r border-sky-900/30 bg-sky-700 px-2 py-1.5 text-left font-semibold text-white">
                      Dpt
                    </th>
                    <th className="sticky top-0 z-10 border-b border-r border-sky-900/30 bg-sky-700 px-2 py-1.5 text-right font-semibold text-white">
                      Lignes
                    </th>
                    <th className="sticky top-0 z-10 border-b border-r border-sky-900/30 bg-sky-700 px-2 py-1.5 text-right font-semibold text-white">
                      Min moy.
                    </th>
                    <th className="sticky top-0 z-10 border-b border-sky-900/30 bg-sky-700 px-2 py-1.5 text-right font-semibold text-white">
                      Max moy.
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {departments.map((department) => {
                    const rowsForDept = marketByDepartment[department] ?? [];
                    const tone = assignmentTone(department);
                    const minAvg =
                      rowsForDept.length > 0
                        ? rowsForDept.reduce(
                            (sum, row) => sum + row.minimum,
                            0
                          ) / rowsForDept.length
                        : 0;
                    const maxAvg =
                      rowsForDept.length > 0
                        ? rowsForDept.reduce(
                            (sum, row) => sum + row.maximum,
                            0
                          ) / rowsForDept.length
                        : 0;
                    return (
                      <tr key={`market-summary-${department}`}>
                        <td
                          className={`border-b border-r border-zinc-200 px-2 py-1 font-semibold ${tone.cell}`}
                        >
                          {department}
                        </td>
                        <td className="border-b border-r border-zinc-200 px-2 py-1 text-right tabular-nums">
                          {rowsForDept.length}
                        </td>
                        <td className="border-b border-r border-zinc-200 bg-amber-50 px-2 py-1 text-right tabular-nums">
                          {rowsForDept.length
                            ? minAvg.toLocaleString("fr-DZ", {
                                maximumFractionDigits: 0,
                              })
                            : "—"}
                        </td>
                        <td className="border-b border-zinc-200 bg-amber-50 px-2 py-1 text-right tabular-nums">
                          {rowsForDept.length
                            ? maxAvg.toLocaleString("fr-DZ", {
                                maximumFractionDigits: 0,
                              })
                            : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      );
    }

    if (activeSheet === "allowances") {
      const listSheets: Array<{
        key: keyof BaseSalarySettings["lists"];
        title: string;
        tone: string;
      }> = [
        {
          key: "bloodTypes",
          title: "Groupes sanguins",
          tone: "bg-rose-700",
        },
        {
          key: "educationLevels",
          title: "Niveaux d'étude",
          tone: "bg-indigo-700",
        },
        {
          key: "status",
          title: "Statuts",
          tone: "bg-teal-700",
        },
        {
          key: "assignment",
          title: "Affectations",
          tone: "bg-sky-700",
        },
      ];

      return (
        <div className="flex h-full min-h-0 flex-col gap-3">
          <div className="flex shrink-0 flex-wrap items-stretch overflow-hidden rounded border border-emerald-700/30">
            <div className="flex items-center bg-emerald-700 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-white">
              Tableaux
          </div>
            <div className="flex flex-1 items-center bg-emerald-50 px-3 py-1.5 text-[11px] text-emerald-950">
              Listes de choix et critères (montants) utilisés dans la feuille
              DATA.
            </div>
            <div className="flex items-center gap-2 border-l border-emerald-700/20 bg-white px-2 py-1">
            <button
              type="button"
                className="rounded border border-zinc-300 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50"
              onClick={addAllowance}
            >
                + Critère
            </button>
          </div>
          </div>

          <div className="grid min-h-0 flex-1 gap-3 xl:grid-cols-[minmax(260px,0.85fr)_minmax(0,1.4fr)]">
            <div className="grid min-h-0 content-start gap-3 overflow-auto sm:grid-cols-2 xl:grid-cols-1">
              {listSheets.map((list) => (
                <div
                  key={list.key}
                  className="overflow-hidden rounded border border-zinc-300 bg-white"
                >
                  <div
                    className={`flex items-center justify-between gap-2 px-2 py-1.5 text-[11px] font-semibold text-white ${list.tone}`}
                  >
                    <span>{list.title}</span>
                    <button
                      type="button"
                      aria-label={`Ajouter à ${list.title}`}
                      className="rounded border border-white/30 px-1.5 py-0.5 text-[10px] hover:bg-white/10"
                      onClick={() => addStringListItem(list.key)}
                    >
                      +
                    </button>
                  </div>
                  <table className="w-full border-separate border-spacing-0 text-[11px]">
                    <tbody>
                      {settingsDraft.lists[list.key].map((value, index) => (
                        <tr
                          key={`${list.key}-${index}`}
                          className="odd:bg-white even:bg-zinc-50/80"
                        >
                          <td className="w-8 border-b border-r border-zinc-200 px-2 py-0.5 text-center tabular-nums text-zinc-400">
                            {index + 1}
                          </td>
                          <td className="border-b border-r border-zinc-200 p-0">
                            <input
                              className={sheetCellClass}
                              aria-label={`${list.title} ${index + 1}`}
                              value={value}
                              onChange={(event) =>
                                changeStringList(
                                  list.key,
                                  index,
                                  event.target.value
                                )
                              }
                            />
                          </td>
                          <td className="w-8 border-b border-zinc-200 text-center">
                            <button
                              type="button"
                              aria-label={`Supprimer ${list.title} ${index + 1}`}
                              className="inline-flex h-7 w-7 items-center justify-center text-zinc-400 hover:text-red-600 disabled:opacity-30"
                              disabled={
                                settingsDraft.lists[list.key].length <= 1
                              }
                              onClick={() =>
                                removeStringListItem(list.key, index)
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>

            <div className="min-h-0 overflow-auto">
              <div className="grid gap-3 md:grid-cols-2">
            {settingsDraft.allowances.map((allowance) => (
                  <div
                key={allowance.key}
                    className="overflow-hidden rounded border border-zinc-300 bg-white"
              >
                    <div className="flex items-center gap-2 border-b border-teal-900/30 bg-teal-700 px-2 py-1.5">
                  <input
                        className={
                          sheetCellClass +
                          " min-w-0 flex-1 font-semibold text-white placeholder:text-teal-100"
                        }
                    aria-label={`Nom du critère ${allowance.label}`}
                    value={allowance.label}
                    onChange={(event) =>
                          updateAllowanceLabel(
                            allowance.key,
                            event.target.value
                          )
                    }
                  />
                    <button
                      type="button"
                      aria-label={`Ajouter une option à ${allowance.label}`}
                        className="rounded border border-white/30 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-white/10"
                      onClick={() => addAllowanceOption(allowance.key)}
                    >
                        +
                    </button>
                    <button
                      type="button"
                      disabled={settingsDraft.allowances.length <= 1}
                      aria-label={`Supprimer le critère ${allowance.label}`}
                        className="inline-flex h-6 w-6 items-center justify-center text-teal-100 hover:text-white disabled:opacity-30"
                      onClick={() => removeAllowance(allowance.key)}
                    >
                        <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                    <table className="w-full border-separate border-spacing-0 text-[11px]">
                      <thead>
                        <tr>
                          <th className="border-b border-r border-zinc-200 bg-teal-50 px-2 py-1 text-left font-semibold text-teal-900">
                            Option
                          </th>
                          <th className="border-b border-r border-zinc-200 bg-teal-50 px-2 py-1 text-right font-semibold text-teal-900">
                            Montant
                          </th>
                          <th className="w-8 border-b border-zinc-200 bg-teal-50" />
                        </tr>
                      </thead>
                      <tbody>
                  {allowance.options.map((option, index) => (
                          <tr
                      key={`${allowance.key}-${index}`}
                            className="odd:bg-white even:bg-teal-50/40"
                    >
                            <td className="border-b border-r border-zinc-200 p-0">
                      <input
                                className={sheetCellClass}
                        aria-label={`${allowance.label} option ${index + 1}`}
                        value={option.label}
                        onChange={(event) =>
                          updateAllowanceOption(allowance.key, index, {
                            label: event.target.value,
                          })
                        }
                      />
                            </td>
                            <td className="border-b border-r border-zinc-200 bg-amber-50/60 p-0">
                      <input
                        type="number"
                        min={0}
                                className={
                                  sheetCellClass + " text-right tabular-nums"
                                }
                        aria-label={`${allowance.label} montant ${index + 1}`}
                        value={option.amount}
                        onChange={(event) =>
                          updateAllowanceOption(allowance.key, index, {
                            amount: Number(event.target.value),
                          })
                        }
                      />
                            </td>
                            <td className="border-b border-zinc-200 text-center">
                      <button
                        type="button"
                        disabled={allowance.options.length <= 1}
                                aria-label={`Supprimer l'option ${option.label || index + 1}`}
                                className="inline-flex h-7 w-7 items-center justify-center text-zinc-400 hover:text-red-600 disabled:opacity-30"
                        onClick={() =>
                          removeAllowanceOption(allowance.key, index)
                        }
                      >
                                <Trash2 className="h-3.5 w-3.5" />
                      </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    </div>
                  ))}
                </div>
            </div>
          </div>
        </div>
      );
    }

    if (activeSheet === "jobOffer") {
      const draft = offerDraft ?? createOfferDraft(settingsDraft);
      const assignmentPosts = gsPosts.filter(
        (position) =>
          !draft.assignment || position.assignment === draft.assignment
      );
      const probationPost = findGsPostByKey(gsPosts, draft.probationPostKey);
      const afterPost = findGsPostByKey(gsPosts, draft.afterPostKey);
      const probationBase = salaryForGsPost(settingsDraft, probationPost);
      const afterBase = salaryForGsPost(settingsDraft, afterPost);
      const allowanceRows = settingsDraft.allowances.map((allowance) => {
        const selected = draft.selections[allowance.key] ?? "";
        const monthly = allowanceAmount(
          settingsDraft,
          allowance.key,
          selected
        );
        return {
          key: allowance.key,
          label: OFFER_ALLOWANCE_AR[allowance.key] ?? allowance.label,
          selected,
          options: allowance.options,
          monthly,
        };
      });
      const allowancesTotal = allowanceRows.reduce(
        (sum, row) => sum + row.monthly,
        0
      );
      const probationMonthly = probationBase + allowancesTotal;
      const afterMonthly = afterPost ? afterBase + allowancesTotal : null;

      function patchOffer(update: Partial<OfferDraft>) {
        setOfferDraft((current) => ({
          ...(current ?? createOfferDraft(settingsDraft)),
          ...update,
        }));
      }

      return (
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-3">
          <div className="offer-no-print flex flex-wrap items-center justify-between gap-2 rounded border border-zinc-200 bg-zinc-50 px-3 py-2">
            <p className="text-[11px] text-zinc-600">
              Aperçu candidat — aucune donnée n&apos;est enregistrée.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="rounded border border-zinc-300 bg-white px-3 py-1.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50"
                onClick={() => setOfferDraft(createOfferDraft(settingsDraft))}
              >
                Réinitialiser
              </button>
              <button
                type="button"
                className="rounded bg-[#0088E8] px-3 py-1.5 text-[11px] font-medium text-white hover:bg-[#0076c8]"
                onClick={() => window.print()}
              >
                Imprimer
              </button>
            </div>
          </div>

          <div className="offer-print-root overflow-hidden rounded border-2 border-sky-800 bg-white shadow-sm">
            <div className="bg-sky-700 px-4 py-3 text-center text-lg font-bold tracking-wide text-white">
              عرض عمل Offre d&apos;emploi
            </div>

            <div className="border-b border-zinc-300">
              <table className="w-full border-separate border-spacing-0 text-sm">
                <tbody>
                  <tr>
                    <td className="border-b border-l border-zinc-300 bg-white p-0">
                      <input
                        type="date"
                        className={
                          sheetCellClass + " px-3 py-2 text-right text-zinc-900"
                        }
                        value={draft.date}
                        onChange={(event) =>
                          patchOffer({ date: event.target.value })
                        }
                      />
                    </td>
                    <td
                      dir="rtl"
                      className="w-56 border-b border-zinc-300 bg-lime-100 px-3 py-2 text-right font-semibold text-lime-950"
                    >
                      التاريخ
                    </td>
                  </tr>
                  <tr>
                    <td className="border-b border-l border-zinc-300 bg-white p-0">
                      <input
                        dir="rtl"
                        className={
                          sheetCellClass +
                          " px-3 py-2 text-right font-bold text-red-600"
                        }
                        placeholder="اسم المترشح"
                        value={draft.candidateName}
                        onChange={(event) =>
                          patchOffer({ candidateName: event.target.value })
                        }
                      />
                    </td>
                    <td
                      dir="rtl"
                      className="w-56 border-b border-zinc-300 bg-lime-100 px-3 py-2 text-right font-semibold text-lime-950"
                    >
                      المعين
                    </td>
                  </tr>
                  <tr>
                    <td className="border-b border-l border-zinc-300 bg-white p-0">
                      <select
                        className={
                          sheetCellClass +
                          " cursor-pointer px-3 py-2 text-right font-semibold"
                        }
                        value={draft.assignment}
                        onChange={(event) => {
                          const assignment = event.target.value;
                          const nextProbation =
                            findGsPostByKey(gsPosts, draft.probationPostKey)
                              ?.assignment === assignment
                              ? draft.probationPostKey
                              : "";
                          const nextAfter =
                            findGsPostByKey(gsPosts, draft.afterPostKey)
                              ?.assignment === assignment
                              ? draft.afterPostKey
                              : "";
                          patchOffer({
                            assignment,
                            probationPostKey: nextProbation,
                            afterPostKey: nextAfter,
                          });
                        }}
                      >
                        <option value="">—</option>
                        {settingsDraft.lists.assignment.map((assignment) => (
                          <option key={assignment} value={assignment}>
                            {assignment}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td
                      dir="rtl"
                      className="w-56 border-b border-zinc-300 bg-lime-100 px-3 py-2 text-right font-semibold text-lime-950"
                    >
                      المصلحة
                    </td>
                  </tr>
                  <tr>
                    <td className="border-b border-l border-zinc-300 bg-white p-0">
                      <select
                        dir="rtl"
                        className={
                          sheetCellClass +
                          " cursor-pointer px-3 py-2 text-right font-semibold"
                        }
                        value={draft.probationPostKey}
                        onChange={(event) => {
                          const key = event.target.value;
                          const post = findGsPostByKey(gsPosts, key);
                          patchOffer({
                            probationPostKey: key,
                            assignment:
                              post?.assignment || draft.assignment,
                          });
                        }}
                      >
                        <option value="">—</option>
                        {assignmentPosts.map((position) => (
                          <option
                            key={`offer-probation-${position.assignment}-${position.title}`}
                            value={`${position.assignment}|||${position.title}`}
                          >
                            {position.title}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td
                      dir="rtl"
                      className="w-56 border-b border-zinc-300 bg-lime-100 px-3 py-2 text-right font-semibold text-lime-950"
                    >
                      المنصب فترة التأقلم
                    </td>
                  </tr>
                  <tr>
                    <td className="border-b border-l border-zinc-300 bg-white p-0">
                      <select
                        dir="rtl"
                        className={
                          sheetCellClass +
                          " cursor-pointer px-3 py-2 text-right font-semibold"
                        }
                        value={draft.afterPostKey}
                        onChange={(event) => {
                          const key = event.target.value;
                          const post = findGsPostByKey(gsPosts, key);
                          patchOffer({
                            afterPostKey: key,
                            assignment:
                              post?.assignment || draft.assignment,
                          });
                        }}
                      >
                        <option value="">—</option>
                        {assignmentPosts.map((position) => (
                          <option
                            key={`offer-after-${position.assignment}-${position.title}`}
                            value={`${position.assignment}|||${position.title}`}
                          >
                            {position.title}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td
                      dir="rtl"
                      className="w-56 border-b border-zinc-300 bg-lime-100 px-3 py-2 text-right font-semibold text-lime-950"
                    >
                      المنصب بعد فترة التأقلم
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-separate border-spacing-0 text-[12px]">
                <thead>
                  <tr>
                    <th
                      colSpan={4}
                      className="border-b border-sky-900 bg-sky-800 px-3 py-2 text-center font-bold text-white"
                    >
                      الأجرة الثابتة الشهرية{" "}
                      {(draft.date || todayISOLocal()).slice(0, 4)}
                    </th>
                  </tr>
                  <tr className="bg-sky-700 text-white">
                    <th className="border-b border-r border-sky-900 px-2 py-1.5 font-semibold">
                      السنة
                    </th>
                    <th className="border-b border-r border-sky-900 px-2 py-1.5 font-semibold">
                      الشهر
                    </th>
                    <th className="border-b border-r border-sky-900 px-2 py-1.5 font-semibold">
                      القيمة
                    </th>
                    <th
                      dir="rtl"
                      className="border-b border-sky-900 px-2 py-1.5 text-right font-semibold"
                    >
                      البيان
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="bg-white">
                    <td className="border-b border-r border-zinc-300 px-2 py-1.5 text-right font-semibold tabular-nums">
                      {formatOfferMoney(probationBase * 12)}
                    </td>
                    <td className="border-b border-r border-zinc-300 px-2 py-1.5 text-right font-semibold tabular-nums">
                      {formatOfferMoney(probationBase)}
                    </td>
                    <td className="border-b border-r border-zinc-300 px-2 py-1.5 text-center text-zinc-500">
                      —
                    </td>
                    <td
                      dir="rtl"
                      className="border-b border-zinc-300 bg-lime-50 px-2 py-1.5 text-right font-semibold text-zinc-900"
                    >
                      الأجرة الأساسية
                    </td>
                  </tr>
                  {allowanceRows.map((row) => (
                    <tr
                      key={row.key}
                      className="odd:bg-white even:bg-zinc-50/80"
                    >
                      <td className="border-b border-r border-zinc-300 px-2 py-1.5 text-right tabular-nums text-zinc-700">
                        {row.monthly > 0
                          ? formatOfferMoney(row.monthly * 12)
                          : "—"}
                      </td>
                      <td className="border-b border-r border-zinc-300 px-2 py-1.5 text-right tabular-nums text-zinc-700">
                        {row.monthly > 0
                          ? formatOfferMoney(row.monthly)
                          : "—"}
                      </td>
                      <td className="border-b border-r border-zinc-300 p-0">
                        <select
                          className={
                            sheetCellClass +
                            " cursor-pointer px-1 py-1.5 text-center font-medium"
                          }
                          value={row.selected}
                          onChange={(event) =>
                            patchOffer({
                              selections: {
                                ...draft.selections,
                                [row.key]: event.target.value,
                              },
                            })
                          }
                        >
                          <option value="">—</option>
                          {row.options.map((option) => (
                            <option key={option.label} value={option.label}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td
                        dir="rtl"
                        className="border-b border-zinc-300 bg-lime-50/70 px-2 py-1.5 text-right text-zinc-900"
                      >
                        {row.label}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-amber-100">
                    <td className="border-b border-r border-amber-300 px-2 py-2 text-right text-sm font-bold tabular-nums text-amber-950">
                      {formatOfferMoney(probationMonthly * 12)}
                    </td>
                    <td className="border-b border-r border-amber-300 px-2 py-2 text-right text-sm font-bold tabular-nums text-amber-950">
                      {formatOfferMoney(probationMonthly)}
                    </td>
                    <td className="border-b border-r border-amber-300 px-2 py-2" />
                    <td
                      dir="rtl"
                      className="border-b border-amber-300 px-2 py-2 text-right font-bold text-amber-950"
                    >
                      مجموع فترة التأقلم
                      {probationPost?.title
                        ? ` — ${probationPost.title}`
                        : ""}
                    </td>
                  </tr>
                  <tr className="bg-emerald-200">
                    <td className="border-r border-emerald-400 px-2 py-2 text-right text-sm font-bold tabular-nums text-emerald-950">
                      {afterMonthly == null
                        ? "—"
                        : formatOfferMoney(afterMonthly * 12)}
                    </td>
                    <td className="border-r border-emerald-400 px-2 py-2 text-right text-sm font-bold tabular-nums text-emerald-950">
                      {afterMonthly == null
                        ? "—"
                        : formatOfferMoney(afterMonthly)}
                    </td>
                    <td className="border-r border-emerald-400 px-2 py-2" />
                    <td
                      dir="rtl"
                      className="px-2 py-2 text-right font-bold text-emerald-950"
                    >
                      المجموع بعد فترة التأقلم
                      {afterPost?.title ? ` — ${afterPost.title}` : ""}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      );
    }

    const person = templateRow;
    if (!person) {
      return <p className="text-sm text-zinc-500">Aucun employé disponible.</p>;
    }

    if (activeSheet === "salaryStatement") {
      return (
        <div className="space-y-4">
          <Field label="Employé">
            <select
              className={inputClass}
              value={person.employee._id}
              onChange={(event) => setTemplateEmployeeId(event.target.value)}
            >
              {rows.map(({ employee }) => (
                <option key={employee._id} value={employee._id}>
                  {employee.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="rounded-xl border border-zinc-200 p-4">
            <h3 className="text-lg font-semibold text-zinc-900">
              {person.profile.frenchName || person.employee.name}
            </h3>
            <p className="text-sm text-zinc-500">
              {person.profile.position || "Poste non renseigné"} ·{" "}
              {person.profile.assignment || person.employee.department || "—"}
            </p>
            <div className="mt-4 divide-y divide-zinc-100">
              <SummaryLine
                label="Salaire de base 01"
                amount={person.calculation.baseSalary01}
              />
              <SummaryLine
                label="Ancienneté"
                amount={person.calculation.seniorityAmount}
              />
              {settingsDraft.allowances.map(({ key, label }) => (
                <SummaryLine
                  key={key}
                  label={label}
                  amount={person.calculation.allowances[key]}
                />
              ))}
              <SummaryLine
                label="Salaire de base 02"
                amount={person.calculation.baseSalary02}
                strong
              />
            </div>
          </div>
        </div>
      );
    }

    return (
      <PreviewDocument
        title="عقد العمل (متعاقدون)"
        employeeName={person.profile.frenchName || person.employee.name}
        fields={[
          ["Poste", person.profile.position || "—"],
          ["Affectation", person.profile.assignment || "—"],
          ["Date d'embauche", person.employee.hireDate ? new Date(person.employee.hireDate).toLocaleDateString("fr-DZ") : "—"],
          ["Salaire de base 02", moneyDZD(person.calculation.baseSalary02)],
          ["Téléphone", person.employee.phone || "—"],
        ]}
      />
    );
  }

  return (
    <RequireAuth page="admin-base-salaires">
      <PageShell
        title="Salaire de base"
        // description="Calcul de base selon les formules GS. La feuille DATA reste la vue principale ; les autres feuilles s’ouvrent en fenêtre."
        className="max-w-full"
        action={
          <div className="flex flex-wrap gap-2">
            {SHEETS.map((sheet) => (
              <SecondaryButton
                key={sheet.key}
                type="button"
                onClick={() => setActiveSheet(sheet.key)}
              >
                {sheet.label}
              </SecondaryButton>
            ))}
          </div>
        }
      >
        {message ? (
          <FeedbackNotification
            type="success"
            message={message}
            onDismiss={() => setMessage("")}
          />
        ) : null}
        {error ? (
          <FeedbackNotification
            type="error"
            message={error}
            onDismiss={() => setError("")}
          />
        ) : null}

        <div className="mb-4 flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div className="flex flex-wrap gap-3">
            <Field label="Rechercher un employé">
              <input
                className={inputClass + " min-w-64"}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Nom, code ou courriel"
              />
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* <span className="mr-1 text-sm text-zinc-600">
              {selectedCount} sélectionné(s)
            </span> */}
            <SecondaryButton
              type="button"
              disabled={busy || selectedCount === 0}
              onClick={() => void onSaveProfiles(false)}
            >
              Enregistrer
            </SecondaryButton>
            <PrimaryButton
              type="button"
              disabled={busy || selectedCount === 0}
              onClick={() => void onSaveProfiles(true)}
            >
              {busy
                ? "Enregistrement…"
                : "Appliquer"}
            </PrimaryButton>
          </div>
        </div>

        {data !== undefined && filteredRows.length ? (
          <PayrollSnapshot summary={tableSnapshot} />
        ) : null}

        <Card className="mb-6">
          <div className="mb-4">
            <h2 className="font-semibold text-zinc-900">Données salariés</h2>
            <p className="mt-1 text-sm text-zinc-500">
              Saisissez le dossier et les critères. L&apos;application du
              salaire 02 met à jour le salaire de base par défaut des employés
              sélectionnés, sans modifier l&apos;historique.
            </p>
          </div>
          {data === undefined ? (
            <p className="text-sm text-zinc-500">Chargement des données…</p>
          ) : !filteredRows.length ? (
            <p className="text-sm text-zinc-500">
              Aucun employé ne correspond à la recherche.
            </p>
          ) : (
            <div className="max-h-[min(70vh,52rem)] overflow-auto overscroll-contain rounded-xl border border-zinc-200">
              <table className="w-max min-w-full border-separate border-spacing-0 text-xs">
                <thead className="text-left">
                  <tr>
                    <th className={columnHeaderClass("slate", "left-0 z-40 w-12 min-w-12 max-w-12 text-center")}>
                      <input
                        type="checkbox"
                        aria-label="Sélectionner tous les employés visibles"
                        checked={
                          filteredRows.length > 0 &&
                          filteredRows.every(
                            ({ employee }) => selectedIds[employee._id] === true
                          )
                        }
                        onChange={(event) => {
                          const checked = event.target.checked;
                          setSelectedIds((previous) => ({
                            ...previous,
                            ...Object.fromEntries(
                              filteredRows.map(({ employee }) => [
                                employee._id,
                                checked,
                              ])
                            ),
                          }));
                        }}
                        className="h-4 w-4 accent-[#0088E8]"
                      />
                    </th>
                    <th className={columnHeaderClass("slate", "left-12 z-40 w-12 min-w-12 max-w-12 text-center")}>
                      #
                    </th>
                    <th className={columnHeaderClass("slate", "left-24 z-40 w-48 min-w-48 max-w-48 border-r-2 border-r-slate-300 shadow-[4px_0_10px_-6px_rgba(15,23,42,0.45)]")}>
                      Nom et prénom
                    </th>
                    <th className={columnHeaderClass("slate", "w-44 min-w-44 max-w-44")}>
                      Nom arabe
                    </th>
                    <th className={columnHeaderClass("slate", "min-w-36")}>Code</th>
                    <th className={columnHeaderClass("violet", "min-w-28")}>
                      Salaire éligible
                    </th>
                    <th className={columnHeaderClass("violet", "min-w-24")}>Sexe</th>
                    <th className={columnHeaderClass("violet", "min-w-40")}>
                      Date de naissance
                    </th>
                    <th className={columnHeaderClass("violet", "min-w-24")}>Âge</th>
                    <th className={columnHeaderClass("violet", "min-w-40")}>
                      Lieu de naissance
                    </th>
                    <th className={columnHeaderClass("violet", "min-w-40")}>Commune</th>
                    <th className={columnHeaderClass("violet", "min-w-16")}>Enfants</th>
                    <th className={columnHeaderClass("cyan", "min-w-48")}>Adresse</th>
                    <th className={columnHeaderClass("cyan", "min-w-28")}>
                      Groupe sanguin
                    </th>
                    <th className={columnHeaderClass("cyan", "min-w-44")}>
                      Déclaration antérieure
                    </th>
                    <th className={columnHeaderClass("cyan", "min-w-40")}>
                      N° sécurité sociale
                    </th>
                    <th className={columnHeaderClass("cyan", "min-w-36")}>
                      Niveau d&apos;étude
                    </th>
                    <th className={columnHeaderClass("cyan", "min-w-36")}>
                      Spécialité
                    </th>
                    <th className={columnHeaderClass("cyan", "min-w-36")}>Téléphone</th>
                    <th className={columnHeaderClass("cyan", "min-w-52")}>Email</th>
                    <th className={columnHeaderClass("indigo", "min-w-36")}>Statut</th>
                    <th className={columnHeaderClass("indigo", "min-w-36")}>
                      Date d&apos;embauche
                    </th>
                    <th className={columnHeaderClass("indigo", "min-w-40")}>
                      Lieux de travail
                    </th>
                    <th className={columnHeaderClass("indigo", "min-w-32")}>
                      Affectation
                    </th>
                    <th className={columnHeaderClass("indigo", "min-w-56")}>Poste</th>
                    <th className={columnHeaderClass("sky", "min-w-40 text-right")}>
                      Salaire de base 01
                      <span className="mt-0.5 block text-[10px] font-medium text-sky-700">
                        Grille · X
                      </span>
                    </th>
                    <th className={columnHeaderClass("indigo", "min-w-32 text-right")}>
                      Ancienneté
                      <span className="mt-0.5 block text-[10px] font-medium text-indigo-600">
                        Années · Y
                      </span>
                    </th>
                    {settings.allowances.map(({ key, label }) => (
                      <th
                        key={`selection-${key}`}
                        className={columnHeaderClass("teal", "min-w-40")}
                      >
                        {label}
                        <span className="mt-0.5 block text-[10px] font-medium text-teal-700">
                          Choix · montant
                        </span>
                      </th>
                    ))}
                    <th className={columnHeaderClass("indigo", "min-w-36 text-right")}>
                      Montant ancienneté
                    </th>
                    <th className={columnHeaderClass("sky", "min-w-36 text-right")}>
                      Base 01
                      <span className="mt-0.5 block text-[10px] font-medium text-sky-700">
                        BE
                      </span>
                    </th>
                    <th className={columnHeaderClass("emerald", "min-w-44 text-right")}>
                      Salaire de base 02
                      <span className="mt-0.5 block text-[10px] font-medium text-emerald-700">
                        Total · BF
                      </span>
                    </th>
                    <th className={columnHeaderClass("amber", "min-w-36 text-right")}>
                      Écart
                      <span className="mt-0.5 block text-[10px] font-medium text-amber-700">
                        BG
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map(({ employee, profile, calculation }, index) => {
                    const hasBaseSalaryError =
                      calculation.missingPosition || calculation.missingGrade;
                    const hasSalaryTotalError =
                      calculation.invalidSeniorityDate ||
                      hasBaseSalaryError ||
                      calculation.missingAllowances.length > 0;
                    const baseSalary01Share =
                      calculation.baseSalary02 > 0
                        ? Math.min(
                            100,
                            (calculation.baseSalary01 /
                              calculation.baseSalary02) *
                              100
                          )
                        : 0;

                    return (
                      <tr
                        key={employee._id}
                        className={`border-b border-zinc-100 transition-colors ${
                          selectedIds[employee._id]
                            ? "bg-sky-100"
                            : "odd:bg-white even:bg-slate-50/70 hover:bg-sky-50"
                        }`}
                      >
                      <td className={`sticky left-0 z-10 w-12 min-w-12 max-w-12 border-r border-zinc-200 bg-inherit p-2 text-center ${selectedIds[employee._id] ? "shadow-[inset_3px_0_0_#0088E8]" : ""}`}>
                        <input
                          type="checkbox"
                          aria-label={`Sélectionner ${employee.name}`}
                          checked={selectedIds[employee._id] === true}
                          onChange={(event) =>
                            setSelectedIds((previous) => ({
                              ...previous,
                              [employee._id]: event.target.checked,
                            }))
                          }
                          className="h-4 w-4 accent-[#0088E8]"
                        />
                      </td>
                      <td className="sticky left-12 z-10 w-12 min-w-12 max-w-12 border-r border-zinc-200 bg-inherit p-2 text-center">
                        <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-slate-200/80 px-1 text-[11px] font-semibold text-slate-700">
                          {index + 1}
                        </span>
                      </td>
                      {renderTextCell(
                        employee._id,
                        profile,
                        "frenchName",
                        "Nom français",
                        "text",
                        true
                      )}
                      <td className="w-44 min-w-44 max-w-44 border-r border-zinc-100 p-2">
                        <input
                          className={gridInputClass + " text-right"}
                          dir="rtl"
                          aria-label={`Nom arabe — ${employee.name}`}
                          value={profile.arabicName}
                          onChange={(event) =>
                            updateTextField(
                              employee._id,
                              "arabicName",
                              event.target.value
                            )
                          }
                        />
                      </td>
                      {renderTextCell(
                        employee._id,
                        profile,
                        "employeeCode",
                        "Code"
                      )}
                      <td className="border-r border-violet-100 bg-violet-50/40 p-2">
                        <select
                          className={
                            gridInputClass +
                            " font-semibold " +
                            (profile.salaryEligible
                              ? "!border-emerald-300 !bg-emerald-50 !text-emerald-800"
                              : "!border-rose-300 !bg-rose-50 !text-rose-800")
                          }
                          aria-label={`Salaire éligible — ${employee.name}`}
                          value={profile.salaryEligible ? "oui" : "non"}
                          onChange={(event) =>
                            updateProfile(employee._id, (current) => ({
                              ...current,
                              salaryEligible: event.target.value === "oui",
                            }))
                          }
                        >
                          <option value="oui">Oui</option>
                          <option value="non">Non</option>
                        </select>
                      </td>
                      <td className="min-w-24 border-r border-violet-100 bg-violet-50/30 p-2">
                        <select
                          className={
                            gridInputClass +
                            " min-w-20 font-medium " +
                            (profile.gender === "Male"
                              ? "!border-sky-300 !bg-sky-50 !text-sky-900"
                              : profile.gender === "Female"
                                ? "!border-fuchsia-300 !bg-fuchsia-50 !text-fuchsia-900"
                                : "")
                          }
                          aria-label={`Sexe — ${employee.name}`}
                          value={profile.gender}
                          onChange={(event) =>
                            updateTextField(
                              employee._id,
                              "gender",
                              event.target.value
                            )
                          }
                        >
                          <option value="">—</option>
                          <option value="Male">Male</option>
                          <option value="Female">Female</option>
                        </select>
                      </td>
                      {renderTextCell(
                        employee._id,
                        profile,
                        "birthDate",
                        "Date de naissance",
                        "date"
                      )}
                      <td className="border-r border-violet-100 bg-violet-50/40 p-2">
                        {calculation.age == null ? (
                          <span className="text-zinc-400">—</span>
                        ) : (
                          <div className="min-w-16">
                            <span className="font-semibold tabular-nums text-violet-950">
                              {calculation.age}
                              <span className="ml-1 text-[10px] font-medium text-violet-600">
                                ans
                              </span>
                            </span>
                            <div
                              className="mt-1 h-1.5 overflow-hidden rounded-full bg-violet-100"
                              role="img"
                              aria-label={`Âge ${calculation.age} ans`}
                            >
                              <span
                                className="block h-full rounded-full bg-violet-500"
                                style={{
                                  width: `${percentShare(calculation.age, 65)}%`,
                                }}
                              />
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="min-w-40 border-r border-zinc-100 p-2">
                        <select
                          className={gridInputClass + " min-w-36"}
                          aria-label={`Lieu de naissance — ${employee.name}`}
                          value={profile.birthplace}
                          onChange={(event) => {
                            const birthplace = event.target.value;
                            updateProfile(employee._id, (current) => ({
                              ...current,
                              birthplace,
                              birthplaceCommune:
                                birthplace === current.birthplace
                                  ? current.birthplaceCommune
                                  : "",
                            }));
                          }}
                        >
                          <option value="">—</option>
                          {optionList(
                            ALGERIAN_WILAYAS,
                            profile.birthplace
                          ).map((wilaya) => (
                            <option key={wilaya} value={wilaya}>
                              {wilaya}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="min-w-40 border-r border-zinc-100 p-2">
                        <select
                          className={gridInputClass + " min-w-36"}
                          aria-label={`Commune de naissance — ${employee.name}`}
                          value={profile.birthplaceCommune ?? ""}
                          disabled={!profile.birthplace}
                          onChange={(event) =>
                            updateTextField(
                              employee._id,
                              "birthplaceCommune",
                              event.target.value
                            )
                          }
                        >
                          <option value="">—</option>
                          {optionList(
                            algerianCommunes.find(
                              (wilaya) => wilaya.name === profile.birthplace
                            )?.communes ?? [],
                            profile.birthplaceCommune ?? ""
                          ).map((commune) => (
                            <option key={commune} value={commune}>
                              {commune}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="border-r border-violet-100 bg-violet-50/30 p-2">
                        <input
                          type="number"
                          min={0}
                          className={
                            gridInputClass +
                            " !w-14 text-center font-semibold tabular-nums " +
                            (profile.childCount > 0
                              ? "!border-amber-300 !bg-amber-50 !text-amber-900"
                              : "")
                          }
                          aria-label={`Nombre d'enfants — ${employee.name}`}
                          value={profile.childCount}
                          onChange={(event) =>
                            updateProfile(employee._id, (current) => ({
                              ...current,
                              childCount: Number(event.target.value),
                            }))
                          }
                        />
                      </td>
                      {renderTextCell(employee._id, profile, "address", "Adresse")}
                      {renderSelectCell(
                        employee._id,
                        profile,
                        "bloodType",
                        "Groupe sanguin",
                        settings.lists.bloodTypes
                      )}
                      {renderTextCell(
                        employee._id,
                        profile,
                        "previousDeclaration",
                        "Déclaration antérieure"
                      )}
                      {renderTextCell(
                        employee._id,
                        profile,
                        "socialSecurityNumber",
                        "N° sécurité sociale"
                      )}
                      {renderSelectCell(
                        employee._id,
                        profile,
                        "educationLevel",
                        "Niveau d'étude",
                        settings.lists.educationLevels
                      )}
                      {renderTextCell(
                        employee._id,
                        profile,
                        "specialty",
                        "Spécialité"
                      )}
                      <td className="min-w-36 border-r border-zinc-100 p-2">
                        <input
                          type="tel"
                          className={gridInputClass + " min-w-32"}
                          aria-label={`Téléphone — ${employee.name}`}
                          value={
                            contactDrafts[employee._id]?.phone ??
                            employee.phone
                          }
                          onChange={(event) =>
                            setContactDrafts((previous) => ({
                              ...previous,
                              [employee._id]: {
                                phone:
                                  event.target.value,
                                email:
                                  previous[employee._id]?.email ??
                                  employee.email,
                              },
                            }))
                          }
                        />
                      </td>
                      <td className="min-w-52 border-r border-zinc-100 p-2">
                        <input
                          type="email"
                          required
                          className={gridInputClass + " min-w-48"}
                          aria-label={`Email — ${employee.name}`}
                          value={
                            contactDrafts[employee._id]?.email ??
                            employee.email
                          }
                          onChange={(event) =>
                            setContactDrafts((previous) => ({
                              ...previous,
                              [employee._id]: {
                                phone:
                                  previous[employee._id]?.phone ??
                                  employee.phone,
                                email: event.target.value,
                              },
                            }))
                          }
                        />
                      </td>
                      {renderSelectCell(
                        employee._id,
                        profile,
                        "status",
                        "Statut",
                        settings.lists.status
                      )}
                      <td className="border-r p-2 text-zinc-600">
                        {timestampToDateInput(employee.hireDate)}
                      </td>
                      <td className="min-w-40 border-r border-zinc-100 p-2">
                        <select
                          className={gridInputClass + " min-w-36"}
                          aria-label={`Lieu de travail — ${employee.name}`}
                          value={profile.branch}
                          onChange={(event) =>
                            updateTextField(
                              employee._id,
                              "branch",
                              event.target.value
                            )
                          }
                        >
                          <option value="">—</option>
                          {optionList(
                            (workplaces ?? []).map(({ name }) => name),
                            profile.branch
                          ).map((workplace) => (
                            <option key={workplace} value={workplace}>
                              {workplace}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="min-w-36 border-r p-2">
                        <select
                          className={gridInputClass}
                          aria-label={`Affectation — ${employee.name}`}
                          value={profile.assignment}
                          onChange={(event) => {
                            const assignment = event.target.value;
                            updateProfile(employee._id, (current) => ({
                              ...current,
                              assignment,
                              position: gsPosts.some(
                                (position) =>
                                  position.title === current.position &&
                                  position.assignment === assignment
                              )
                                ? current.position
                                : "",
                            }));
                          }}
                        >
                          <option value="">—</option>
                          {optionList(
                            settings.lists.assignment,
                            profile.assignment
                          ).map((assignment) => (
                            <option key={assignment} value={assignment}>
                              {assignment}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="min-w-56 border-r p-2">
                        <select
                          className={gridInputClass + " font-medium"}
                          aria-label={`Poste — ${employee.name}`}
                          value={
                            profile.position
                              ? `${profile.assignment}|||${profile.position}`
                              : ""
                          }
                          onChange={(event) => {
                            const raw = event.target.value;
                            if (!raw) {
                              updateProfile(employee._id, (current) => ({
                                ...current,
                                position: "",
                              }));
                              return;
                            }
                            const separator = raw.indexOf("|||");
                            const assignment = raw.slice(0, separator);
                            const title = raw.slice(separator + 3);
                            const matched =
                              gsPosts.find(
                                (position) =>
                                  position.title === title &&
                                  position.assignment === assignment
                              ) ??
                              gsPosts.find(
                                (position) => position.title === title
                              );
                            updateProfile(employee._id, (current) => ({
                              ...current,
                              position: matched?.title ?? title,
                              assignment:
                                matched?.assignment ||
                                assignment ||
                                current.assignment,
                            }));
                          }}
                        >
                          <option value="">—</option>
                          {(profile.assignment
                            ? gsPosts.filter(
                                (position) =>
                                  position.assignment === profile.assignment
                              )
                            : gsPosts
                          ).map((position) => (
                            <option
                              key={`${position.assignment}-${position.title}`}
                              value={`${position.assignment}|||${position.title}`}
                            >
                              {profile.assignment
                                ? position.title
                                : `${position.title} (${position.assignment})`}
                            </option>
                          ))}
                          {profile.position &&
                          !gsPosts.some(
                            (position) =>
                              position.title === profile.position &&
                              position.assignment === profile.assignment
                          ) ? (
                            <option
                              value={`${profile.assignment}|||${profile.position}`}
                            >
                              {profile.position} (hors grille GS)
                            </option>
                          ) : null}
                        </select>
                      </td>
                      <td className="border-r border-sky-200 bg-sky-50 p-2 text-right">
                        <MoneyReadout
                          tone="sky"
                          missing={hasBaseSalaryError}
                          empty={profile.salaryEligible && !profile.position}
                          amount={calculation.baseSalary01}
                        />
                      </td>
                      <td className="border-r border-indigo-100 bg-indigo-50/50 p-2">
                        <SeniorityMeter
                          years={
                            employee.hireDate
                              ? calculation.seniorityYears
                              : null
                          }
                          cap={settings.parameters.seniorityCapYears}
                          hired={Boolean(employee.hireDate)}
                        />
                      </td>
                      {settings.allowances.map(({ key, label, options }) => {
                        const selected = profile.selections[key] ?? "";
                        const amount = calculation.allowances[key];
                        return (
                          <td
                            key={`select-${key}`}
                            className="min-w-40 border-r border-teal-100 bg-teal-50/40 p-2"
                          >
                            <select
                              className={
                                gridInputClass +
                                (selected
                                  ? " !border-teal-300 font-medium !text-teal-950"
                                  : "")
                              }
                              aria-label={`${label} — ${employee.name}`}
                              value={selected}
                              onChange={(event) =>
                                updateProfile(employee._id, (current) => ({
                                  ...current,
                                  selections: {
                                    ...current.selections,
                                    [key]: event.target.value,
                                  },
                                }))
                              }
                            >
                              <option value="">—</option>
                              {options.map((option) => (
                                <option key={option.label} value={option.label}>
                                  {option.label}
                                </option>
                              ))}
                            </select>
                            <span
                              className={`mt-1 block text-right text-[11px] font-semibold tabular-nums ${
                                amount == null
                                  ? "text-zinc-400"
                                  : "text-teal-800"
                              }`}
                            >
                              {amount == null
                                ? selected
                                  ? "?"
                                  : "—"
                                : moneyDZD(amount)}
                            </span>
                          </td>
                        );
                      })}
                      <td className="border-r border-indigo-100 bg-indigo-50/60 p-2 text-right font-semibold tabular-nums text-indigo-950">
                        {calculation.seniorityAmount == null
                          ? "?"
                          : moneyDZD(calculation.seniorityAmount)}
                      </td>
                      <td className="border-r border-sky-200 bg-sky-50 p-2 text-right">
                        <MoneyReadout
                          tone="sky"
                          missing={hasBaseSalaryError}
                          empty={profile.salaryEligible && !profile.position}
                          amount={calculation.baseSalary01}
                        />
                      </td>
                      <td className="border-r border-emerald-200 bg-emerald-50 p-2 text-right">
                        {hasSalaryTotalError ? (
                          <span className="inline-flex rounded-md bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-700">
                            ?
                          </span>
                        ) : (
                          <span className="font-semibold tabular-nums text-emerald-950">
                            {moneyDZD(calculation.baseSalary02)}
                          </span>
                        )}
                        {!hasSalaryTotalError && calculation.baseSalary02 > 0 ? (
                          <div className="mt-1.5">
                            <div
                              className="flex h-2 overflow-hidden rounded-full bg-emerald-100"
                              role="img"
                              aria-label={`Répartition du total : ${moneyDZD(calculation.baseSalary01)} de base et ${moneyDZD(calculation.difference)} d'ancienneté et critères`}
                              title={`Base 01 : ${moneyDZD(calculation.baseSalary01)} · Ancienneté et critères : ${moneyDZD(calculation.difference)}`}
                            >
                              <span
                                className="block h-full bg-sky-500"
                                style={{ width: `${baseSalary01Share}%` }}
                              />
                              <span
                                className="block h-full bg-amber-400"
                                style={{
                                  width: `${100 - baseSalary01Share}%`,
                                }}
                              />
                            </div>
                            <div className="mt-1 flex justify-between text-[10px] font-semibold">
                              <span className="text-sky-700">
                                Base {Math.round(baseSalary01Share)}%
                              </span>
                              <span className="text-amber-700">
                                Écart {Math.round(100 - baseSalary01Share)}%
                              </span>
                            </div>
                          </div>
                        ) : null}
                      </td>
                      <td className="bg-amber-50 p-2 text-right">
                        {hasSalaryTotalError ? (
                          <span className="inline-flex rounded-md bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-700">
                            ?
                          </span>
                        ) : (
                          <>
                            <span className="font-semibold tabular-nums text-amber-950">
                              {moneyDZD(calculation.difference)}
                            </span>
                            {calculation.baseSalary02 > 0 ? (
                              <div
                                className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-amber-100"
                                role="img"
                                aria-label={`Part de l'écart dans le salaire 02 : ${Math.round(percentShare(calculation.difference, calculation.baseSalary02))} pour cent`}
                              >
                                <span
                                  className="block h-full rounded-full bg-amber-500"
                                  style={{
                                    width: `${percentShare(calculation.difference, calculation.baseSalary02)}%`,
                                  }}
                                />
                              </div>
                            ) : null}
                          </>
                        )}
                      </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {activeSheet ? (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 sm:p-4"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setActiveSheet(null);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="base-salary-sheet-title"
              className={`flex max-h-[94vh] w-full flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl ${
                activeSheet === "salaryScale" ||
                activeSheet === "market" ||
                activeSheet === "allowances" ||
                activeSheet === "jobOffer"
                  ? "h-[94vh] max-w-[95vw]"
                  : "max-w-6xl"
              }`}
            >
              <div className="offer-no-print flex shrink-0 items-center justify-between gap-4 border-b border-zinc-100 px-4 py-3 sm:px-5">
                <h2
                  id="base-salary-sheet-title"
                  className="text-lg font-semibold text-zinc-900"
                >
                  {SHEET_TITLES[activeSheet]}
                </h2>
                <SecondaryButton
                  type="button"
                  aria-label="Fermer"
                  className="!px-3 !py-1.5"
                  onClick={() => setActiveSheet(null)}
                >
                  Fermer
                </SecondaryButton>
              </div>
              <div
                className={
                  activeSheet === "salaryScale" ||
                  activeSheet === "market" ||
                  activeSheet === "allowances"
                    ? "min-h-0 flex-1 overflow-hidden p-3 sm:p-4"
                    : "min-h-0 flex-1 overflow-y-auto p-3 sm:p-5"
                }
              >
                {renderSettingsSheet()}
              </div>
              <div className="offer-no-print flex shrink-0 flex-wrap justify-end gap-2 border-t border-zinc-100 px-4 py-3">
                <SecondaryButton
                  type="button"
                  onClick={() => setActiveSheet(null)}
                >
                  Fermer
                </SecondaryButton>
                {["market", "salaryScale", "allowances"].includes(
                  activeSheet
                ) ? (
                  <PrimaryButton
                    type="button"
                    disabled={busy}
                    onClick={() => void onSaveSettings()}
                  >
                    {busy ? "Enregistrement…" : "Enregistrer les paramètres"}
                  </PrimaryButton>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </PageShell>
    </RequireAuth>
  );
}

function PayrollSnapshot({
  summary,
}: {
  summary: {
    total: number;
    eligible: number;
    male: number;
    female: number;
    unspecified: number;
    incomplete: number;
    avgSalary: number | null;
    minSalary: number | null;
    maxSalary: number | null;
    avgDifference: number | null;
    avgSeniority: number | null;
    seniorityCap: number;
  };
}) {
  const eligibleShare = percentShare(summary.eligible, summary.total);
  const maleShare = percentShare(summary.male, summary.total);
  const femaleShare = percentShare(summary.female, summary.total);
  const salarySpan =
    summary.minSalary != null &&
    summary.maxSalary != null &&
    summary.avgSalary != null
      ? percentShare(
          summary.avgSalary - summary.minSalary,
          summary.maxSalary - summary.minSalary || 1
        )
      : 0;

  return (
    <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Card>
        <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
          Effectif visible
        </p>
        <p className="mt-2 text-2xl font-semibold tabular-nums text-zinc-900">
          {summary.total}
        </p>
        <div
          className="mt-3 flex h-2 overflow-hidden rounded-full bg-rose-100"
          role="img"
          aria-label={`${summary.eligible} éligibles sur ${summary.total}`}
        >
          <span
            className="block h-full bg-emerald-500"
            style={{ width: `${eligibleShare}%` }}
          />
        </div>
        <p className="mt-2 text-xs text-zinc-500">
          <span className="font-semibold text-emerald-700">
            {summary.eligible} éligibles
          </span>
          {" · "}
          {summary.total - summary.eligible} non
          {summary.incomplete > 0
            ? ` · ${summary.incomplete} à compléter`
            : ""}
        </p>
      </Card>

      <Card>
        <p className="text-xs font-semibold uppercase tracking-wide text-violet-600">
          Répartition
        </p>
        <div className="mt-3 flex items-center gap-3">
          <div
            className="relative h-12 w-12 shrink-0 rounded-full"
            style={{
              background: `conic-gradient(#0284c7 0 ${maleShare}%, #d946ef ${maleShare}% ${maleShare + femaleShare}%, #cbd5e1 ${maleShare + femaleShare}% 100%)`,
            }}
            role="img"
            aria-label={`${summary.male} hommes, ${summary.female} femmes, ${summary.unspecified} non renseignés`}
          >
            <span className="absolute inset-1.5 rounded-full bg-white" />
          </div>
          <div className="space-y-0.5 text-xs font-medium">
            <p className="text-sky-700">{summary.male} hommes</p>
            <p className="text-fuchsia-700">{summary.female} femmes</p>
            <p className="text-zinc-500">
              {summary.unspecified} non renseignés
            </p>
          </div>
        </div>
      </Card>

      <Card>
        <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
          Salaire 02 moyen
        </p>
        <p className="mt-2 text-2xl font-semibold tabular-nums text-emerald-950">
          {summary.avgSalary == null ? "—" : moneyDZD(summary.avgSalary)}
        </p>
        {summary.minSalary != null && summary.maxSalary != null ? (
          <div className="mt-3">
            <div className="relative h-2 rounded-full bg-emerald-100">
              <span
                className="absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border-2 border-white bg-emerald-600 shadow"
                style={{ left: `calc(${salarySpan}% - 6px)` }}
              />
            </div>
            <div className="mt-2 flex justify-between text-xs text-emerald-800">
              <span>{moneyDZD(summary.minSalary)}</span>
              <span>{moneyDZD(summary.maxSalary)}</span>
            </div>
          </div>
        ) : (
          <p className="mt-2 text-xs text-emerald-700">Aucun total calculable</p>
        )}
      </Card>

      <Card>
        <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">
          Écart et ancienneté
        </p>
        <p className="mt-2 text-2xl font-semibold tabular-nums text-amber-950">
          {summary.avgDifference == null
            ? "—"
            : moneyDZD(summary.avgDifference)}
        </p>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-indigo-100">
          <span
            className="block h-full rounded-full bg-indigo-500"
            style={{
              width: `${percentShare(summary.avgSeniority ?? 0, summary.seniorityCap || 1)}%`,
            }}
          />
        </div>
        <p className="mt-2 text-xs text-indigo-800">
          {summary.avgSeniority == null
            ? "Ancienneté non calculée"
            : `${summary.avgSeniority.toLocaleString("fr-DZ", { maximumFractionDigits: 1 })} ans en moyenne · plafond ${summary.seniorityCap}`}
        </p>
      </Card>
    </div>
  );
}

function MoneyReadout({
  tone,
  missing,
  empty,
  amount,
}: {
  tone: "sky" | "emerald";
  missing: boolean;
  empty: boolean;
  amount: number;
}) {
  if (missing) {
    return (
      <span className="inline-flex rounded-md bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-700">
        ?
      </span>
    );
  }
  if (empty) {
    return <span className="text-zinc-400">—</span>;
  }
  return (
    <span
      className={`font-semibold tabular-nums ${
        tone === "sky" ? "text-sky-950" : "text-emerald-950"
      }`}
    >
      {moneyDZD(amount)}
    </span>
  );
}

function SeniorityMeter({
  years,
  cap,
  hired,
}: {
  years: number | null;
  cap: number;
  hired: boolean;
}) {
  if (!hired) return <span className="text-zinc-400">—</span>;
  if (years == null) {
    return (
      <span className="inline-flex rounded-md bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-700">
        ?
      </span>
    );
  }
  return (
    <div className="min-w-24 text-right">
      <span className="font-semibold tabular-nums text-indigo-950">
        {years}
        <span className="ml-1 text-[10px] font-medium text-indigo-600">ans</span>
      </span>
      <div
        className="mt-1 h-1.5 overflow-hidden rounded-full bg-indigo-100"
        role="img"
        aria-label={`${years} années d'ancienneté sur un plafond de ${cap}`}
      >
        <span
          className="block h-full rounded-full bg-indigo-500"
          style={{ width: `${percentShare(years, cap || 1)}%` }}
        />
      </div>
    </div>
  );
}

function SummaryLine({
  label,
  amount,
  strong = false,
}: {
  label: string;
  amount: number | null;
  strong?: boolean;
}) {
  return (
    <div
      className={`flex justify-between gap-4 py-2 text-sm ${
        strong ? "font-semibold text-zinc-900" : "text-zinc-700"
      }`}
    >
      <span>{label}</span>
      <span>{amount == null ? "—" : moneyDZD(amount)}</span>
    </div>
  );
}

function PreviewDocument({
  title,
  employeeName,
  fields,
}: {
  title: string;
  employeeName: string;
  fields: Array<[string, string]>;
}) {
  return (
    <div className="mx-auto max-w-2xl rounded-xl border border-zinc-200 p-6">
      <p className="text-center text-xs uppercase tracking-widest text-zinc-500">
        IMA RH
      </p>
      <h3 className="mt-2 text-center text-xl font-semibold text-zinc-900">
        {title}
      </h3>
      <p className="mt-6 border-b border-zinc-200 pb-3 font-semibold text-zinc-900">
        {employeeName}
      </p>
      <div className="mt-3 divide-y divide-zinc-100">
        {fields.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 py-3 text-sm">
            <span className="text-zinc-500">{label}</span>
            <span className="text-right font-medium text-zinc-900">
              {value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
