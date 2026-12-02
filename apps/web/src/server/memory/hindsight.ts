import { z } from "zod";

/**
 * Client HTTP minimal de Hindsight 1.3 (mémoire narrative, phase 5 ; docs/memoire.md).
 * Routes sous `/v1/default`. Chaque réponse est validée par Zod. Les souvenirs sont des données
 * d'enfants : rien n'est écrit dans les journaux, et les erreurs ne contiennent jamais le corps
 * des réponses.
 */

export interface HindsightConfig {
  /** URL interne, ex. `http://hindsight:8888`. */
  url: string;
  /** Clé de l'API (extension « tenant » de Hindsight) ; null si l'API n'en demande pas. */
  apiKey: string | null;
}

/** Réglage par variables d'environnement ; null = mémoire narrative non connectée. */
export function hindsightConfigFromEnv(env: Readonly<Record<string, string | undefined>> = process.env): HindsightConfig | null {
  const url = env.HINDSIGHT_URL?.trim();
  if (url === undefined || url === "") return null;
  const key = env.HINDSIGHT_API_KEY?.trim();
  return { url: url.replace(/\/+$/, ""), apiKey: key === undefined || key === "" ? null : key };
}

export class HindsightError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
    this.name = "HindsightError";
  }
}

/** Délais : la lecture au début d'une séance ne doit jamais faire attendre l'enfant. */
export const HINDSIGHT_TIMEOUTS = { read: 2_000, recall: 6_000, write: 15_000, remove: 60_000, retain: 300_000 } as const;

const MentalModel = z.looseObject({
  id: z.string(),
  name: z.string().nullish(),
  content: z.string().nullish(),
  last_refreshed_at: z.string().nullish(),
  last_refresh_failed_at: z.string().nullish(),
  is_stale: z.boolean().nullish(),
});
export type HindsightMentalModel = z.infer<typeof MentalModel>;

const MentalModelList = z.looseObject({ items: z.array(MentalModel) });

const RecallResult = z.looseObject({
  id: z.string(),
  text: z.string(),
  type: z.string().nullish(),
});
const RecallResponse = z.looseObject({ results: z.array(RecallResult) });

const MemoryItem = z.looseObject({
  id: z.string(),
  text: z.string(),
  fact_type: z.string().nullish(),
  document_id: z.string().nullish(),
  state: z.string().nullish(),
  tags: z.array(z.string()).nullish(),
  occurred_start: z.string().nullish(),
  mentioned_at: z.string().nullish(),
  created_at: z.string().nullish(),
});
export type HindsightMemory = z.infer<typeof MemoryItem>;
const MemoryList = z.looseObject({ items: z.array(MemoryItem), total: z.number().int() });

const RetainResponse = z.looseObject({ success: z.boolean() });

const DeleteResponse = z.looseObject({ success: z.boolean() });

const BankList = z.looseObject({ banks: z.array(z.looseObject({ bank_id: z.string() })), total: z.number().int() });

/** Banques lues par page de la liste. */
const BANK_PAGE = 100;

const Anything = z.unknown();

