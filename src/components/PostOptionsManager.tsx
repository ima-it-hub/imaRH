"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Plus, Trash2 } from "lucide-react";
import { api } from "../../convex/_generated/api";
import { FeedbackNotification } from "@/components/FeedbackNotifications";
import { SecondaryButton, inputClass } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import {
  DEFAULT_BASE_SALARY_SETTINGS,
  withJobOptionsAsPostSource,
  withPositionsAsPostSource,
  type BaseSalarySettings,
} from "@/lib/baseSalary";

export function PostOptionsManager({ onSaved }: { onSaved: () => void }) {
  const { token } = useAuth();
  const savedSettings = useQuery(
    api.baseSalary.settings,
    token ? { token } : "skip"
  );
  const saveSettings = useMutation(api.baseSalary.saveSettings);
  const [settingsDraft, setSettingsDraft] =
    useState<BaseSalarySettings | null>(null);
  const [assignmentRenames, setAssignmentRenames] = useState<
    Record<string, string>
  >({});
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const settings =
    settingsDraft ?? savedSettings ?? DEFAULT_BASE_SALARY_SETTINGS;

  function updateSettings(
    update: (current: BaseSalarySettings) => BaseSalarySettings
  ) {
    setError("");
    setSettingsDraft((current) =>
      update(current ?? savedSettings ?? DEFAULT_BASE_SALARY_SETTINGS)
    );
  }

  function changeAssignment(index: number, value: string) {
    const previousValue = settings.lists.assignment[index];
    if (previousValue !== value) {
      const renamedEntry = Object.entries(assignmentRenames).find(
        ([, nextName]) => nextName === previousValue
      );
      const originalName =
        renamedEntry?.[0] ??
        (savedSettings?.lists.assignment.includes(previousValue)
          ? previousValue
          : undefined);
      if (originalName !== undefined) {
        setAssignmentRenames((previous) => {
          const next = { ...previous };
          if (originalName === value) {
            delete next[originalName];
          } else {
            next[originalName] = value;
          }
          return next;
        });
      }
    }

    updateSettings((current) =>
      withPositionsAsPostSource({
        ...current,
        lists: {
          ...current.lists,
          assignment: current.lists.assignment.map((item, itemIndex) =>
            itemIndex === index ? value : item
          ),
        },
        positions: current.positions.map((position) =>
          position.assignment === previousValue
            ? { ...position, assignment: value }
            : position
        ),
      })
    );
  }

  function removeAssignment(index: number) {
    const removedValue = settings.lists.assignment[index];
    setAssignmentRenames((previous) => {
      const originalName = Object.entries(previous).find(
        ([, nextName]) => nextName === removedValue
      )?.[0];
      if (!originalName) return previous;
      const next = { ...previous };
      delete next[originalName];
      return next;
    });
    updateSettings((current) => ({
      ...current,
      lists: {
        ...current.lists,
        assignment: current.lists.assignment.filter(
          (_, itemIndex) => itemIndex !== index
        ),
      },
    }));
  }

  async function onSaveSettings() {
    if (!token || !savedSettings) return;
    setBusy(true);
    setError("");
    try {
      await saveSettings({
        token,
        settings,
        renames: Object.entries(assignmentRenames).map(([from, to]) => ({
          from,
          to,
        })),
      });
      setSettingsDraft(null);
      setAssignmentRenames({});
      setOpen(false);
      onSaved();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Erreur d'enregistrement."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SecondaryButton type="button" onClick={() => setOpen(true)}>
        Liste Postes
      </SecondaryButton>
      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy) setOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="post-options-title"
            className="flex max-h-[92vh] w-full max-w-6xl flex-col rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between gap-4 border-b border-zinc-100 p-5">
              <h2
                id="post-options-title"
                className="text-lg font-semibold text-zinc-900"
              >
                Liste Postes — postes par affectation
              </h2>
              <button
                type="button"
                disabled={busy}
                className="rounded-lg px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100 disabled:opacity-50"
                onClick={() => setOpen(false)}
              >
                Fermer
              </button>
            </div>
            <div className="space-y-5 overflow-y-auto p-5">
              {error ? (
                <FeedbackNotification
                  type="error"
                  message={error}
                  onDismiss={() => setError("")}
                />
              ) : null}
              {!savedSettings ? (
                <p className="text-sm text-zinc-500">
                  Chargement des paramètres…
                </p>
              ) : (
                <>
                  <section className="rounded-xl border border-zinc-200 p-3">
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <h3 className="font-semibold text-zinc-900">
                        Services / affectations
                      </h3>
                      <button
                        type="button"
                        disabled={busy}
                        aria-label="Ajouter un service"
                        title="Ajouter un service"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 text-[#0076c8] hover:bg-zinc-50"
                        onClick={() =>
                          updateSettings((current) => ({
                            ...current,
                            lists: {
                              ...current.lists,
                              assignment: [...current.lists.assignment, ""],
                            },
                          }))
                        }
                      >
                        <Plus aria-hidden="true" className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="space-y-2">
                      {settings.lists.assignment.map((assignment, index) => (
                        <div
                          key={`assignment-${index}`}
                          className="flex gap-2"
                        >
                          <input
                            className={inputClass}
                            aria-label={`Service / affectation ${index + 1}`}
                            disabled={busy}
                            value={assignment}
                            onChange={(event) =>
                              changeAssignment(index, event.target.value)
                            }
                          />
                          <button
                            type="button"
                            aria-label={`Supprimer le service ${assignment}`}
                            title={`Supprimer le service ${assignment}`}
                            disabled={
                              settings.lists.assignment.length <= 1 || busy
                            }
                            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                            onClick={() => removeAssignment(index)}
                          >
                            <Trash2 aria-hidden="true" className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                  <p className="text-xs text-zinc-500">
                    Les services définis ici servent à classer les postes de la
                    liste ci-dessous.
                  </p>
                  <section>
                    <div className="mb-2 flex items-center justify-between">
                      <h3 className="font-semibold text-zinc-900">
                        Postes par service
                      </h3>
                      <button
                        type="button"
                        disabled={busy}
                        aria-label="Ajouter un poste"
                        title="Ajouter un poste"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 text-[#0076c8] hover:bg-zinc-50"
                        onClick={() =>
                          updateSettings((current) =>
                            withJobOptionsAsPostSource(current, [
                              ...current.jobOptions,
                              {
                                title: "",
                                assignment:
                                  current.lists.assignment[0] ?? "",
                              },
                            ])
                          )
                        }
                      >
                        <Plus aria-hidden="true" className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="overflow-x-auto rounded-xl border border-zinc-200">
                      <table className="min-w-full text-sm">
                        <thead className="bg-zinc-50 text-left text-xs text-zinc-600">
                          <tr>
                            <th className="p-3 pr-3">
                              Service / affectation
                            </th>
                            <th className="p-3 pr-3">Poste</th>
                            <th className="w-14 p-3 text-center">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {settings.jobOptions.map((option, index) => (
                            <tr
                              key={`job-option-${index}`}
                              className="border-t border-zinc-100 even:bg-zinc-50/50"
                            >
                              <td className="p-2 pr-3">
                                <select
                                  className={inputClass}
                                  disabled={busy}
                                  value={option.assignment}
                                  onChange={(event) =>
                                    updateSettings((current) => {
                                      const nextJobOptions =
                                        current.jobOptions.map(
                                          (item, itemIndex) =>
                                            itemIndex === index
                                              ? {
                                                  ...item,
                                                  assignment:
                                                    event.target.value,
                                                }
                                              : item
                                        );
                                      return withJobOptionsAsPostSource(
                                        current,
                                        nextJobOptions
                                      );
                                    })
                                  }
                                >
                                  {settings.lists.assignment.map(
                                    (assignment) => (
                                      <option
                                        key={assignment}
                                        value={assignment}
                                      >
                                        {assignment}
                                      </option>
                                    )
                                  )}
                                </select>
                              </td>
                              <td className="p-2 pr-3">
                                <input
                                  className={inputClass}
                                  aria-label={`Poste ${index + 1}`}
                                  disabled={busy}
                                  value={option.title}
                                  onChange={(event) =>
                                    updateSettings((current) => {
                                      const nextJobOptions =
                                        current.jobOptions.map(
                                          (item, itemIndex) =>
                                            itemIndex === index
                                              ? {
                                                  ...item,
                                                  title: event.target.value,
                                                }
                                              : item
                                        );
                                      return withJobOptionsAsPostSource(
                                        current,
                                        nextJobOptions
                                      );
                                    })
                                  }
                                />
                              </td>
                              <td className="p-2 text-center">
                                <button
                                  type="button"
                                  aria-label={`Supprimer le poste ${option.title}`}
                                  title={`Supprimer le poste ${option.title}`}
                                  disabled={
                                    settings.jobOptions.length <= 1 || busy
                                  }
                                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                                  onClick={() =>
                                    updateSettings((current) =>
                                      withJobOptionsAsPostSource(
                                        current,
                                        current.jobOptions.filter(
                                          (_, itemIndex) =>
                                            itemIndex !== index
                                        )
                                      )
                                    )
                                  }
                                >
                                  <Trash2
                                    aria-hidden="true"
                                    className="h-4 w-4"
                                  />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </>
              )}
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-zinc-100 p-4">
              <button
                type="button"
                disabled={busy}
                className="rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                onClick={() => setOpen(false)}
              >
                Fermer
              </button>
              <button
                type="button"
                disabled={busy || !savedSettings}
                className="rounded-lg bg-[#0088E8] px-4 py-2 text-sm font-medium text-white hover:bg-[#0076c8] disabled:cursor-not-allowed disabled:opacity-50"
                onClick={() => void onSaveSettings()}
              >
                {busy ? "Enregistrement…" : "Enregistrer les paramètres"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
