/**
 * Vérifie la connexion au forfait ChatGPT : liste des modèles, appel en streaming,
 * délai du premier mot, et (optionnel) image en entrée.
 *
 *   pnpm chatgpt:check
 *   pnpm chatgpt:check --model <slug> --effort high
 *   pnpm chatgpt:check --image chemin/vers/photo.jpg
 *   pnpm chatgpt:check --refresh     force un renouvellement des jetons
 *   pnpm chatgpt:check --tier priority --runs 5   niveau de service « Fast », médiane sur 5 appels
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { loadCredentials } from "../src/server/chatgpt/credentials";
import { ChatGptApiError, ChatGptAuthRequiredError } from "../src/server/chatgpt/errors";
import { listModels } from "../src/server/chatgpt/models";
import {
  type ContentPart,
  REASONING_EFFORT_PATTERN,
  type ReasoningEffort,
  SERVICE_TIER_PATTERN,
  streamResponse,
} from "../src/server/chatgpt/responses";
import { getValidCredentials } from "../src/server/chatgpt/token-provider";
import { resolveModel } from "../src/server/settings";
import { loadRootEnv } from "./load-env";
import { loadScriptSettings } from "./script-settings";

const MIME_BY_EXT: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

function describeReasoningLevels(value: unknown): string {
  if (!Array.isArray(value)) {
    return "?";
  }
  return value
    .map((level: unknown) =>
      typeof level === "string"
        ? level
        : typeof level === "object" && level !== null && "effort" in level
          ? String((level as { effort: unknown }).effort)
          : "?",
    )
    .join("/");
}

async function main(): Promise<void> {
  loadRootEnv();
  const { values } = parseArgs({
    options: {
      model: { type: "string" },
      effort: { type: "string" },
      image: { type: "string" },
      refresh: { type: "boolean", default: false },
      tier: { type: "string" },
      runs: { type: "string", default: "1" },
    },
  });

  const before = await loadCredentials();
  if (before === null) {
    throw new ChatGptAuthRequiredError("not_signed_in", "Aucune connexion. Lancer « pnpm chatgpt:login ».");
  }
  const credentials = await getValidCredentials({ forceRefresh: values.refresh });
  console.log(`Compte : ${credentials.email ?? credentials.subject}`);
  console.log(`Jeton d'accès valide jusqu'à : ${credentials.expires_at ?? "inconnu"}`);
  if (values.refresh) {
    console.log(
      credentials.refresh_token !== before.refresh_token
        ? "Renouvellement : OK (nouveau jeton de renouvellement enregistré)."
        : "Renouvellement : OK (jeton de renouvellement inchangé).",
    );
  }

  const models = await listModels();
  console.log(`\nModèles offerts (${models.length}) :`);
  for (const m of models) {
    const levels = describeReasoningLevels(m.raw.supported_reasoning_levels);
    const modalities = Array.isArray(m.raw.input_modalities)
      ? m.raw.input_modalities.join("+")
      : "?";
    const fallback = typeof m.raw.default_reasoning_level === "string" ? m.raw.default_reasoning_level : "?";
    console.log(
      `  - ${m.displayName.padEnd(16)} ${m.slug.padEnd(16)} entrées ${modalities.padEnd(11)} ` +
        `effort ${levels} (défaut ${fallback})`,
    );
    if (typeof m.raw.description === "string") {
      console.log(`      ${m.raw.description}`);
    }
  }

  const settings = await loadScriptSettings();
  const model = values.model ?? resolveModel(settings, "conversation", models);
  if (model === null) {
    throw new Error("Aucun modèle choisi. Utilise --model <slug> (voir la liste ci-dessus).");
  }
  const effort: ReasoningEffort = values.effort ?? settings.tasks.conversation.effort;
  if (!REASONING_EFFORT_PATTERN.test(effort)) {
    throw new Error(`Effort invalide : ${effort}`);
  }

  let content: string | ContentPart[] =
    "Présente-toi en une seule phrase courte, comme un prof sympathique du Québec.";
  if (values.image !== undefined) {
    // pnpm lance le script dans apps/web : chemin relatif au dossier où la commande a été tapée.
    const file = path.resolve(process.env.INIT_CWD ?? process.cwd(), values.image);
    const mime = MIME_BY_EXT[path.extname(file).toLowerCase()];
    if (mime === undefined) {
      throw new Error("Image : formats acceptés .jpg, .png, .webp");
    }
    const base64 = (await fs.readFile(file)).toString("base64");
    content = [
      { type: "input_text", text: "Décris cette image en deux phrases courtes." },
      { type: "input_image", image_url: `data:${mime};base64,${base64}` },
    ];
  }

  const tier = values.tier;
  if (tier !== undefined && !SERVICE_TIER_PATTERN.test(tier)) {
    throw new Error(`Niveau de service invalide : ${tier}`);
  }
  const runs = Math.max(1, Math.min(20, Number(values.runs) || 1));
  console.log(
    `\nAppel : modèle ${model}, effort ${effort}` +
      (tier !== undefined ? `, niveau ${tier}` : "") +
      (values.image !== undefined ? ", avec image" : "") +
      (runs > 1 ? `, ${runs} essais` : "") +
      "\n",
  );
  const firsts: number[] = [];
  const totals: number[] = [];
  for (let run = 0; run < runs; run++) {
    const start = performance.now();
    let firstTokenMs: number | null = null;
    for await (const event of streamResponse({
      model,
      instructions: "Tu es un prof du primaire au Québec. Tu parles en français québécois, simplement.",
      input: [{ role: "user", content }],
      reasoning: { effort },
      ...(tier !== undefined ? { service_tier: tier } : {}),
    })) {
      if (event.type === "text_delta") {
        if (firstTokenMs === null) {
          firstTokenMs = performance.now() - start;
        }
        if (run === 0) {
          process.stdout.write(event.delta);
        }
      }
    }
    const totalMs = performance.now() - start;
    if (run === 0) {
      console.log("\n");
    }
    if (firstTokenMs !== null) {
      firsts.push(firstTokenMs);
    }
    totals.push(totalMs);
    console.log(
      `Essai ${run + 1} : premier mot ${firstTokenMs === null ? "—" : `${(firstTokenMs / 1000).toFixed(2)} s`}, ` +
        `réponse complète ${(totalMs / 1000).toFixed(2)} s`,
    );
  }
  if (runs > 1) {
    console.log(
      `\nMédiane : premier mot ${(median(firsts) / 1000).toFixed(2)} s, ` +
        `réponse complète ${(median(totals) / 1000).toFixed(2)} s`,
    );
  }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  if (sorted.length === 0) {
    return Number.NaN;
  }
  return sorted.length % 2 === 1
    ? (sorted[mid] ?? 0)
    : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

main().catch((error: unknown) => {
  if (error instanceof ChatGptApiError) {
    console.error(`\nErreur de l'API (${error.status ?? "flux"}) : ${error.code} — ${error.message}`);
  } else {
    console.error(`\nÉchec : ${error instanceof Error ? error.message : String(error)}`);
  }
  process.exitCode = 1;
});
