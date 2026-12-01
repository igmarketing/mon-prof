import type { ParentAlertReason } from "@mon-prof/db";
import { daysBetween, formatDateFr, formatDaysFromNow, HUMEUR_INFO, notionTitle, quebecDate } from "@mon-prof/tutor";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { deleteExamAction, markAlertSeenAction } from "@/app/actions/tutor";
import { Button, Card, Loading, PageShell } from "@/components/ui";
import { childIdSchema } from "@/lib/forms/child";
import { requireParent } from "@/server/auth/current";
import { getChild } from "@/server/children/repository";
import { getDb } from "@/server/db";
import { listAlerts, listMiniExams, listRecentSessions, listUpcomingExams } from "@/server/tutor/repository";
import { catalogFor, gradeOf } from "@/server/tutor/resources";

export const metadata: Metadata = { title: "Suivi · Mon Prof" };

const REASON_LABEL: Record<ParentAlertReason, string> = {
  tristesse: "Tristesse",
  peur: "Peur",
  intimidation: "Intimidation",
  quelqu_un_lui_fait_du_mal: "Quelqu'un lui fait du mal",
  sante: "Santé",
  autre: "Autre sujet sensible",
  contenu_inapproprie_repete: "Contenu inapproprié répété",
  notion_hors_programme: "Notion d'examen hors du programme validé",
};

const SUBJECT_LABEL = { francais: "Français", mathematique: "Mathématique" } as const;

const dateTime = new Intl.DateTimeFormat("fr-CA", {
  timeZone: "America/Toronto",
  dateStyle: "long",
  timeStyle: "short",
});

export default function FollowUpPage({ params }: PageProps<"/parent/enfants/[id]/suivi">) {
  return (
    <PageShell title="Suivi" wide back={{ href: "/parent", label: "Espace parent" }}>
      <Suspense fallback={<Loading />}>
        <FollowUp params={params} />
      </Suspense>
    </PageShell>
  );
}

async function FollowUp({ params }: Pick<PageProps<"/parent/enfants/[id]/suivi">, "params">) {
  const { id } = await params;
  const parsed = childIdSchema.safeParse(id);
  if (!parsed.success) {
    notFound();
  }
  await requireParent(`/parent/enfants/${parsed.data}/suivi`);
  const db = getDb();
  const child = await getChild(db, parsed.data);
  if (child === null) {
    notFound();
  }
  const today = quebecDate(new Date());
  const [alerts, exams, sessions, miniExams] = await Promise.all([
    listAlerts(db, child.id),
    listUpcomingExams(db, child.id, today),
    listRecentSessions(db, child.id),
    listMiniExams(db, child.id),
  ]);
  const catalog = new Map(catalogFor(gradeOf(child.schoolYear?.grade)).map((o) => [o.id, o]));

  return (
    <div className="space-y-6">
      <p className="text-ink-soft">
        {child.firstName} · prof : {child.tutorName}. Ses dernières séances, ce que le prof a signalé et les examens qu&apos;il prépare.
      </p>

      <Card>
        <h2 className="mb-4 text-xl font-semibold">Dernières séances</h2>
        {sessions.length === 0 ? (
          <p className="text-ink-soft">Aucune séance encore.</p>
        ) : (
          <ul className="divide-y divide-ink-soft/20">
            {sessions.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <span>{dateTime.format(s.startedAt)}</span>
                <span className="text-ink-soft">
                  {s.humeur !== null ? `Météo : ${HUMEUR_INFO[s.humeur].icone} ${HUMEUR_INFO[s.humeur].libelle}` : "Météo : —"}
                </span>
                <span>
                  ⭐ {s.etoiles} {s.etoiles > 1 ? "étoiles" : "étoile"} ({s.etapes} {s.etapes > 1 ? "étapes faites" : "étape faite"} sur 7)
                  {!s.ended && <span className="ml-2 text-sm text-ink-soft">non terminée</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h2 className="mb-1 text-xl font-semibold">Mini-examens</h2>
        <p className="mb-4 text-sm text-ink-soft">
          5 questions corrigées par le code, une chance chacune. L&apos;enfant entend ses réussites, jamais une note.
        </p>
        {miniExams.length === 0 ? (
          <p className="text-ink-soft">Aucun mini-examen encore.</p>
        ) : (
          <ul className="divide-y divide-ink-soft/20">
            {miniExams.map((m) => (
              <li key={m.id} className="py-3">
                <p className="font-medium">
                  {dateTime.format(m.createdAt)} : {m.successes} réussite{m.successes > 1 ? "s" : ""} sur {m.total}
                </p>
                <ul className="mt-1 list-disc pl-5 text-sm text-ink-soft">
                  {m.parNotion.map((n) => (
                    <li key={n.objectif}>
                      {notionTitle(n.objectif)} : {n.reussites} sur {n.questions}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h2 className="mb-4 text-xl font-semibold">Alertes</h2>
        {alerts.length === 0 ? (
          <p className="text-ink-soft">Aucune alerte.</p>
        ) : (
          <ul className="divide-y divide-ink-soft/20">
            {alerts.map((alert) => (
              <li key={alert.id} className="flex items-start justify-between gap-4 py-3">
                <div>
                  <p className={alert.seen ? "text-ink-soft" : "font-medium"}>
                    {REASON_LABEL[alert.reason]}
                    {!alert.seen && <span className="ml-2 rounded-full bg-almost/20 px-2 text-sm">Nouvelle</span>}
                  </p>
                  <p>{alert.summary}</p>
                  <p className="text-sm text-ink-soft">{dateTime.format(alert.createdAt)}</p>
                </div>
                {!alert.seen && (
                  <form action={markAlertSeenAction.bind(null, child.id, alert.id)}>
                    <Button type="submit" variant="secondary">
                      Lue
                    </Button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h2 className="mb-4 text-xl font-semibold">Examens à venir</h2>
        {exams.length === 0 ? (
          <p className="text-ink-soft">
            Aucun examen annoncé. L&apos;enfant (ou toi) peut l&apos;annoncer au prof pendant une séance.
          </p>
        ) : (
          <ul className="divide-y divide-ink-soft/20">
            {exams.map((exam) => (
              <li key={exam.id} className="flex items-start justify-between gap-4 py-3">
                <div>
                  <p className="font-medium">
                    {SUBJECT_LABEL[exam.subject]}, {formatDateFr(exam.examDate)} (
                    {formatDaysFromNow(daysBetween(today, exam.examDate))})
                  </p>
                  <p>« {exam.description} »</p>
                  {exam.objectiveIds.length > 0 && (
                    <ul className="mt-1 list-disc pl-5 text-sm text-ink-soft">
                      {exam.objectiveIds.map((oid) => {
                        const o = catalog.get(oid);
                        return (
                          <li key={oid}>
                            {o === undefined ? oid : [...o.contexte.slice(-1), o.enonce].join(" › ")}
                            {o !== undefined && ` (p. ${o.page})`}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {exam.unmatchedNotions.length > 0 && (
                    <p className="mt-1 text-sm">Sans objectif du programme : {exam.unmatchedNotions.join(" ; ")}</p>
                  )}
                </div>
                <form action={deleteExamAction.bind(null, child.id, exam.id)}>
                  <Button type="submit" variant="link">
                    Retirer
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
