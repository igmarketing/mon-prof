import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { invalidateMemoryAction, refreshMentalModelsAction } from "@/app/actions/memory";
import { Button, Card, Loading, PageShell } from "@/components/ui";
import { childIdSchema } from "@/lib/forms/child";
import { requireParent } from "@/server/auth/current";
import { getChild } from "@/server/children/repository";
import { getDb } from "@/server/db";
import { childMemoryFor } from "@/server/memory/connect";
import { banksOf, type ChildBank, type ChildMemory } from "@/server/memory/service";
import { NoteForm } from "./note-form";

export const metadata: Metadata = { title: "Mémoire du prof · Mon Prof" };

/** Souvenirs montrés par banque (les plus récents de Hindsight). */
const MEMORIES_SHOWN = 60;

const FACT_TYPE_LABEL: Record<string, string> = {
  observation: "Observation",
  world: "Fait",
  experience: "Vécu",
};

const dateTime = new Intl.DateTimeFormat("fr-CA", { timeZone: "America/Toronto", dateStyle: "long", timeStyle: "short" });

function formatDate(iso: string | null | undefined): string | null {
  if (iso === null || iso === undefined) return null;
  const time = Date.parse(iso);
  return Number.isNaN(time) ? null : dateTime.format(new Date(time));
}

export default function MemoryPage({ params }: PageProps<"/parent/enfants/[id]/memoire">) {
  return (
    <PageShell title="Mémoire du prof" wide back={{ href: "/parent", label: "Espace parent" }}>
      <Suspense fallback={<Loading />}>
        <Memory params={params} />
      </Suspense>
    </PageShell>
  );
}

async function Memory({ params }: Pick<PageProps<"/parent/enfants/[id]/memoire">, "params">) {
  const { id } = await params;
  const parsed = childIdSchema.safeParse(id);
  if (!parsed.success) notFound();
  await requireParent(`/parent/enfants/${parsed.data}/memoire`);
  const db = getDb();
  const child = await getChild(db, parsed.data);
  if (child === null) notFound();
  const memory = childMemoryFor(db);

  const intro = (
    <p className="text-ink-soft">
      Ce que {child.tutorName} retient de {child.firstName}, tiré des séances par la mémoire (Hindsight). La maîtrise des
      notions, elle, est calculée par le code à partir des réponses vérifiées : voir Suivi.
    </p>
  );

  if (memory === null) {
    return (
      <div className="space-y-6">
        {intro}
        <Card>
          <h2 className="mb-2 text-xl font-semibold">Mémoire non connectée</h2>
          <p>
            Le prof travaille sans souvenirs. Pour la brancher : <code>HINDSIGHT_URL</code> et <code>HINDSIGHT_API_KEY</code>{" "}
            (voir docs/deploiement.md, étape 5).
          </p>
        </Card>
      </div>
    );
  }
  if (!(await memory.health())) {
    return (
      <div className="space-y-6">
        {intro}
        <Card>
          <h2 className="mb-2 text-xl font-semibold">La mémoire ne répond pas</h2>
          <p>Hindsight est peut-être en train de démarrer. Les séances continuent sans souvenirs ; réessaie dans une minute.</p>
        </Card>
      </div>
    );
  }

  const banks = banksOf(child);
  return (
    <div className="space-y-6">
      {intro}
      <Card>
        <NoteForm childId={child.id} firstName={child.firstName} />
      </Card>
      {banks.map((bank) => (
        <BankSection key={bank.id} childId={child.id} bank={bank} memory={memory} />
      ))}
      <Card>
        <h2 className="mb-2 text-xl font-semibold">Mettre à jour les résumés</h2>
        <p className="mb-4 text-ink-soft">
          Les résumés se refont tout seuls après chaque séance. Ce bouton les refait tout de suite (une minute ou deux), par
          exemple après avoir retiré un souvenir.
        </p>
        <form action={refreshMentalModelsAction.bind(null, child.id)}>
          <Button type="submit" variant="secondary">
            Refaire les résumés
          </Button>
        </form>
      </Card>
    </div>
  );
}

async function BankSection({ childId, bank, memory }: { childId: string; bank: ChildBank; memory: ChildMemory }) {
  const [models, memories] = await Promise.all([
    memory.mentalModelsOf(bank).catch(() => null),
    memory.memoriesOf(bank, { limit: MEMORIES_SHOWN, offset: 0 }).catch(() => null),
  ]);
  const shown = (memories?.items ?? []).filter((m) => m.state !== "invalidated");
  return (
    <Card>
      <h2 className="mb-1 text-xl font-semibold">{bank.label}</h2>
      <p className="mb-4 text-sm text-ink-soft">
        {bank.kind === "profil"
          ? "Qui est l'enfant, ce qui l'aide, ses rituels avec le prof : gardé d'une année à l'autre."
          : "Notions travaillées, erreurs qui reviennent, stratégies : seulement pour cette année scolaire."}
      </p>

      <h3 className="mb-2 font-semibold">Résumés (modèles mentaux)</h3>
      {models === null ? (
        <p className="mb-4 text-ink-soft">Résumés illisibles pour l&apos;instant.</p>
      ) : (
        <dl className="mb-6 space-y-3">
          {models.map((m) => (
            <div key={m.id}>
              <dt className="font-medium">{m.titre}</dt>
              <dd className="whitespace-pre-line text-ink-soft">
                {m.texte ?? "Pas encore assez de souvenirs."}
                {m.texte !== null && formatDate(m.misAJour) !== null && (
                  <span className="block text-sm">Mis à jour le {formatDate(m.misAJour)}</span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}

      <h3 className="mb-2 font-semibold">
        Souvenirs{memories !== null && memories.total > 0 ? ` (${memories.total})` : ""}
      </h3>
      {memories === null ? (
        <p className="text-ink-soft">Souvenirs illisibles pour l&apos;instant.</p>
      ) : shown.length === 0 ? (
        <p className="text-ink-soft">Aucun souvenir encore. Ils arrivent à la fin de chaque séance.</p>
      ) : (
        <ul className="divide-y divide-ink-soft/20">
          {shown.map((m) => (
            <li key={m.id} className="flex items-start justify-between gap-4 py-2">
              <div>
                <p>{m.text}</p>
                <p className="text-sm text-ink-soft">
                  {FACT_TYPE_LABEL[m.fact_type ?? ""] ?? "Souvenir"}
                  {formatDate(m.mentioned_at ?? m.occurred_start ?? m.created_at) !== null &&
                    ` · ${formatDate(m.mentioned_at ?? m.occurred_start ?? m.created_at)}`}
                </p>
              </div>
              <form action={invalidateMemoryAction.bind(null, childId, bank.kind, m.id)}>
                <Button type="submit" variant="link" aria-label={`Retirer le souvenir : ${m.text.slice(0, 60)}`}>
                  Retirer
                </Button>
              </form>
            </li>
          ))}
        </ul>
      )}
      {memories !== null && memories.total > MEMORIES_SHOWN && (
        <p className="mt-2 text-sm text-ink-soft">Les {MEMORIES_SHOWN} plus récents sont montrés.</p>
      )}
    </Card>
  );
}
