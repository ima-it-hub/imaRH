"use client";

import { FormEvent, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../../../convex/_generated/api";
import type { Id } from "../../../../../convex/_generated/dataModel";
import { FeedbackNotification } from "@/components/FeedbackNotifications";
import { PageShell } from "@/components/PageShell";
import { RequireAuth } from "@/components/RequireAuth";
import {
  Badge,
  Card,
  Field,
  PrimaryButton,
  SecondaryButton,
  StatCard,
  inputClass,
} from "@/components/ui";
import { useAuth } from "@/lib/auth";
import {
  formatDate,
  moneyDZD,
  paymentStatusLabel,
  statusBadgeClass,
} from "@/lib/format";
import { printFinanceHistory } from "@/lib/pdfExport";

export default function FinancesPage() {
  const { token, user } = useAuth();
  const [selectedYear, setSelectedYear] = useState(
    () => new Date().getFullYear()
  );
  const balance = useQuery(api.finances.myBalance, token ? { token } : "skip");
  const salaries = useQuery(api.finances.mySalaries, token ? { token } : "skip");
  const bonuses = useQuery(api.finances.myBonuses, token ? { token } : "skip");
  const openingBalances = useQuery(
    api.finances.myAnnualOpeningBalances,
    token ? { token } : "skip"
  );
  const annualBalance = useQuery(
    api.finances.myAnnualBalance,
    token ? { token, year: selectedYear } : "skip"
  );
  const lateDeductions = useQuery(
    api.finances.myLateDeductions,
    token ? { token } : "skip"
  );
  const annualLeaveSettlements = useQuery(
    api.finances.myAnnualLeaveSettlements,
    token ? { token } : "skip"
  );
  const orders = useQuery(
    api.finances.myPaymentOrders,
    token ? { token } : "skip"
  );
  const requestPayment = useMutation(api.finances.requestPayment);
  const confirmPaymentReceived = useMutation(
    api.finances.confirmPaymentReceived
  );

  const [tab, setTab] = useState<
    "salaires" | "primes" | "retards" | "conges" | "paiements"
  >("paiements");
  const [type, setType] = useState<"SALAIRE_MENSUEL" | "ACOMPTE" | "PRIME">(
    "ACOMPTE"
  );
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const available = balance?.available ?? 0;
  const selectedSalaries = (salaries ?? []).filter(
    (salary) => salary.year === selectedYear
  );
  const selectedBonuses = (bonuses ?? []).filter(
    (bonus) =>
      bonus.title !== "Solde antérieur importé" &&
      (bonus.year ?? new Date(bonus.attributedAt).getFullYear()) === selectedYear
  );
  const selectedLateDeductions = (lateDeductions ?? []).filter(
    (deduction) => deduction.year === selectedYear
  );
  const selectedLeaveSettlements = (annualLeaveSettlements ?? []).filter(
    (settlement) =>
      new Date(settlement.createdAt).getFullYear() === selectedYear
  );
  const selectedOrders = (orders ?? []).filter(
    (order) => new Date(order.requestedAt).getFullYear() === selectedYear
  );
  const financeYears = Array.from(
    new Set([
      new Date().getFullYear(),
      ...(salaries ?? []).map((salary) => salary.year),
      ...(bonuses ?? []).map(
        (bonus) =>
          bonus.year ?? new Date(bonus.attributedAt).getFullYear()
      ),
      ...(lateDeductions ?? []).map((deduction) => deduction.year),
      ...(annualLeaveSettlements ?? []).map((settlement) =>
        new Date(settlement.createdAt).getFullYear()
      ),
      ...(orders ?? []).map((order) =>
        new Date(order.requestedAt).getFullYear()
      ),
      ...(openingBalances ?? []).map((openingBalance) => openingBalance.year),
    ])
  ).sort((a, b) => b - a);
  const selectedOpeningBalance = annualBalance?.openingBalance ?? 0;
  const selectedOpeningLeaveAmount = annualBalance?.openingLeaveAmount ?? 0;
  const selectedSalaryTotal = annualBalance?.totalSalaries ?? 0;
  const selectedBonusTotal = annualBalance?.totalBonuses ?? 0;
  const selectedYearAvailable = annualBalance?.available ?? 0;

  async function onRequest(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    const value = Number(amount);
    setBusy(true);
    setError("");
    setSuccess("");

    if (value > available) {
      setError(
        `Vous ne pouvez pas demander plus que votre solde disponible (${moneyDZD(available)})`
      );
      setBusy(false);
      return;
    }

    try {
      await requestPayment({
        token,
        type,
        amount: value,
        note,
      });
      setSuccess("Demande envoyée");
      setAmount("");
      setNote("");
      setTab("paiements");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur");
    } finally {
      setBusy(false);
    }
  }

  async function onConfirmReceipt(orderId: Id<"paymentOrders">) {
    if (!token) return;
    if (!window.confirm("Confirmez-vous avoir reçu ce paiement ?")) return;
    setConfirmingId(orderId);
    setError("");
    setSuccess("");
    try {
      await confirmPaymentReceived({ token, orderId });
      try {
        const emailResponse = await fetch("/api/payments/send-receipt", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token, orderId }),
        });
        const emailResult = (await emailResponse.json()) as { error?: string };
        if (!emailResponse.ok) {
          setSuccess(
            `Réception confirmée. Le reçu n'a pas pu être envoyé par email : ${emailResult.error ?? "erreur d'envoi"}.`
          );
        } else {
          setSuccess(
            "Réception du paiement confirmée. Le reçu a été envoyé par email (rh@ima.dz)."
          );
        }
      } catch {
        setSuccess(
          "Réception confirmée. L'envoi du reçu par email a échoué."
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur");
    } finally {
      setConfirmingId(null);
    }
  }

  return (
    <RequireAuth role="employee" page="finances">
      <PageShell
        title="Rémunération & Primes"
        description="Consultez vos salaires, primes et solde disponible pour vos demandes de paiement."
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
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm text-zinc-600">
              <span className="mb-1 block">Année</span>
              <select
                className={inputClass}
                value={selectedYear}
                onChange={(event) => setSelectedYear(Number(event.target.value))}
              >
                {financeYears.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            </label>
            <p className="pb-2 text-sm text-zinc-500">
              Imprimez le tableau mensuel de l’année sélectionnée.
            </p>
          </div>
          <SecondaryButton
            type="button"
            disabled={
              !user ||
              annualBalance === undefined ||
              salaries === undefined ||
              bonuses === undefined ||
              lateDeductions === undefined ||
              annualLeaveSettlements === undefined ||
              orders === undefined
            }
            onClick={() => {
              if (!user) return;
              try {
                printFinanceHistory({
                  employeeName: user.name,
                  year: selectedYear,
                  openingBalance: selectedOpeningBalance,
                  openingLeaveAmount: selectedOpeningLeaveAmount,
                  leaveCompensation:
                    selectedOpeningLeaveAmount +
                    selectedLeaveSettlements.reduce(
                      (sum, settlement) => sum + settlement.amount,
                      0
                    ),
                  availableBalance: selectedYearAvailable,
                  salaries: selectedSalaries,
                  bonuses: selectedBonuses,
                  lateDeductions: selectedLateDeductions,
                  leaveSettlements: selectedLeaveSettlements,
                  orders: selectedOrders,
                });
              } catch (err) {
                setError(err instanceof Error ? err.message : "Impression impossible");
              }
            }}
          >
            Imprimer
          </SecondaryButton>
        </div>

        <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <StatCard
            label="Solde disponible"
            value={moneyDZD(selectedYearAvailable)}
            hint="Inclut les primes à partir du troisième mois après leur attribution."
          />
          <StatCard
            label="Total salaires"
            value={moneyDZD(selectedSalaryTotal)}
          />
          <StatCard
            label="Total primes"
            value={moneyDZD(selectedBonusTotal)}
          />
        </div>

        <div className="mb-4 flex flex-wrap gap-2">
          {(
            [
              ["paiements", "Paiements"],
              ["salaires", "Salaires"],
              ["primes", "Primes"],
              ["retards", "Retards"],
              ["conges", "Congés"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-full px-4 py-2 text-sm font-medium ${
                tab === key
                  ? "bg-[#0088E8] text-white"
                  : "bg-white text-zinc-600 ring-1 ring-zinc-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "salaires" ? (
          <Card>
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="text-xs uppercase text-zinc-500">
                  <tr>
                    <th className="pb-3 text-left">Période</th>
                    <th className="pb-3 text-left">Base</th>
                    <th className="pb-3 text-left">Net</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedSalaries.map((s) => (
                    <tr key={s._id} className="border-t border-zinc-100">
                      <td className="py-3">
                        {s.month}/{s.year}
                      </td>
                      <td className="py-3">{moneyDZD(s.baseSalary)}</td>
                      <td className="py-3 font-medium">
                        {moneyDZD(s.netPay ?? s.baseSalary)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!selectedSalaries.length ? (
                <p className="py-4 text-sm text-zinc-500">
                  Aucun bulletin pour {selectedYear}.
                </p>
              ) : null}
            </div>
          </Card>
        ) : null}

        {tab === "retards" ? (
          <Card>
            <div className="space-y-3">
              {selectedLateDeductions.map((row) => (
                <div
                  key={row._id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-100 px-4 py-3"
                >
                  <div>
                    <p className="font-medium text-zinc-900">
                      Retenue validée —{" "}
                      {new Date(row.year, row.month - 1, 1).toLocaleString(
                        "fr-DZ",
                        { month: "long", year: "numeric" }
                      )}
                    </p>
                  </div>
                  <p className="text-lg font-semibold text-red-600">
                    -{moneyDZD(row.amount)}
                  </p>
                </div>
              ))}
              {!selectedLateDeductions.length ? (
                <p className="text-sm text-zinc-500">
                  Aucune retenue pour retard en {selectedYear}.
                </p>
              ) : null}
            </div>
          </Card>
        ) : null}

        {tab === "conges" ? (
          <Card>
            <div className="space-y-3">
              {selectedLeaveSettlements.map((settlement) => (
                <div
                  key={settlement._id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-100 px-4 py-3"
                >
                  <div>
                    <p className="font-medium text-zinc-900">
                      {settlement.kind === "YEAR_END"
                        ? `Conversion des congés restants — ${settlement.year}`
                        : `Solde de congés à la démission — ${settlement.year}`}
                    </p>
                    <p className="text-sm text-zinc-500">
                      {settlement.days > 0 ? "+" : ""}
                      {settlement.days} jour(s)
                    </p>
                  </div>
                  <p
                    className={`text-lg font-semibold ${
                      settlement.amount < 0 ? "text-red-600" : "text-[#0088E8]"
                    }`}
                  >
                    {settlement.amount < 0 ? "−" : "+"}
                    {moneyDZD(Math.abs(settlement.amount))}
                  </p>
                </div>
              ))}
              {!selectedLeaveSettlements.length ? (
                <p className="text-sm text-zinc-500">
                  Aucune régularisation de congés en {selectedYear}.
                </p>
              ) : null}
            </div>
          </Card>
        ) : null}

        {tab === "primes" ? (
          <Card>
            <div className="space-y-3">
              {selectedBonuses.map((b) => (
                <div
                  key={b._id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-100 px-4 py-3"
                >
                  <div>
                    <p className="font-medium text-zinc-900">{b.title}</p>
                  </div>
                  <p className="text-lg font-semibold text-[#0088E8]">
                    {moneyDZD(b.amount)}
                  </p>
                </div>
              ))}
              {!selectedBonuses.length ? (
                <p className="text-sm text-zinc-500">
                  Aucune prime en {selectedYear}.
                </p>
              ) : null}
            </div>
          </Card>
        ) : null}

        {tab === "paiements" ? (
          <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
            <Card>
              <h2 className="font-semibold text-zinc-900">
                Demander un paiement
              </h2>
              <p className="mt-2 rounded-xl bg-[#0088E8]/5 px-3 py-2 text-sm text-[#0088E8]">
                Solde disponible pour une demande :{" "}
                <strong>{moneyDZD(available)}</strong>
              </p>
              <form onSubmit={onRequest} className="mt-4 space-y-3">
                <Field label="Type">
                  <select
                    className={inputClass}
                    value={type}
                    onChange={(e) =>
                      setType(
                        e.target.value as "SALAIRE_MENSUEL" | "ACOMPTE" | "PRIME"
                      )
                    }
                  >
                    <option value="ACOMPTE">Acompte</option>
                    <option value="SALAIRE_MENSUEL">Salaire mensuel</option>
                    <option value="PRIME">Prime</option>
                  </select>
                </Field>
                <Field label="Montant (DZD)">
                  <input
                    required
                    type="number"
                    min={1}
                    max={available || undefined}
                    step={1}
                    className={inputClass}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder={`Max ${available}`}
                  />
                </Field>
                <Field label="Note">
                  <textarea
                    className={inputClass}
                    rows={3}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </Field>
                <PrimaryButton
                  type="submit"
                  disabled={busy || available <= 0}
                  className="w-full"
                >
                  {available <= 0 ? "Solde insuffisant" : "Envoyer"}
                </PrimaryButton>
              </form>
            </Card>

            <Card>
              <h2 className="mb-4 font-semibold text-zinc-900">
                Suivi des demandes
              </h2>
              <div className="space-y-3">
                {selectedOrders.map((o) => (
                  <div
                    key={o._id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-zinc-100 px-4 py-3"
                  >
                    <div>
                      <p className="font-medium text-zinc-900">
                        {o.type} · {moneyDZD(o.amount)}
                      </p>
                      <p className="text-xs text-zinc-500">
                        {formatDate(o.requestedAt)}
                      </p>
                      {o.status === "A_CONFIRMER" && o.disbursedAt ? (
                        <p className="text-xs text-amber-700">
                          Remis le {formatDate(o.disbursedAt)}
                        </p>
                      ) : null}
                    </div>
                    <Badge className={statusBadgeClass(o.status)}>
                      {paymentStatusLabel(o.status)}
                    </Badge>
                    {o.status === "A_CONFIRMER" ? (
                      <PrimaryButton
                        type="button"
                        className="px-3 py-1.5 text-xs"
                        disabled={confirmingId === o._id}
                        onClick={() => void onConfirmReceipt(o._id)}
                      >
                        {confirmingId === o._id
                          ? "Confirmation…"
                          : "Confirmer la réception"}
                      </PrimaryButton>
                    ) : null}
                  </div>
                ))}
                {!selectedOrders.length ? (
                  <p className="text-sm text-zinc-500">
                    Aucune demande en {selectedYear}.
                  </p>
                ) : null}
              </div>
            </Card>
          </div>
        ) : null}
      </PageShell>
    </RequireAuth>
  );
}
