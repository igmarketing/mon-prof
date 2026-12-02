import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { lockParentAction, logoutAction } from "@/app/actions/auth";
import { Button, ButtonLink, Card, Loading, PageShell } from "@/components/ui";
import { requireParent } from "@/server/auth/current";
import { listChildren } from "@/server/children/repository";
import { getDb } from "@/server/db";
import { unseenAlertCounts } from "@/server/tutor/repository";

export const metadata: Metadata = { title: "Espace parent · Mon Prof" };

const NOTICES: Record<string, string> = {
  cree: "Profil créé.",
  modifie: "Profil enregistré.",
  supprime: "Profil supprimé, avec son historique et la mémoire du prof.",
  change: "Mot de passe changé. Les autres appareils ont été déconnectés.",
};

export default function ParentHomePage({ searchParams }: PageProps<"/parent">) {
  return (
    <PageShell title="Espace parent" wide back={{ href: "/", label: "Choix du profil" }}>
      <Suspense fallback={<Loading />}>
        <ParentHome searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function ParentHome({ searchParams }: Pick<PageProps<"/parent">, "searchParams">) {
  const { user } = await requireParent("/parent");
  const params = await searchParams;
  const noticeKey = [params.profil, params.motdepasse].find((v) => typeof v === "string");
  const notice = typeof noticeKey === "string" ? NOTICES[noticeKey] : undefined;
  const db = getDb();
  const [cards, alertCounts] = await Promise.all([listChildren(db), unseenAlertCounts(db)]);

  return (
    <div className="space-y-6">
      {notice !== undefined && (
        <p role="status" className="rounded-xl bg-success/10 p-3 text-success-ink">
          {notice}
        </p>
      )}

      <Card>
        <h2 className="mb-4 text-xl font-semibold">Profils des enfants</h2>
        {cards.length === 0 ? (
          <p className="mb-4 text-ink-soft">Aucun profil. Commence par en créer un.</p>
        ) : (
          <ul className="mb-4 divide-y divide-ink-soft/20">
            {cards.map((card) => (
              <li key={card.id} className="flex items-center justify-between py-3">
                <span>
                  <span className="font-medium">{card.firstName}</span>{" "}
                  <span className="text-ink-soft">
                    · prof : {card.tutorName}
                    {card.hasPin ? " · NIP" : ""}
                  </span>
                </span>
                <span className="flex items-center gap-4">
                  <Link href={`/parent/enfants/${card.id}/suivi`} className="text-primary underline">
                    Suivi
                    {(alertCounts.get(card.id) ?? 0) > 0 && (
                      <span className="ml-2 rounded-full bg-almost/20 px-2 text-sm text-ink no-underline">
                        {alertCounts.get(card.id)} alerte{(alertCounts.get(card.id) ?? 0) > 1 ? "s" : ""}
                      </span>
                    )}
                  </Link>
                  <Link href={`/parent/enfants/${card.id}/memoire`} className="text-primary underline">
                    Mémoire
                  </Link>
                  <Link href={`/parent/enfants/${card.id}`} className="text-primary underline">
                    Modifier
                  </Link>
                  <Link href={`/parent/enfants/${card.id}#supprimer`} className="text-almost-ink underline">
                    Supprimer
                  </Link>
                </span>
              </li>
            ))}
          </ul>
        )}
        <ButtonLink href="/parent/enfants/nouveau">Ajouter un profil</ButtonLink>
      </Card>

      <Card>
        <h2 className="mb-4 text-xl font-semibold">Réglages</h2>
        <ul className="space-y-2">
          <li>
            <Link href="/parent/reglages" className="text-primary underline">
              Réglages IA
            </Link>{" "}
            <span className="text-ink-soft">: modèle et effort de raisonnement par tâche</span>
          </li>
          <li>
            <Link href="/parent/chatgpt" className="text-primary underline">
              Connexion ChatGPT
            </Link>{" "}
            <span className="text-ink-soft">: identifiant de cet hôte et fichier d&apos;identifiants</span>
          </li>
          <li>
            <Link href="/parent/mot-de-passe" className="text-primary underline">
              Changer mon mot de passe
            </Link>
          </li>
          <li>
            <Link href="/proto" className="text-primary underline">
              Prototype : parler avec le prof
            </Link>{" "}
            <span className="text-ink-soft">: avec un profil d&apos;enfant, ou test de la voix, de l&apos;avatar et du micro</span>
          </li>
        </ul>
      </Card>

      <div className="flex flex-wrap items-center gap-4">
        <form action={lockParentAction}>
          <Button type="submit" variant="secondary">
            Quitter l&apos;espace parent
          </Button>
        </form>
        <form action={logoutAction}>
          <Button type="submit" variant="link">
            Se déconnecter ({user.username})
          </Button>
        </form>
      </div>
    </div>
  );
}
