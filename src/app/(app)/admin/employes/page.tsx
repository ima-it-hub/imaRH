"use client";

import { FormEvent, useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { ChevronDown } from "lucide-react";
import { api } from "../../../../../convex/_generated/api";
import type { Id } from "../../../../../convex/_generated/dataModel";
import { EmployeeBarcode } from "@/components/EmployeeBarcode";
import { FeedbackNotification } from "@/components/FeedbackNotifications";
import { PageShell } from "@/components/PageShell";
import { RequireAuth } from "@/components/RequireAuth";
import {
  Badge,
  Card,
  Field,
  Modal,
  PrimaryButton,
  SecondaryButton,
  inputClass,
} from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { APP_PAGES, EMPLOYEE_PAGES } from "@/lib/pages";
import { formatDate, moneyDZD, todayISOLocal } from "@/lib/format";

const APP_TZ = "Africa/Algiers";

function hireDateInputValue(ms?: number | null) {
  if (!ms) return "";
  return new Date(ms).toLocaleDateString("en-CA", { timeZone: APP_TZ });
}

function hireDateToTimestamp(isoDate: string) {
  if (!isoDate) return undefined;
  return new Date(`${isoDate}T12:00:00+01:00`).getTime();
}

function WorkplaceSourceSelector({
  label,
  workplaces,
  selectedIds,
  onChange,
}: {
  label: string;
  workplaces: { _id: Id<"workplaces">; name: string }[];
  selectedIds: Id<"workplaces">[];
  onChange: (ids: Id<"workplaces">[]) => void;
}) {
  return (
    <fieldset className="rounded-xl border border-zinc-200 p-3">
      <legend className="px-1 text-sm font-medium text-zinc-700">{label}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {workplaces.map((workplace) => (
          <label
            key={workplace._id}
            className="flex items-center gap-2 text-sm text-zinc-700"
          >
            <input
              type="checkbox"
              className="accent-[#0088E8]"
              checked={selectedIds.includes(workplace._id)}
              onChange={() =>
                onChange(
                  selectedIds.includes(workplace._id)
                    ? selectedIds.filter((id) => id !== workplace._id)
                    : [...selectedIds, workplace._id]
                )
              }
            />
            {workplace.name}
          </label>
        ))}
        {!workplaces.length ? (
          <p className="text-sm text-zinc-500">Aucun lieu de travail configuré.</p>
        ) : null}
      </div>
    </fieldset>
  );
}

export default function AdminEmployesPage() {
  const { token, user } = useAuth();
  const [search, setSearch] = useState("");
  const [showResignedEmployees, setShowResignedEmployees] = useState(false);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"admin" | "employee">("employee");
  const [departmentId, setDepartmentId] = useState("");
  const [workplaceId, setWorkplaceId] = useState("");
  const [primeRealisationWorkplaceIds, setPrimeRealisationWorkplaceIds] =
    useState<Id<"workplaces">[] | null>(null);
  const [primeRecoveryWorkplaceIds, setPrimeRecoveryWorkplaceIds] =
    useState<Id<"workplaces">[] | null>(null);
  const [managerId, setManagerId] = useState("");
  const [baseSalary, setBaseSalary] = useState("85000");
  const [baseBonus, setBaseBonus] = useState("10000");
  const [annualLeaveQuota, setAnnualLeaveQuota] = useState("30");
  const [hireDate, setHireDate] = useState(todayISOLocal());
  const [zktecoUserId, setZktecoUserId] = useState("");

  const users = useQuery(api.users.list, token ? { token } : "skip");
  const workplaces = useQuery(
    api.workplaces.listOptions,
    token ? { token } : "skip"
  );
  const departments = useQuery(
    api.departments.listOptions,
    token ? { token } : "skip"
  );
  const managers = useQuery(api.users.listManagers, token ? { token } : "skip");
  const createUser = useMutation(api.users.create);
  const updatePages = useMutation(api.users.updatePages);
  const setActive = useMutation(api.users.setActive);
  const resign = useMutation(api.users.resign);
  const updateEmployee = useMutation(api.users.updateEmployee);
  const ensureBarcodes = useMutation(api.users.ensureBarcodes);
  const [allowedPages, setAllowedPages] = useState<string[]>(
    EMPLOYEE_PAGES.filter((page) => page.pageKey !== "caisse-paiements").map(
      (page) => page.key
    )
  );
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  const [expandedId, setExpandedId] = useState<Id<"users"> | null>(null);
  const [resigningEmployee, setResigningEmployee] = useState<{
    _id: Id<"users">;
    name: string;
  } | null>(null);
  const [stoppingDate, setStoppingDate] = useState(todayISOLocal());

  const { filtered, resignedEmployees } = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matchesSearch = (u: NonNullable<typeof users>[number]) =>
      !q ||
      u.name.toLowerCase().includes(q) ||
      u.username.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.department.toLowerCase().includes(q) ||
      (u.workplace ?? "").toLowerCase().includes(q);
    const resigned = (users ?? []).filter(
      (u) => u.role === "employee" && u.resignedAt && matchesSearch(u)
    );
    const active = (users ?? []).filter(
      (u) => !u.resignedAt && matchesSearch(u)
    );
    return {
      filtered: active,
      resignedEmployees: resigned,
    };
  }, [users, search]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    if (password.trim().length < 4) {
      setError("Le mot de passe doit contenir au moins 4 caractères");
      return;
    }
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      if (role === "employee" && !managerId) {
        setError("Sélectionnez un manager pour l'employé");
        setBusy(false);
        return;
      }
      if (role === "employee" && !departmentId) {
        setError("Sélectionnez un département");
        setBusy(false);
        return;
      }
      if (role === "employee" && !workplaceId) {
        setError("Sélectionnez un lieu de travail");
        setBusy(false);
        return;
      }
      const defaultWorkplaceSource = workplaceId
        ? [workplaceId as Id<"workplaces">]
        : [];
      const realisationSources =
        primeRealisationWorkplaceIds ?? defaultWorkplaceSource;
      const recoverySources =
        primeRecoveryWorkplaceIds ?? defaultWorkplaceSource;
      await createUser({
        token,
        firstName,
        lastName,
        username,
        email: email || undefined,
        password,
        role,
        allowedPages: role === "admin" ? [] : allowedPages,
        departmentId: departmentId
          ? (departmentId as Id<"departments">)
          : undefined,
        workplaceId: workplaceId
          ? (workplaceId as Id<"workplaces">)
          : undefined,
        primeRealisationWorkplaceIds:
          role === "employee" ? realisationSources : undefined,
        primeRecoveryWorkplaceIds:
          role === "employee" ? recoverySources : undefined,
        managerId:
          role === "employee" && managerId
            ? (managerId as Id<"users">)
            : undefined,
        baseSalary: Number(baseSalary) || 0,
        baseBonus: role === "employee" ? Number(baseBonus) || 0 : 0,
        annualLeaveQuota: Number(annualLeaveQuota) || 30,
        hireDate: hireDateToTimestamp(hireDate),
        zktecoUserId:
          role === "employee" && zktecoUserId.trim()
            ? zktecoUserId.trim()
            : undefined,
      });
      setSuccess("Collaborateur créé");
      setFirstName("");
      setLastName("");
      setUsername("");
      setEmail("");
      setPassword("");
      setDepartmentId("");
      setWorkplaceId("");
      setPrimeRealisationWorkplaceIds(null);
      setPrimeRecoveryWorkplaceIds(null);
      setManagerId("");
      setBaseBonus("10000");
      setHireDate(todayISOLocal());
      setZktecoUserId("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur");
    } finally {
      setBusy(false);
    }
  }

  async function onTogglePage(
    userId: Id<"users">,
    current: string[],
    pageKey: string
  ) {
    if (!token) return;
    const next = current.includes(pageKey)
      ? current.filter((p) => p !== pageKey)
      : [...current, pageKey];
    await updatePages({ token, userId, allowedPages: next });
  }

  async function onResign(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token || !resigningEmployee) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const result = await resign({
        token,
        userId: resigningEmployee._id,
        stoppingDate,
      });
      const adjustmentPrefix =
        result.annualLeaveAdjustmentAmount >= 0 ? "+" : "−";
      setSuccess(
        `Démission de ${resigningEmployee.name} enregistrée. Salaire final : ${moneyDZD(result.finalSalary)} (${result.workingDays} j). Régularisation congés : ${adjustmentPrefix}${moneyDZD(Math.abs(result.annualLeaveAdjustmentAmount))} (${result.annualLeaveAdjustmentDays} j).${
          result.salaryAlreadyPaid
            ? " Le salaire du mois était déjà payé : le solde a été ajusté selon les jours réellement travaillés."
            : ""
        }`
      );
      setResigningEmployee(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur");
    } finally {
      setBusy(false);
    }
  }

  return (
    <RequireAuth page="admin-employes">
      <PageShell
        title="Gestion des collaborateurs"
        description="Création, accès aux pages, salaires et activation des comptes."
      >
        {error ? (
          <FeedbackNotification
            type="error"
            message={error}
            onDismiss={() => setError("")}
          />
        ) : null}
        {success ? (
          <FeedbackNotification
            type="success"
            message={success}
            onDismiss={() => setSuccess("")}
          />
        ) : null}
        <Modal
          open={resigningEmployee !== null}
          onClose={() => {
            if (!busy) setResigningEmployee(null);
          }}
          title={`Enregistrer la démission${resigningEmployee ? ` — ${resigningEmployee.name}` : ""}`}
        >
          <form onSubmit={onResign} className="space-y-4">
            <p className="text-sm text-zinc-600">
              Le salaire du mois et le solde de congés seront régularisés selon
              cette date. Si le salaire a déjà été validé ou payé, la démission
              reste possible : le montant non encore versé est mis à jour, un
              salaire déjà payé est compensé sur le solde.
            </p>
            <Field label="Dernier jour travaillé">
              <input
                type="date"
                required
                max={todayISOLocal()}
                className={inputClass}
                value={stoppingDate}
                onChange={(e) => setStoppingDate(e.target.value)}
              />
            </Field>
            <PrimaryButton type="submit" disabled={busy} className="w-full">
              {busy ? "Enregistrement…" : "Confirmer la démission"}
            </PrimaryButton>
          </form>
        </Modal>
        <Modal
          open={showResignedEmployees}
          onClose={() => setShowResignedEmployees(false)}
          title={`Employés démissionnaires (${resignedEmployees.length})`}
        >
          <div className="space-y-2">
            {resignedEmployees.map((employee) => (
              <div
                key={employee._id}
                className="rounded-xl border border-zinc-200 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-zinc-900">
                    {employee.name}
                  </p>
                  <Badge className="bg-red-50 text-red-700">Démission</Badge>
                </div>
                <p className="mt-1 text-sm text-zinc-500">
                  {employee.department || "Sans département"}
                  {employee.workplace ? ` · ${employee.workplace}` : ""}
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  Dernier jour travaillé :{" "}
                  {employee.resignedAt
                    ? formatDate(employee.resignedAt)
                    : "—"}
                </p>
              </div>
            ))}
            {!resignedEmployees.length ? (
              <p className="py-4 text-sm text-zinc-500">
                Aucun employé démissionnaire ne correspond à la recherche.
              </p>
            ) : null}
          </div>
        </Modal>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <input
            className={inputClass + " max-w-md"}
            placeholder="Rechercher un employé…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <SecondaryButton
            type="button"
            onClick={() => setShowResignedEmployees(true)}
          >
            Démissionnaires ({(users ?? []).filter(
              (employee) =>
                employee.role === "employee" && employee.resignedAt
            ).length})
          </SecondaryButton>
          <SecondaryButton
            type="button"
            onClick={async () => {
              if (!token) return;
              try {
                const result = await ensureBarcodes({ token });
                setSuccess(
                  result.created > 0
                    ? `${result.created} code-barres généré(s)`
                    : "Tous les employés ont déjà un code-barres"
                );
              } catch (err) {
                setError(
                  err instanceof Error ? err.message : "Erreur code-barres"
                );
              }
            }}
          >
            Générer codes-barres manquants
          </SecondaryButton>
        </div>

        <div className="grid gap-6 xl:grid-cols-[380px_1fr]">
          <Card>
            <h2 className="font-semibold text-zinc-900">Ajouter un employé</h2>
            <form onSubmit={onCreate} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <Field label="Prénom">
                  <input
                    required
                    className={inputClass}
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                  />
                </Field>
                <Field label="Nom">
                  <input
                    required
                    className={inputClass}
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                  />
                </Field>
              </div>
              <Field label="Nom d'utilisateur">
                <input
                  required
                  minLength={3}
                  className={inputClass}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="ex. a.benali"
                />
              </Field>
              <Field label="E-mail (optionnel)">
                <input
                  type="email"
                  className={inputClass}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </Field>
              <Field label="Mot de passe">
                <input
                  required
                  type="password"
                  minLength={4}
                  className={inputClass}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
              <Field label="Rôle">
                <select
                  className={inputClass}
                  value={role}
                  onChange={(e) =>
                    setRole(e.target.value as "admin" | "employee")
                  }
                >
                  <option value="employee">Employé</option>
                  {user?.role === "admin" ? (
                    <option value="admin">Admin / RH</option>
                  ) : null}
                </select>
              </Field>
              <Field label="Lieu de travail">
                <select
                  className={inputClass}
                  value={workplaceId}
                  onChange={(e) => setWorkplaceId(e.target.value)}
                  required={role === "employee"}
                >
                  <option value="">Choisir…</option>
                  {(workplaces ?? []).map((w) => (
                    <option key={w._id} value={w._id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Département">
                <select
                  className={inputClass}
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  required={role === "employee"}
                >
                  <option value="">Choisir…</option>
                  {(departments ?? []).map((d) => (
                    <option key={d._id} value={d._id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </Field>
              {role === "employee" ? (
                <>
                  {/* <p className="text-sm text-zinc-500 sm:col-span-2">
                    Les objectifs et réalisations, ainsi que le recouvrement,
                    sont additionnés séparément depuis les lieux sélectionnés.
                    Sans lieu de réalisation, aucune prime ne sera calculée.
                    Sans lieu de recouvrement, l&apos;employé ne sera pas
                    responsable du recouvrement.
                  </p> */}
                  <div className="space-y-3 sm:col-span-2">
                    <WorkplaceSourceSelector
                      label="Objectifs et réalisations de ces lieux"
                      workplaces={workplaces ?? []}
                      selectedIds={
                        primeRealisationWorkplaceIds ??
                        (workplaceId
                          ? [workplaceId as Id<"workplaces">]
                          : [])
                      }
                      onChange={setPrimeRealisationWorkplaceIds}
                    />
                    <WorkplaceSourceSelector
                      label="Objectifs et recouvrements de ces lieux"
                      workplaces={workplaces ?? []}
                      selectedIds={
                        primeRecoveryWorkplaceIds ??
                        (workplaceId
                          ? [workplaceId as Id<"workplaces">]
                          : [])
                      }
                      onChange={setPrimeRecoveryWorkplaceIds}
                    />
                  </div>
                  <Field label="Manager">
                    <select
                      required
                      className={inputClass}
                      value={managerId}
                      onChange={(e) => setManagerId(e.target.value)}
                    >
                      <option value="">Choisir…</option>
                      {(managers ?? []).map((m) => (
                        <option key={m._id} value={m._id}>
                          {m.name} ({m.role})
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Prime de base (DZD)">
                    <input
                      required
                      type="number"
                      min={1}
                      className={inputClass}
                      value={baseBonus}
                      onChange={(e) => setBaseBonus(e.target.value)}
                    />
                  </Field>
                </>
              ) : null}
              <div className="grid grid-cols-2 gap-2">
                <Field label="Salaire de base">
                  <input
                    type="number"
                    className={inputClass}
                    value={baseSalary}
                    onChange={(e) => setBaseSalary(e.target.value)}
                  />
                </Field>
                <Field label="annuel de congés (jours)">
                  <input
                    type="number"
                    min={0}
                    className={inputClass}
                    value={annualLeaveQuota}
                    onChange={(e) => setAnnualLeaveQuota(e.target.value)}
                  />
                </Field>
              </div>
              {role === "employee" ? (
                <>
                  <Field label="Date d'embauche">
                    <input
                      type="date"
                      required
                      className={inputClass}
                      value={hireDate}
                      onChange={(e) => setHireDate(e.target.value)}
                    />
                  </Field>
                  <Field label="ID ZKTeco (empreinte)">
                    <input
                      className={inputClass}
                      value={zktecoUserId}
                      onChange={(e) => setZktecoUserId(e.target.value)}
                      placeholder="ex. 1 — ID machine K50 Pro"
                    />
                  </Field>
                </>
              ) : null}

              {role === "employee" ? (
                <div className="rounded-xl bg-zinc-50 p-3">
                  <p className="mb-2 text-xs font-semibold uppercase text-zinc-500">
                    Pages visibles
                  </p>
                  {/* <p className="mb-2 text-xs text-zinc-500">
                    Les pages d&apos;administration sélectionnées donnent accès
                    à leurs actions. Seul un administrateur peut modifier ces
                    droits ou créer un compte admin.
                  </p> */}
                  <div className="space-y-2">
                    <p className="pt-1 text-xs font-semibold text-zinc-500">
                      Espace employé
                    </p>
                    {APP_PAGES.filter((page) => !page.key.startsWith("admin-")).map((page) => (
                      <label
                        key={page.key}
                        className="flex items-center gap-2 text-sm"
                      >
                        <input
                          type="checkbox"
                          className="accent-[#0088E8]"
                          checked={allowedPages.includes(page.key)}
                          onChange={() =>
                            setAllowedPages((prev) =>
                              prev.includes(page.key)
                                ? prev.filter((p) => p !== page.key)
                                : [...prev, page.key]
                            )
                          }
                        />
                        {page.label}
                      </label>
                    ))}
                    {user?.role === "admin" ? (
                      <>
                        <p className="pt-2 text-xs font-semibold text-zinc-500">
                          Pages d&apos;administration
                        </p>
                        {APP_PAGES.filter((page) =>
                          page.key.startsWith("admin-")
                        ).map((page) => (
                          <label
                            key={page.key}
                            className="flex items-center gap-2 text-sm"
                          >
                            <input
                              type="checkbox"
                              className="accent-[#0088E8]"
                              checked={allowedPages.includes(page.key)}
                              onChange={() =>
                                setAllowedPages((prev) =>
                                  prev.includes(page.key)
                                    ? prev.filter((p) => p !== page.key)
                                    : [...prev, page.key]
                                )
                              }
                            />
                            {page.label}
                          </label>
                        ))}
                      </>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <PrimaryButton type="submit" disabled={busy} className="w-full">
                Créer
              </PrimaryButton>
            </form>
          </Card>

          <div className="space-y-3">
            {filtered.map((u) => {
              const expanded = expandedId === u._id;
              return (
                <div
                  key={u._id}
                  className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm"
                >
                  <div className="flex items-start gap-3 px-5 py-4">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedId((id) => (id === u._id ? null : u._id))
                      }
                      className="min-w-0 flex-1 text-left transition hover:opacity-80"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-zinc-900">{u.name}</h3>
                        <Badge
                          className={
                            u.role === "admin"
                              ? "bg-[#0088E8]/10 text-[#0088E8]"
                              : "bg-zinc-100 text-zinc-600"
                          }
                        >
                          {u.role}
                        </Badge>
                        {u.resignedAt ? (
                          <Badge className="bg-red-50 text-red-700">
                            démission
                          </Badge>
                        ) : !u.isActive ? (
                          <Badge className="bg-amber-50 text-amber-700">
                            inactif
                          </Badge>
                        ) : null}
                      </div>
                      <p className="text-sm text-zinc-500">
                        @{u.username || "—"}
                        {u.email ? ` · ${u.email}` : ""}
                      </p>
                      <p className="text-xs text-zinc-400">
                        {u.department || "Sans département"}
                        {u.workplace ? ` · ${u.workplace}` : ""} ·{" "}
                        {moneyDZD(u.baseSalary)} ·{" "}
                        Prime base {moneyDZD(u.baseBonus)}{" "}
                        · Solde congés {u.annualLeaveBalance}/
                        {u.annualLeaveQuota}
                        {u.hireDate
                          ? ` · Embauche ${formatDate(u.hireDate)}`
                          : ""}
                      </p>
                      {u.managerName ? (
                        <p className="text-xs text-zinc-400">
                          Manager : {u.managerName}
                        </p>
                      ) : null}
                      {!expanded ? (
                        <p className="mt-1 text-xs text-zinc-400">
                          {u.role === "admin"
                            ? "Accès complet au back-office RH"
                            : "Cliquer pour voir badge, pages et fiche"}
                        </p>
                      ) : null}
                    </button>

                    <div className="flex shrink-0 items-center gap-2">
                      {u.role === "employee" && !u.resignedAt ? (
                        <SecondaryButton
                          type="button"
                          className="border-red-200 text-red-700 hover:bg-red-50"
                          onClick={() => {
                            setStoppingDate(todayISOLocal());
                            setResigningEmployee({ _id: u._id, name: u.name });
                          }}
                        >
                          Démission
                        </SecondaryButton>
                      ) : null}
                      {!u.resignedAt ? (
                        <SecondaryButton
                          type="button"
                          onClick={() => {
                            if (!token) return;
                            void setActive({
                              token,
                              userId: u._id,
                              isActive: !u.isActive,
                            });
                          }}
                        >
                          {u.isActive ? "Désactiver" : "Activer"}
                        </SecondaryButton>
                      ) : null}
                      <button
                        type="button"
                        aria-label={expanded ? "Réduire" : "Développer"}
                        onClick={() =>
                          setExpandedId((id) => (id === u._id ? null : u._id))
                        }
                        className="rounded-lg p-1 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-600"
                      >
                        <ChevronDown
                          className={`h-5 w-5 transition-transform ${
                            expanded ? "rotate-180" : ""
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  {expanded ? (
                    <div className="border-t border-zinc-100 px-5 pb-5 pt-4">
                      {u.role === "employee" ? (
                        <>
                          <div>
                            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
                              Badge pointage
                            </p>
                            <EmployeeBarcode value={u.barcode} name={u.name} />
                          </div>

                          {user?.role === "admin" ? (
                            <div className="mt-4">
                              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
                                Pages visibles
                              </p>
                              <p className="mb-2 text-xs font-semibold text-zinc-500">
                                Espace employé
                              </p>
                              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                {APP_PAGES.filter(
                                  (page) => !page.key.startsWith("admin-")
                                ).map((page) => {
                                  const checked = u.allowedPages.includes(
                                    page.key
                                  );
                                  return (
                                    <label
                                      key={page.key}
                                      className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm ${
                                        checked
                                          ? "border-[#0088E8]/30 bg-[#0088E8]/5"
                                          : "border-zinc-200 bg-zinc-50"
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        className="accent-[#0088E8]"
                                        checked={checked}
                                        onChange={() =>
                                          onTogglePage(
                                            u._id,
                                            u.allowedPages,
                                            page.key
                                          )
                                        }
                                      />
                                      {page.label}
                                    </label>
                                  );
                                })}
                              </div>
                              <p className="mb-2 mt-4 text-xs font-semibold text-zinc-500">
                                Pages d&apos;administration
                              </p>
                              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                {APP_PAGES.filter((page) =>
                                  page.key.startsWith("admin-")
                                ).map((page) => {
                                  const checked = u.allowedPages.includes(
                                    page.key
                                  );
                                  return (
                                    <label
                                      key={page.key}
                                      className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm ${
                                        checked
                                          ? "border-[#0088E8]/30 bg-[#0088E8]/5"
                                          : "border-zinc-200 bg-zinc-50"
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        className="accent-[#0088E8]"
                                        checked={checked}
                                        onChange={() =>
                                          onTogglePage(
                                            u._id,
                                            u.allowedPages,
                                            page.key
                                          )
                                        }
                                      />
                                      {page.label}
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          ) : null}

                          <EmployeeQuickEdit
                            user={u}
                            token={token!}
                            departments={departments ?? []}
                            workplaces={workplaces ?? []}
                            managers={(managers ?? []).filter(
                              (m) => m._id !== u._id
                            )}
                            onSave={updateEmployee}
                          />
                        </>
                      ) : (
                        <p className="text-sm text-zinc-500">
                          Accès complet au back-office RH.
                        </p>
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </PageShell>
    </RequireAuth>
  );
}

function EmployeeQuickEdit({
  user,
  token,
  departments,
  workplaces,
  managers,
  onSave,
}: {
  user: {
    _id: Id<"users">;
    firstName: string;
    lastName: string;
    department: string;
    departmentId: Id<"departments"> | null;
    workplaceId?: Id<"workplaces"> | null;
    primeRealisationWorkplaceIds: Id<"workplaces">[];
    primeRecoveryWorkplaceIds: Id<"workplaces">[];
    managerId: Id<"users"> | null;
    phone: string;
    baseSalary: number;
    baseBonus: number;
    annualLeaveQuota: number;
    hireDate?: number | null;
    zktecoUserId?: string;
  };
  token: string;
  departments: {
    _id: Id<"departments">;
    name: string;
    workplaceId?: Id<"workplaces"> | null;
  }[];
  workplaces: {
    _id: Id<"workplaces">;
    name: string;
  }[];
  managers: { _id: Id<"users">; name: string; role: string }[];
  onSave: (args: {
    token: string;
    userId: Id<"users">;
    firstName: string;
    lastName: string;
    departmentId?: Id<"departments">;
    workplaceId?: Id<"workplaces">;
    primeRealisationWorkplaceIds: Id<"workplaces">[];
    primeRecoveryWorkplaceIds: Id<"workplaces">[];
    managerId?: Id<"users">;
    phone: string;
    baseSalary: number;
    baseBonus: number;
    annualLeaveQuota: number;
    hireDate?: number;
    zktecoUserId?: string;
  }) => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    firstName: user.firstName,
    lastName: user.lastName,
    departmentId: user.departmentId ?? "",
    workplaceId: user.workplaceId ?? "",
    primeRealisationWorkplaceIds: user.primeRealisationWorkplaceIds,
    primeRecoveryWorkplaceIds: user.primeRecoveryWorkplaceIds,
    managerId: user.managerId ?? "",
    phone: user.phone,
    baseSalary: user.baseSalary,
    baseBonus: user.baseBonus,
    annualLeaveQuota: user.annualLeaveQuota,
    hireDate: hireDateInputValue(user.hireDate),
    zktecoUserId: user.zktecoUserId ?? "",
  });
  const [msg, setMsg] = useState("");

  return (
    <div className="mt-4 border-t border-zinc-100 pt-4">
      {msg ? (
        <FeedbackNotification
          type="success"
          message={msg}
          onDismiss={() => setMsg("")}
        />
      ) : null}
      <SecondaryButton type="button" onClick={() => setOpen((v) => !v)}>
        {open ? "Fermer la fiche" : "Modifier la fiche"}
      </SecondaryButton>
      {open ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <Field label="Prénom">
            <input
              className={inputClass}
              value={form.firstName}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, firstName: e.target.value }))
              }
            />
          </Field>
          <Field label="Nom">
            <input
              className={inputClass}
              value={form.lastName}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, lastName: e.target.value }))
              }
            />
          </Field>
          <Field label="Lieu de travail">
            <select
              className={inputClass}
              value={form.workplaceId}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, workplaceId: e.target.value }))
              }
            >
              <option value="">Choisir…</option>
              {workplaces.map((w) => (
                <option key={w._id} value={w._id}>
                  {w.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Département">
            <select
              className={inputClass}
              value={form.departmentId}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, departmentId: e.target.value }))
              }
            >
              <option value="">Choisir…</option>
              {departments.map((d) => (
                <option key={d._id} value={d._id}>
                  {d.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="space-y-3 sm:col-span-2">
            {/* <p className="text-sm text-zinc-500">
              Les montants des lieux sélectionnés sont additionnés
              séparément pour les objectifs/réalisations et le recouvrement.
            </p> */}
            <WorkplaceSourceSelector
              label="Objectifs et réalisations de ces lieux"
              workplaces={workplaces}
              selectedIds={form.primeRealisationWorkplaceIds}
              onChange={(ids) =>
                setForm((prev) => ({
                  ...prev,
                  primeRealisationWorkplaceIds: ids,
                }))
              }
            />
            <WorkplaceSourceSelector
              label="Objectifs et recouvrements de ces lieux"
              workplaces={workplaces}
              selectedIds={form.primeRecoveryWorkplaceIds}
              onChange={(ids) =>
                setForm((prev) => ({
                  ...prev,
                  primeRecoveryWorkplaceIds: ids,
                }))
              }
            />
          </div>
          <Field label="Manager">
            <select
              className={inputClass}
              value={form.managerId}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, managerId: e.target.value }))
              }
            >
              <option value="">Choisir…</option>
              {managers.map((m) => (
                <option key={m._id} value={m._id}>
                  {m.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Téléphone">
            <input
              className={inputClass}
              value={form.phone}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, phone: e.target.value }))
              }
            />
          </Field>
          <Field label="Salaire de base">
            <input
              type="number"
              className={inputClass}
              value={form.baseSalary}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  baseSalary: Number(e.target.value),
                }))
              }
            />
          </Field>
          <Field label="Prime de base (DZD)">
            <input
              required
              type="number"
              min={1}
              className={inputClass}
              value={form.baseBonus}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  baseBonus: Number(e.target.value),
                }))
              }
            />
          </Field>
          <Field label="Date d'embauche">
            <input
              type="date"
              required
              className={inputClass}
              value={form.hireDate}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, hireDate: e.target.value }))
              }
            />
          </Field>
          <Field label="ID ZKTeco (empreinte)">
            <input
              className={inputClass}
              value={form.zktecoUserId}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, zktecoUserId: e.target.value }))
              }
              placeholder="ex. 1"
            />
          </Field>
          <Field label="Quota annuel de congés (jours)">
            <input
              type="number"
              min={0}
              className={inputClass}
              value={form.annualLeaveQuota}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  annualLeaveQuota: Number(e.target.value),
                }))
              }
            />
          </Field>
          <div className="flex items-end">
            <PrimaryButton
              type="button"
              onClick={async () => {
                const hireTs = hireDateToTimestamp(form.hireDate);
                if (!hireTs) {
                  setMsg("");
                  return;
                }
                await onSave({
                  token,
                  userId: user._id,
                  firstName: form.firstName,
                  lastName: form.lastName,
                  departmentId: form.departmentId
                    ? (form.departmentId as Id<"departments">)
                    : undefined,
                  workplaceId: form.workplaceId
                    ? (form.workplaceId as Id<"workplaces">)
                    : undefined,
                  primeRealisationWorkplaceIds:
                    form.primeRealisationWorkplaceIds,
                  primeRecoveryWorkplaceIds: form.primeRecoveryWorkplaceIds,
                  managerId: form.managerId
                    ? (form.managerId as Id<"users">)
                    : undefined,
                  phone: form.phone,
                  baseSalary: form.baseSalary,
                  baseBonus: form.baseBonus,
                  annualLeaveQuota: form.annualLeaveQuota,
                  hireDate: hireTs,
                  zktecoUserId: form.zktecoUserId,
                });
                setMsg("Fiche enregistrée");
              }}
            >
              Enregistrer
            </PrimaryButton>
          </div>
        </div>
      ) : null}
    </div>
  );
}
