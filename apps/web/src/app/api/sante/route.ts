import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { getDb } from "@/server/db";

/** Santé du service (vérification Docker / Coolify) : l'app répond et la base aussi. */
export async function GET(): Promise<Response> {
  await connection();
  try {
    await getDb().execute(sql`select 1`);
    return Response.json({ status: "ok" });
  } catch {
    return Response.json({ status: "base_indisponible" }, { status: 503 });
  }
}
