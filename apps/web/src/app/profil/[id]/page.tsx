import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { childIdSchema } from "@/lib/forms/child";
import { requireSession } from "@/server/auth/current";
import { getChild } from "@/server/children/repository";
import { getDb } from "@/server/db";
import { PinPad } from "./pin-pad";

export const metadata: Metadata = { title: "NIP · Mon Prof" };

/** Saisie du NIP de l'enfant avant d'ouvrir son profil. */
export default function PinPage({ params }: PageProps<"/profil/[id]">) {
  return (
    <main className="min-h-screen bg-bg px-4 py-12 text-ink">
      <div className="mx-auto max-w-md text-center">
        <Suspense fallback={<Loading />}>
          <PinScreen params={params} />
        </Suspense>
        <Link href="/" className="mt-10 inline-block text-ink-soft underline">
          Retour aux profils
        </Link>
      </div>
    </main>
  );
}

async function PinScreen({ params }: Pick<PageProps<"/profil/[id]">, "params">) {
  const { id } = await params;
  const parsed = childIdSchema.safeParse(id);
  if (!parsed.success) {
    redirect("/");
  }
  await requireSession(`/profil/${parsed.data}`);
  const child = await getChild(getDb(), parsed.data);
  if (child === null) {
    redirect("/");
  }
  return (
    <>
      <h1 className="mb-2 text-3xl font-semibold">Salut {child.firstName} !</h1>
      <p className="mb-8 text-xl">Entre ton NIP.</p>
      <PinPad childId={child.id} />
    </>
  );
}
