import { attempts, children, type Database, exercises, mastery, schoolYears, sessionEvents, tutoringSessions } from "@mon-prof/db";
import {
  BANK_MISSIONS,
  childBankPrefix,
  gradeLabel,
  MASTERY_LEVEL_INFO,
  masteryLevel,
  type MemoryBankKind,
  type MemoryNote,
  MENTAL_MODELS,
  notionTitle,
  parentNoteDigest,
  parseSessionState,
  profileBankId,
  sessionDigest,
  type SessionLogItem,
  type SessionMemory,
  yearBankId,
  yearSeedDigest,
} from "@mon-prof/tutor";
import { and, asc, desc, eq, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { type HindsightClient, HindsightError, type HindsightMemory, type HindsightMentalModel } from "./hindsight";

/**
 * Mémoire narrative d'un enfant (phase 5 ; docs/memoire.md) : banques Hindsight, lecture au
 * début d'une séance, souvenirs sur la notion en cours, envoi des séances terminées et contrôle
 * par le parent. Les souvenirs sont des données d'enfants : rien dans les journaux.
 */

export interface MemoryChild {
  id: string;
  firstName: string;
  sex: "female" | "male";
  tutorName: string;
  schoolYear: { id: string; grade: number; label: string } | null;
}

export interface ChildBank {
  kind: MemoryBankKind;
  id: string;
  /** Pour l'écran du parent : « Profil » ou « Année 2026-2027 ». */
  label: string;
}

/** Banques de l'enfant : profil (toute la scolarité), puis l'année active s'il y en a une. */
export function banksOf(child: Pick<MemoryChild, "id" | "schoolYear">): ChildBank[] {
  const banks: ChildBank[] = [{ kind: "profil", id: profileBankId(child.id), label: "Profil (toute la scolarité)" }];
  if (child.schoolYear !== null) {
    banks.push({ kind: "annee", id: yearBankId(child.id, child.schoolYear.label), label: `Année ${child.schoolYear.label}` });
  }
  return banks;
}

/** Envois ratés après lesquels on arrête de réessayer une séance. */
export const MAX_MEMORY_ATTEMPTS = 5;
/** Une séance sans activité depuis ce délai est considérée comme finie. */
export const IDLE_SESSION_MS = 20 * 60_000;

/** Un modèle mental encore vide (« aucune information ») n'apprend rien au prof. */
const EMPTY_MODEL = /aucune (?:information|donnée|mention)|pas (?:assez )?d'information|no (?:relevant )?information|not enough information|i don't have/i;

/** Modèle mental utilisable : un texte réel. */
export function usableModelText(model: HindsightMentalModel): string | null {
  const text = model.content?.trim() ?? "";
  if (text === "" || (text.length < 220 && EMPTY_MODEL.test(text))) return null;
  return text;
}

// Banques déjà préparées par ce processus, et préparations en cours (évite les doublons).
const ensured = new Set<string>();
const inflight = new Map<string, Promise<void>>();
// Séances en cours d'envoi.
const retaining = new Map<string, Promise<boolean>>();

/** Pour les tests. */
export function forgetEnsuredBanks(): void {
  ensured.clear();
  inflight.clear();
  retaining.clear();
}

export class ChildMemory {
  constructor(
    private readonly db: Database,
    private readonly client: HindsightClient,
  ) {}

  /** Hindsight répond-il ? */
  health(): Promise<boolean> {
    return this.client.health();
  }

  /** Crée les banques de l'enfant (missions, modèles mentaux), une fois par processus. */
  async ensureBanks(child: MemoryChild, now: Date = new Date()): Promise<void> {
    await Promise.all(
      banksOf(child).map((bank) => {
        if (ensured.has(bank.id)) return Promise.resolve();
        let pending = inflight.get(bank.id);
        if (pending === undefined) {
          pending = this.prepareBank(child, bank, now)
            .then(() => {
              ensured.add(bank.id);
            })
            .finally(() => inflight.delete(bank.id));
          inflight.set(bank.id, pending);
        }
        return pending;
      }),
    );
  }

  private async prepareBank(child: MemoryChild, bank: ChildBank, now: Date): Promise<void> {
    const existed = await this.client.bankExists(bank.id);
    await this.client.putBank(bank.id, BANK_MISSIONS[bank.kind]);
    for (const model of MENTAL_MODELS[bank.kind]) {
      try {
        await this.client.ensureMentalModel(bank.id, { id: model.id, name: model.titre, sourceQuery: model.question });
      } catch (error) {
        // Créé entre-temps par une autre requête : c'est correct.
        if (!(error instanceof HindsightError && (error.status === 409 || error.status === 400))) throw error;
      }
    }
    if (!existed && bank.kind === "annee") await this.seedYear(child, bank.id, now);
  }

  /**
   * Nouvelle année : la banque commence avec les notions de l'année d'avant qui n'étaient pas
   * maîtrisées (maîtrise calculée par le code, jamais par l'IA).
   */
  private async seedYear(child: MemoryChild, bankId: string, now: Date): Promise<void> {
    if (child.schoolYear === null) return;
    const [previous] = await this.db
      .select()
      .from(schoolYears)
      .where(and(eq(schoolYears.childId, child.id), ne(schoolYears.id, child.schoolYear.id), lt(schoolYears.label, child.schoolYear.label)))
      .orderBy(desc(schoolYears.label))
      .limit(1);
    if (previous === undefined) return;
    const rows = await this.db
      .select()
      .from(mastery)
      .where(and(eq(mastery.childId, child.id), eq(mastery.schoolYearId, previous.id)));
    const notMastered = rows
      .map((r) => ({ objectif: r.objectiveId, level: masteryLevel({ reps: r.reps, stability: r.stability, due: r.due }, now) }))
      .filter((r) => r.level !== "maitrisee" && r.level !== "non_vue")
      .map((r) => ({ titre: notionTitle(r.objectif), niveau: MASTERY_LEVEL_INFO[r.level].libelle }));
    const content = yearSeedDigest({ label: previous.label, niveau: gradeLabel(previous.grade) }, notMastered);
    if (content === null) return;
    await this.client.retain(bankId, {
      content,
      context: "Résumé de fin d'année calculé par le code de l'app (réponses vérifiées)",
      timestamp: now,
      documentId: `annee-precedente-${previous.label}`,
      tags: ["annee-precedente"],
    });
  }

  /** Début de séance : les modèles mentaux des deux banques (lecture instantanée). */
  async startSession(child: MemoryChild, timeoutMs?: number): Promise<SessionMemory> {
    const banks = banksOf(child);
    const lists = await Promise.all(banks.map((b) => this.client.mentalModels(b.id, timeoutMs)));
    const notes: MemoryNote[] = [];
    banks.forEach((bank, i) => {
      const models = lists[i] ?? [];
      for (const def of MENTAL_MODELS[bank.kind]) {
        const model = models.find((m) => m.id === def.id);
        const text = model === undefined ? null : usableModelText(model);
        if (text !== null) notes.push({ banque: bank.kind, titre: def.titre, texte: text });
      }
    });
    return { notes, notions: [] };
  }

  /** Souvenirs de l'année sur une notion (erreurs, explications, stratégies). */
  async recallNotion(child: MemoryChild, titre: string): Promise<string[]> {
    if (child.schoolYear === null) return [];
    const bank = yearBankId(child.id, child.schoolYear.label);
    const found = await this.client.recall(bank, `Notion « ${titre} » : erreurs, explications, visuels et stratégies qui ont marché ou pas.`, {
      maxTokens: 400,
    });
    return found.map((f) => f.text);
  }

  /** Recherche demandée par le prof (`rappeler_memoire`) : les deux banques. */
  async recall(child: MemoryChild, question: string): Promise<string[]> {
    const results = await Promise.all(banksOf(child).map((b) => this.client.recall(b.id, question, { maxTokens: 500 })));
    const texts = results.flat().map((r) => r.text.trim());
    return [...new Set(texts)].filter((t) => t !== "").slice(0, 5);
  }

  // -------------------------------------------------------------------------
  // Fin de séance
  // -------------------------------------------------------------------------

  /** Envoie une séance aux deux banques. Rend vrai si elle est envoyée (ou s'il n'y avait rien). */
  async retainSession(sessionId: string, now: Date = new Date()): Promise<boolean> {
    // Déjà en route (fin de séance et passage régulier en même temps) : un seul envoi.
    const running = retaining.get(sessionId);
    if (running !== undefined) return running;
    const work = this.sendSession(sessionId, now).finally(() => retaining.delete(sessionId));
    retaining.set(sessionId, work);
    return work;
  }

  private async sendSession(sessionId: string, now: Date): Promise<boolean> {
    const [row] = await this.db
      .select({ session: tutoringSessions, child: children })
      .from(tutoringSessions)
      .innerJoin(children, eq(children.id, tutoringSessions.childId))
      .where(eq(tutoringSessions.id, sessionId))
      .limit(1);
    if (row === undefined || row.session.memoryRetainedAt !== null) return true;
    const state = parseSessionState(row.session.state);
    if (state.childTurns === 0) {
      await this.markRetained(sessionId, now);
      return true;
    }
    const [year] = await this.db
      .select()
      .from(schoolYears)
      .where(and(eq(schoolYears.childId, row.child.id), eq(schoolYears.active, true)))
      .limit(1);
    const child: MemoryChild = {
      id: row.child.id,
      firstName: row.child.firstName,
      sex: row.child.sex,
      tutorName: row.child.tutorName,
      schoolYear: year === undefined ? null : { id: year.id, grade: year.grade, label: year.label },
    };
    try {
      await this.ensureBanks(child, now);
      const content = sessionDigest({
        prenom: child.firstName,
        fille: child.sex === "female",
        niveau: child.schoolYear === null ? "niveau inconnu" : gradeLabel(child.schoolYear.grade),
        tutorName: child.tutorName,
        startedAt: row.session.startedAt,
        lastActivityAt: row.session.lastActivityAt,
        humeur: state.humeur,
        plan: state.plan,
        parNotion: await this.resultsByNotion(sessionId),
        log: await this.sessionLog(sessionId),
      });
      for (const bank of banksOf(child)) {
        await this.client.retain(bank.id, {
          content,
          context: `Séance de tutorat entre le prof virtuel (« Prof ») et ${child.firstName}, un élève du primaire (« Élève »)`,
          timestamp: row.session.startedAt,
          documentId: `seance-${sessionId}`,
          tags: ["seance"],
          metadata: { seance: sessionId },
        });
      }
      await this.markRetained(sessionId, now);
      await this.healMentalModels(child);
      return true;
    } catch (error) {
      // Seul un refus du contenu compte comme essai raté. Hindsight injoignable, sans connexion
      // ChatGPT (HTTP 500) ou mauvaise clé : la séance attend, sans limite, qu'il soit prêt.
      if (error instanceof HindsightError && error.status !== null && error.status >= 400 && error.status < 500 && error.status !== 401) {
        await this.db
          .update(tutoringSessions)
          .set({ memoryAttempts: sql`${tutoringSessions.memoryAttempts} + 1` })
          .where(eq(tutoringSessions.id, sessionId));
      }
      return false;
    }
  }

  /**
   * Un modèle mental dont la mise à jour a raté (modèle injoignable) n'est plus mis à jour tout
   * seul chez Hindsight : après un envoi réussi, on le relance.
   */
  private async healMentalModels(child: MemoryChild): Promise<void> {
    for (const bank of banksOf(child)) {
      const models = await this.client.mentalModels(bank.id).catch(() => []);
      for (const m of models) {
        const failed = m.last_refresh_failed_at ? Date.parse(m.last_refresh_failed_at) : Number.NaN;
        const refreshed = m.last_refreshed_at ? Date.parse(m.last_refreshed_at) : 0;
        if (!Number.isNaN(failed) && failed >= refreshed) await this.client.refreshMentalModel(bank.id, m.id).catch(() => undefined);
      }
    }
  }

  private async markRetained(sessionId: string, now: Date): Promise<void> {
    await this.db.update(tutoringSessions).set({ memoryRetainedAt: now }).where(eq(tutoringSessions.id, sessionId));
  }

  private async resultsByNotion(sessionId: string): Promise<{ titre: string; reponses: number; justes: number }[]> {
    const rows = await this.db
      .select({ objectif: exercises.objectiveId, correct: attempts.correct })
      .from(attempts)
      .innerJoin(exercises, eq(attempts.exerciseId, exercises.id))
      .where(eq(exercises.sessionId, sessionId))
      .orderBy(asc(attempts.createdAt));
    const out = new Map<string, { titre: string; reponses: number; justes: number }>();
    for (const r of rows) {
      const entry = out.get(r.objectif) ?? { titre: notionTitle(r.objectif), reponses: 0, justes: 0 };
      entry.reponses += 1;
      if (r.correct) entry.justes += 1;
      out.set(r.objectif, entry);
    }
    return [...out.values()];
  }

  private async sessionLog(sessionId: string): Promise<SessionLogItem[]> {
    const rows = await this.db
      .select({ kind: sessionEvents.kind, text: sessionEvents.text, data: sessionEvents.data })
      .from(sessionEvents)
      .where(eq(sessionEvents.sessionId, sessionId))
      .orderBy(asc(sessionEvents.seq));
    const log: SessionLogItem[] = [];
    for (const r of rows) {
      if ((r.kind === "enfant" || r.kind === "prof" || r.kind === "observation") && r.text !== null && r.text.trim() !== "") {
        log.push({ kind: r.kind, text: r.text });
        continue;
      }
      if (r.kind !== "outil") continue;
      const item = toolLogItem(r.data);
      if (item !== null) log.push(item);
    }
    return log;
  }

  /** Séances laissées en plan (ou dont l'envoi a raté) : envoyées maintenant. */
  async sweep(now: Date = new Date(), childId?: string, limit = 10): Promise<number> {
    const idleBefore = new Date(now.getTime() - IDLE_SESSION_MS);
    const pending = await this.db
      .select({ id: tutoringSessions.id })
      .from(tutoringSessions)
      .where(
        and(
          isNull(tutoringSessions.memoryRetainedAt),
          lt(tutoringSessions.memoryAttempts, MAX_MEMORY_ATTEMPTS),
          or(isNotNull(tutoringSessions.endedAt), lt(tutoringSessions.lastActivityAt, idleBefore)),
          ...(childId !== undefined ? [eq(tutoringSessions.childId, childId)] : []),
        ),
      )
      .orderBy(asc(tutoringSessions.startedAt))
      .limit(limit);
    let sent = 0;
    for (const s of pending) {
      if (await this.retainSession(s.id, now)) sent += 1;
      else break; // Hindsight injoignable : on réessaiera plus tard.
    }
    return sent;
  }

  // -------------------------------------------------------------------------
  // Espace parent
  // -------------------------------------------------------------------------

  /** Note du parent, envoyée à la banque profil. */
  async addParentNote(child: MemoryChild, note: string, now: Date = new Date()): Promise<void> {
    await this.ensureBanks(child, now);
    await this.client.retain(profileBankId(child.id), {
      content: parentNoteDigest(note, now),
      context: `Note écrite par le parent de ${child.firstName} pour son prof virtuel`,
      timestamp: now,
      documentId: `note-parent-${now.getTime()}`,
      tags: ["note-parent"],
    });
    await this.healMentalModels(child);
  }

  async mentalModelsOf(bank: ChildBank): Promise<{ id: string; titre: string; texte: string | null; misAJour: string | null }[]> {
    const models = await this.client.mentalModels(bank.id);
    return MENTAL_MODELS[bank.kind].map((def) => {
      const model = models.find((m) => m.id === def.id);
      return {
        id: def.id,
        titre: def.titre,
        texte: model === undefined ? null : usableModelText(model),
        misAJour: model?.last_refreshed_at ?? null,
      };
    });
  }

  async refreshMentalModels(child: MemoryChild): Promise<void> {
    await this.ensureBanks(child);
    for (const bank of banksOf(child)) {
      for (const def of MENTAL_MODELS[bank.kind]) await this.client.refreshMentalModel(bank.id, def.id);
    }
  }

  async memoriesOf(bank: ChildBank, page: { limit: number; offset: number }): Promise<{ items: HindsightMemory[]; total: number }> {
    return this.client.listMemories(bank.id, page);
  }

  async invalidate(bank: ChildBank, memoryId: string): Promise<void> {
    await this.client.invalidateMemory(bank.id, memoryId, "Retiré par le parent : souvenir erroné.");
  }

  /**
   * Profil supprimé par le parent : efface toutes les banques de l'enfant (profil et chaque
   * année, même celles que la base ne connaît plus). Définitif. Attend d'abord les envois de
   * séance en cours, qui recréeraient une banque. Rend le nombre de banques effacées.
   */
  async forgetChild(childId: string, scope: { sessionIds: readonly string[]; yearLabels: readonly string[] }): Promise<number> {
    await Promise.all(scope.sessionIds.map((id) => retaining.get(id)?.catch(() => false)));
    const ids = new Set([profileBankId(childId), ...scope.yearLabels.map((label) => yearBankId(childId, label))]);
    for (const id of await this.client.listBankIds(childBankPrefix(childId))) ids.add(id);
    for (const id of ids) {
      await this.client.deleteBank(id);
      ensured.delete(id);
    }
    return ids.size;
  }
}

const ToolData = z.looseObject({
  name: z.string(),
  ok: z.boolean().optional(),
  event: z.looseObject({ kind: z.string() }).optional(),
});

/** Un outil enregistré pendant la séance, tel que la mémoire le lit (sans rien de secret). */
export function toolLogItem(data: unknown): SessionLogItem | null {
  const parsed = ToolData.safeParse(data);
  if (!parsed.success || parsed.data.ok === false || parsed.data.event === undefined) return null;
  const event = parsed.data.event as Record<string, unknown> & { kind: string };
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  switch (event.kind) {
    case "exercice":
      return { kind: "exercice", consigne: str(event.consigne), enonce: str(event.enonce) };
    case "verification":
      return { kind: "verification", juste: event.juste === true, remarque: typeof event.remarque === "string" ? event.remarque : null };
    case "visuel":
      return str(event.description) === "" ? null : { kind: "visuel", description: str(event.description) };
    case "pause_bouge":
      return { kind: "pause_bouge" };
    case "detour":
      return { kind: "detour" };
    default:
      return null;
  }
}
