"use client";

import { AI_TASKS, type AiTask } from "@mon-prof/db/constants";
import { useActionState, useState } from "react";
import { saveAiSettingsAction } from "@/app/actions/settings";
import { Button, ErrorList, FormMessage } from "@/components/ui";
import { IDLE } from "@/lib/forms/form-data";
import type { ModelChoice } from "@/lib/forms/settings";
import { submitWithoutReset } from "@/lib/forms/submit";

export interface TaskValue {
  model: string | null;
  effort: string;
  fast: boolean;
}

const TASKS: Record<AiTask, { title: string; description: string }> = {
  conversation: { title: "Conversation", description: "Le prof en direct avec l'enfant." },
  generation: {
    title: "Génération",
    description: "Plans de séance, exercices, mini-examens, explications préparées.",
  },
  correction: {
    title: "Correction",
    description: "Réponses ouvertes, dictées, analyse des photos de devoirs.",
  },
  bilan: { title: "Bilan", description: "Résumés de séance, rapport au parent, notes pour la mémoire." },
};

const selectClass = "w-full rounded-xl border border-ink-soft/40 bg-white px-3 py-2";

export function AiSettingsForm({
  initial,
  models,
  defaultModel,
  defaultModelDisplayName,
}: {
  initial: Record<AiTask, TaskValue>;
  models: ModelChoice[];
  /** Identifiant du modèle par défaut dans la liste, ou `null` s'il n'est pas offert. */
  defaultModel: string | null;
  defaultModelDisplayName: string;
}) {
  const [state, action, pending] = useActionState(saveAiSettingsAction, IDLE);
  const [values, setValues] = useState(initial);
  const errors = state.fieldErrors ?? {};

  const update = (task: AiTask, patch: Partial<TaskValue>) =>
    setValues((current) => {
      const next = { ...current[task], ...patch };
      // Nouveau modèle : on garde l'effort s'il est accepté, sinon « high », sinon le premier.
      if (patch.model !== undefined) {
        const levels = levelsOf(next.model);
        if (levels.length > 0 && !levels.includes(next.effort)) {
          next.effort = levels.includes("high") ? "high" : levels[0];
        }
      }
      return { ...current, [task]: next };
    });

  const modelOf = (slug: string | null) => models.find((m) => m.slug === (slug ?? defaultModel));
  const levelsOf = (slug: string | null) => modelOf(slug)?.reasoningLevels ?? [];

  return (
    <form action={action} onSubmit={submitWithoutReset(action)} noValidate className="space-y-6">
      <FormMessage status={state.status} message={state.message} />
      {AI_TASKS.map((task) => {
        const value = values[task];
        const info = modelOf(value.model);
        const levels = info?.reasoningLevels ?? [];
        const missing = value.model !== null && !models.some((m) => m.slug === value.model);
        return (
          <fieldset key={task} className="rounded-3xl bg-surface p-6 shadow-sm">
            <legend className="px-2 text-xl font-semibold">{TASKS[task].title}</legend>
            <p className="mb-4 text-ink-soft">{TASKS[task].description}</p>
            {missing && (
              <p role="alert" className="mb-4 rounded-xl bg-almost/10 p-3 text-almost-ink">
                Le modèle choisi n&apos;est plus offert par le compte. Le modèle par défaut est
                utilisé en attendant : choisis-en un autre.
              </p>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor={`${task}-model`} className="mb-1 block font-medium">
                  Modèle
                </label>
                <select
                  id={`${task}-model`}
                  name={`${task}.model`}
                  value={value.model ?? ""}
                  onChange={(e) => update(task, { model: e.target.value === "" ? null : e.target.value })}
                  className={selectClass}
                >
                  <option value="">
                    Par défaut ({defaultModelDisplayName}
                    {defaultModel === null ? " : non offert" : ""})
                  </option>
                  {missing && value.model !== null && <option value={value.model}>{value.model}</option>}
                  {models.map((m) => (
                    <option key={m.slug} value={m.slug}>
                      {m.displayName}
                    </option>
                  ))}
                </select>
                <ErrorList id={`${task}-model-erreur`} errors={errors[`${task}.model`]} />
              </div>
              <div>
                <label htmlFor={`${task}-effort`} className="mb-1 block font-medium">
                  Effort de raisonnement
                </label>
                <select
                  id={`${task}-effort`}
                  name={`${task}.effort`}
                  value={value.effort}
                  onChange={(e) => update(task, { effort: e.target.value })}
                  className={selectClass}
                >
                  {(levels.length > 0 ? levels : [value.effort]).map((level) => (
                    <option key={level} value={level}>
                      {level}
                    </option>
                  ))}
                </select>
                <ErrorList id={`${task}-effort-erreur`} errors={errors[`${task}.effort`]} />
              </div>
            </div>
            <div className="mt-4 flex items-start gap-2">
              <input
                id={`${task}-fast`}
                name={`${task}.fast`}
                type="checkbox"
                checked={value.fast}
                onChange={(e) => update(task, { fast: e.target.checked })}
                className="mt-1 size-5"
              />
              <label htmlFor={`${task}-fast`}>
                Mode rapide (« Fast »)
                <span className="block text-sm text-ink-soft">
                  {info?.fastTier
                    ? `Offert par ce modèle : ${info.fastTier.description || "plus rapide"}.`
                    : "Pas offert par ce modèle : le réglage sera ignoré."}
                </span>
              </label>
            </div>
          </fieldset>
        );
      })}
      <Button type="submit" disabled={pending}>
        {pending ? "Enregistrement…" : "Enregistrer"}
      </Button>
    </form>
  );
}