export interface RetainItem {
  content: string;
  /** Qui parle et de quoi il s'agit (aide l'extraction). */
  context: string;
  timestamp: Date;
  /** Un même identifiant remplace le document précédent (envoi idempotent). */
  documentId: string;
  tags: string[];
  metadata?: Record<string, string>;
}

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export class HindsightClient {
  constructor(
    private readonly config: HindsightConfig,
    private readonly fetchImpl: FetchLike = (input, init) => fetch(input, init),
  ) {}

  private async request<T>(
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    schema: z.ZodType<T>,
    options: { body?: unknown; timeoutMs: number; allow404?: false },
  ): Promise<T>;
  private async request<T>(
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    schema: z.ZodType<T>,
    options: { body?: unknown; timeoutMs: number; allow404: true },
  ): Promise<T | null>;
  private async request<T>(
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    schema: z.ZodType<T>,
    options: { body?: unknown; timeoutMs: number; allow404?: boolean },
  ): Promise<T | null> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    if (this.config.apiKey !== null) headers.Authorization = `Bearer ${this.config.apiKey}`;
    // Le chemin sans identifiants, pour des messages d'erreur sans donnée d'enfant.
    const shape = path.replace(/\/enfant-[^/?]+/g, "/<banque>").replace(/\?.*$/, "");
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.config.url}${path}`, {
        method,
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: AbortSignal.timeout(options.timeoutMs),
        cache: "no-store",
      });
    } catch (error) {
      const timeout = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
      throw new HindsightError(timeout ? `Hindsight ne répond pas (${method} ${shape}).` : `Hindsight injoignable (${method} ${shape}).`, null);
    }
    if (response.status === 404 && options.allow404 === true) {
      await response.body?.cancel();
      return null;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new HindsightError(`Hindsight a refusé ${method} ${shape} (HTTP ${response.status}).`, response.status);
    }
    const json: unknown = response.status === 204 ? {} : await response.json().catch(() => null);
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      throw new HindsightError(`Réponse inattendue de Hindsight (${method} ${shape}).`, response.status);
    }
    return parsed.data;
  }

  private bank(bankId: string): string {
    if (!/^[a-z0-9-]{1,120}$/.test(bankId)) throw new HindsightError("Identifiant de banque invalide.", null);
    return `/v1/default/banks/${bankId}`;
  }

  /** Le service répond-il ? */
  async health(): Promise<boolean> {
    try {
      await this.request("GET", "/health", Anything, { timeoutMs: HINDSIGHT_TIMEOUTS.read });
      return true;
    } catch {
      return false;
    }
  }

  /** La banque existe-t-elle déjà ? */
  async bankExists(bankId: string): Promise<boolean> {
    const stats = await this.request("GET", `${this.bank(bankId)}/stats`, Anything, {
      timeoutMs: HINDSIGHT_TIMEOUTS.read,
      allow404: true,
    });
    return stats !== null;
  }

  /** Crée la banque ou met à jour ses missions. */
  async putBank(bankId: string, missions: { retain: string; reflect: string }): Promise<void> {
    await this.request("PUT", this.bank(bankId), Anything, {
      body: { retain_mission: missions.retain, reflect_mission: missions.reflect },
      timeoutMs: HINDSIGHT_TIMEOUTS.write,
    });
  }

  /** Crée un modèle mental (rafraîchi après chaque consolidation) ; rien si l'identifiant existe déjà. */
  async ensureMentalModel(bankId: string, model: { id: string; name: string; sourceQuery: string }): Promise<"cree" | "existe"> {
    const existing = await this.request("GET", `${this.bank(bankId)}/mental-models/${model.id}?detail=metadata`, Anything, {
      timeoutMs: HINDSIGHT_TIMEOUTS.read,
      allow404: true,
    });
    if (existing !== null) return "existe";
    await this.request("POST", `${this.bank(bankId)}/mental-models`, Anything, {
      body: {
        id: model.id,
        name: model.name,
        source_query: model.sourceQuery,
        max_tokens: 600,
        trigger: { refresh_after_consolidation: true },
      },
      timeoutMs: HINDSIGHT_TIMEOUTS.write,
    });
    return "cree";
  }

  /** Modèles mentaux de la banque, avec leur texte (lecture sans appel au modèle). */
  async mentalModels(bankId: string, timeoutMs: number = HINDSIGHT_TIMEOUTS.read): Promise<HindsightMentalModel[]> {
    const list = await this.request("GET", `${this.bank(bankId)}/mental-models?detail=content`, MentalModelList, {
      timeoutMs,
      allow404: true,
    });
    return list?.items ?? [];
  }

  /** Demande la mise à jour d'un modèle mental (en arrière-plan chez Hindsight). */
  async refreshMentalModel(bankId: string, modelId: string): Promise<void> {
    await this.request("POST", `${this.bank(bankId)}/mental-models/${modelId}/refresh`, Anything, {
      body: {},
      timeoutMs: HINDSIGHT_TIMEOUTS.write,
    });
  }

  /**
   * Envoie un contenu et attend que Hindsight en ait extrait les faits (synchrone) : si son
   * modèle n'est pas joignable (connexion ChatGPT absente, forfait épuisé), l'envoi échoue et
   * l'app réessaiera plus tard, au lieu de perdre la séance.
   */
  async retain(bankId: string, item: RetainItem): Promise<void> {
    const result = await this.request("POST", `${this.bank(bankId)}/memories`, RetainResponse, {
      body: {
        items: [
          {
            content: item.content,
            context: item.context,
            timestamp: item.timestamp.toISOString(),
            document_id: item.documentId,
            tags: item.tags,
            metadata: item.metadata ?? {},
          },
        ],
        async: false,
      },
      timeoutMs: HINDSIGHT_TIMEOUTS.retain,
    });
    if (!result.success) throw new HindsightError("Hindsight n'a pas accepté le souvenir.", null);
  }

  /** Recherche (sens, mots-clés, liens, temps), sans appel au modèle. */
  async recall(bankId: string, query: string, options: { maxTokens?: number; timeoutMs?: number } = {}): Promise<{ id: string; text: string }[]> {
    const result = await this.request("POST", `${this.bank(bankId)}/memories/recall`, RecallResponse, {
      body: { query, budget: "low", max_tokens: options.maxTokens ?? 600, types: ["observation", "world", "experience"] },
      timeoutMs: options.timeoutMs ?? HINDSIGHT_TIMEOUTS.recall,
      allow404: true,
    });
    return (result?.results ?? []).map((r) => ({ id: r.id, text: r.text }));
  }

  /** Souvenirs de la banque, page par page (les plus récents d'abord, selon Hindsight). */
  async listMemories(bankId: string, page: { limit: number; offset: number }): Promise<{ items: HindsightMemory[]; total: number }> {
    const query = new URLSearchParams({ limit: String(page.limit), offset: String(page.offset) });
    const result = await this.request("GET", `${this.bank(bankId)}/memories/list?${query}`, MemoryList, {
      timeoutMs: HINDSIGHT_TIMEOUTS.read * 2,
      allow404: true,
    });
    return result ?? { items: [], total: 0 };
  }

  /** Identifiants des banques qui commencent par `prefix` (toutes les pages de la liste). */
  async listBankIds(prefix: string): Promise<string[]> {
    const ids: string[] = [];
    for (let offset = 0; ; offset += BANK_PAGE) {
      const query = new URLSearchParams({ q: prefix, limit: String(BANK_PAGE), offset: String(offset) });
      const page = await this.request("GET", `/v1/default/banks?${query}`, BankList, { timeoutMs: HINDSIGHT_TIMEOUTS.read * 2 });
      // La recherche de Hindsight est large : on ne garde que le préfixe exact.
      ids.push(...page.banks.map((b) => b.bank_id).filter((id) => id.startsWith(prefix)));
      if (page.banks.length < BANK_PAGE || offset + BANK_PAGE >= page.total) return ids;
    }
  }

  /**
   * Supprime une banque et tout ce qu'elle contient (souvenirs, documents, modèles mentaux).
   * Définitif. Une banque qui n'existe pas n'est pas une erreur.
   */
  async deleteBank(bankId: string): Promise<void> {
    const result = await this.request("DELETE", this.bank(bankId), DeleteResponse, {
      timeoutMs: HINDSIGHT_TIMEOUTS.remove,
      allow404: true,
    });
    if (result !== null && !result.success) throw new HindsightError("Hindsight n'a pas supprimé la banque.", null);
  }

  /** Retire un souvenir erroné (archivé chez Hindsight, donc réversible). */
  async invalidateMemory(bankId: string, memoryId: string, reason: string): Promise<void> {
    if (!/^[A-Za-z0-9-]{1,80}$/.test(memoryId)) throw new HindsightError("Identifiant de souvenir invalide.", null);
    await this.request("PATCH", `${this.bank(bankId)}/memories/${memoryId}`, Anything, {
      body: { state: "invalidated", reason },
      timeoutMs: HINDSIGHT_TIMEOUTS.write,
    });
  }
}
