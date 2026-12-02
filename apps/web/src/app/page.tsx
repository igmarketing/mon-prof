import Link from "next/link";
import { Suspense } from "react";
import { openProfileAction } from "@/app/actions/profiles";
import { PuppetPortrait } from "@/components/puppet-prof";
import { Loading } from "@/components/ui";
import { requireSession } from "@/server/auth/current";
import { listChildren } from "@/server/children/repository";
import { getDb } from "@/server/db";

/**
 * Choix du profil (mode enfant) : grandes cartes avec le prénom et le prof choisi.
 * Le parent s'est connecté une fois sur le laptop ; chaque enfant ouvre son profil.
 */
export default function ProfilePickerPage() {
  return (
    <main className="min-h-screen bg-bg px-4 py-12 text-ink">
      <div className="mx-auto max-w-3xl">
        <h1 className="mb-10 text-center text-3xl font-semibold">Qui travaille aujourd&apos;hui ?</h1>
        <Suspense fallback={<Loading />}>
          <ProfileCards />
        </Suspense>
      </div>
    </main>
  );
}

async function ProfileCards() {
  const { session } = await requireSession("/");
  const cards = await listChildren(getDb());
  return (
    <>
      {cards.length === 0 ? (
        <div className="rounded-3xl bg-surface p-8 text-center shadow-sm">
          <p className="mb-4 text-lg">Aucun profil pour l&apos;instant.</p>
          <Link href="/parent/enfants/nouveau" className="font-semibold text-primary underline">
            Créer le premier profil (espace parent)
          </Link>
        </div>
      ) : (
        <ul className="grid gap-6 sm:grid-cols-2">
          {cards.map((card) => (
            <li key={card.id}>
              <form action={openProfileAction.bind(null, card.id)}>
                <button
                  type="submit"
                  className={`flex w-full flex-col items-center gap-3 rounded-3xl bg-surface p-8 shadow-sm transition hover:shadow-md ${
                    session.activeChildId === card.id ? "ring-4 ring-primary" : ""
                  }`}
                >
                  <PuppetPortrait character={card.tutorCharacter} className="h-32 w-32 rounded-full" />
                  <span className="text-3xl font-semibold">{card.firstName}</span>
                  <span className="text-ink-soft">avec {card.tutorName}</span>
                  {card.hasPin && <span className="text-sm text-ink-soft">🔒 NIP</span>}
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-12 text-center">
        <Link href="/parent" className="text-sm text-ink-soft underline">
          Espace parent
        </Link>
      </p>
    </>
  );
}
