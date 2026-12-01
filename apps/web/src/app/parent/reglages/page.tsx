import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card, Loading, PageShell } from "@/components/ui";
import type { ModelChoice } from "@/lib/forms/settings";
import { requireParent } from "@/server/auth/current";
import { getModelChoices } from "@/server/chatgpt/model-choices";
import { getDb } from "@/server/db";
import { describeError } from "@/server/prototype/errors";
import { DEFAULT_MODEL_DISPLAY_NAME, findDefaultModel, loadSettings } from "@/server/settings";
import { AiSettingsForm } from "./ai-settings-form";

export const metadata: Metadata = { title: "Réglages IA · Mon Prof" };

/**
 * Modèle et effort de raisonnement par tâche (docs/ia-modeles.md). La liste des modèles
 * et des niveaux d'effort vient du compte ChatGPT : rien n'est codé en dur.
 */
export default function AiSettingsPage({ searchParams }: PageProps<"/parent/reglages">) {
  return (
    <PageShell title="Réglages IA" wide back={{ href: "/parent", label: "Espace parent" }}>
      <Suspense fallback={<Loading label="Lecture de la liste des modèles…" />}>
        <AiSettings searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function AiSettings({ searchParams }: Pick<PageProps<"/parent/reglages">, "searchParams">) {
  await requireParent("/parent/reglages");
  const refresh = (await searchParams).actualiser === "1";
  const settings = await loadSettings(getDb());
  let models: ModelChoice[] = [];
  let error: string | null = null;
  try {
    models = (await getModelChoices({ refresh })).choices;
  } catch (cause) {
    error = describeError(cause).message;
  }

  if (error !== null) {
    return (
      <Card>
        <p role="alert" className="mb-4 rounded-xl bg-almost/10 p-3 text-almost-ink">
          Impossible de lire la liste des modèles du compte ChatGPT : {error}
        </p>
        <p className="text-ink-soft">
          Les réglages actuels restent en place. Vérifie la connexion ChatGPT, puis{" "}
          <Link href="/parent/reglages?actualiser=1" className="text-primary underline">
            réessaie
          </Link>
          .
        </p>
      </Card>
    );
  }

  return (
    <>
      <p className="mb-6 text-ink-soft">
        Si l&apos;enfant attend trop le prof, baisse seulement l&apos;effort de la tâche
        « Conversation ». Liste des modèles :{" "}
        <Link href="/parent/reglages?actualiser=1" className="text-primary underline">
          actualiser
        </Link>
        .
      </p>
      <AiSettingsForm
        initial={settings.tasks}
        models={models}
        defaultModel={findDefaultModel(models)}
        defaultModelDisplayName={DEFAULT_MODEL_DISPLAY_NAME}
      />
    </>
  );
}
