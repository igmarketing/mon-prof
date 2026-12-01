/**
 * Appelé une fois au démarrage du serveur Next.js (pas pendant `next build`).
 * Voir src/server/startup.ts.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") {
    return;
  }
  const { runStartup } = await import("./server/startup");
  await runStartup();
}
