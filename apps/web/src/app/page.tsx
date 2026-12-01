import Link from "next/link";

export default function Home() {
  return (
    <main className="grid min-h-screen place-items-center bg-bg p-8 text-ink">
      <div className="max-w-md rounded-3xl bg-surface p-8 text-center shadow-sm">
        <h1 className="mb-3 text-2xl font-semibold">Mon Prof</h1>
        <p className="mb-6 text-ink-soft">
          Phase 1 : prototype de validation (connexion ChatGPT, voix, avatar, micro).
        </p>
        <Link href="/proto" className="inline-block rounded-full bg-primary px-6 py-3 font-semibold text-white">
          Ouvrir le prototype
        </Link>
      </div>
    </main>
  );
}
